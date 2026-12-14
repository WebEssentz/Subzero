"""Export trained Scrabble DemonNet checkpoints (.pt) to browser/ORT-ready ONNX."""

import argparse
import json
import math
import os
import torch
import torch.nn as nn
import torch.nn.functional as F

BS = 15
N_B, N_V, N_MF = 30, 59, 9


def _make_nb_mask():
    mask = torch.zeros(1, 1, 9, BS * BS)
    dirs = [(-1, -1), (-1, 0), (-1, 1), (0, -1), (0, 0), (0, 1), (1, -1), (1, 0), (1, 1)]
    for r in range(BS):
        for c in range(BS):
            p = r * BS + c
            for ni, (dr, dc) in enumerate(dirs):
                if not (0 <= r + dr < BS and 0 <= c + dc < BS):
                    mask[0, 0, ni, p] = -1e4
    return mask


def _unfold3x3_onnx(x):
    """Exact ONNX-portable replacement for F.unfold(x, 3, padding=1)."""
    b, c, _, _ = x.shape
    pad = F.pad(x, (1, 1, 1, 1))
    slices = []
    for dr in (0, 1, 2):
        for dc in (0, 1, 2):
            slices.append(pad[:, :, dr:dr + BS, dc:dc + BS].reshape(b, c, BS * BS))
    return torch.stack(slices, dim=2)  # (B, C, 9, 225)


class LocalAttnStep(nn.Module):
    def __init__(self, ch, cond_dim, heads=8, extra_in=0):
        super().__init__()
        self.H, self.dh, self.ch = heads, ch // heads, ch
        self.in_mix = nn.Conv2d(ch + extra_in, ch, 1) if extra_in > 0 else None
        self.norm = nn.GroupNorm(8, ch)
        self.q_proj = nn.Conv2d(ch, ch, 1)
        self.kv_proj = nn.Conv2d(ch, 2 * ch, 1)
        self.cond_q = nn.Linear(cond_dim, ch)
        self.rel_bias = nn.Parameter(torch.zeros(1, heads, 9, 1))
        self.register_buffer("nb_mask", _make_nb_mask())
        self.mlp = nn.Sequential(
            nn.Conv2d(2 * ch, 2 * ch, 1), nn.SiLU(),
            nn.Conv2d(2 * ch, ch, 1)
        )

    def forward(self, x, cond, fwd_ctx=None, use_slice_unfold=False):
        B = x.shape[0]
        h = self.in_mix(torch.cat([x, fwd_ctx], 1)) if fwd_ctx is not None else x
        h = self.norm(h)

        q = (self.q_proj(h) + self.cond_q(cond)[:, :, None, None]).view(B, self.H, self.dh, 1, 225)
        kv_map = self.kv_proj(h)
        if use_slice_unfold:
            kv = _unfold3x3_onnx(kv_map).view(B, 2, self.H, self.dh, 9, 225)
        else:
            kv = F.unfold(kv_map, kernel_size=3, padding=1).view(B, 2, self.H, self.dh, 9, 225)
        k_nb, v_nb = kv[:, 0], kv[:, 1]

        scores = (q * k_nb).sum(dim=2) / math.sqrt(self.dh) + self.rel_bias + self.nb_mask
        attn = scores.float().softmax(dim=2).to(x.dtype)
        msg = (attn.unsqueeze(2) * v_nb).sum(dim=3).reshape(B, self.ch, BS, BS)
        return x + self.mlp(torch.cat([h, msg], dim=1))


class CandSelfAttn(nn.Module):
    def __init__(self, dim, heads=8):
        super().__init__()
        self.H, self.dh, self.dim = heads, dim // heads, dim
        self.norm = nn.LayerNorm(dim)
        self.qkv = nn.Linear(dim, 3 * dim)
        self.proj = nn.Linear(dim, dim)

    def forward(self, x, mm):
        B, K, D = x.shape
        h = self.norm(x)
        q, k, v = self.qkv(h).view(B, K, 3, self.H, self.dh).permute(2, 0, 3, 1, 4).unbind(0)
        att = (q @ k.transpose(-2, -1)) / math.sqrt(self.dh)
        att = att.float().masked_fill(~mm[:, None, None, :], -1e9).softmax(-1).to(x.dtype)
        out = (att @ v).transpose(1, 2).reshape(B, K, D)
        return x + self.proj(out)


class DemonNet(nn.Module):
    def __init__(self, ch=256, heads=8, n_chance=32):
        super().__init__()
        self.ch = ch
        self.heads = heads
        self.n_chance = n_chance
        self.move_dim = max(64, ch // 2)
        self.v_hid = max(128, ch * 2)
        self.rstd = 1.0

        self.stem = nn.Sequential(
            nn.Conv2d(N_B, ch, 3, padding=1), nn.GroupNorm(8, ch), nn.SiLU(),
            nn.Conv2d(ch, ch, 3, padding=1), nn.GroupNorm(8, ch), nn.SiLU()
        )
        self.vec_in = nn.Linear(N_V, ch)
        self.cond_net = nn.Sequential(nn.Linear(N_V, ch), nn.SiLU(), nn.Linear(ch, ch))

        self.fwd_nca = LocalAttnStep(ch, ch, heads=heads, extra_in=0)
        self.back_init = nn.Sequential(nn.Conv2d(ch, ch, 1), nn.SiLU(), nn.Conv2d(ch, ch, 1))
        self.bwd_nca = LocalAttnStep(ch, ch, heads=heads, extra_in=ch)
        self.out_norm = nn.GroupNorm(8, ch)

        md = self.move_dim
        self.move_enc = nn.Sequential(nn.Linear(N_MF, md), nn.SiLU(), nn.Linear(md, md))
        self.board_move = nn.Linear(ch, md)
        self.pool_move = nn.Linear(2 * ch, md)
        self.cand_attn = CandSelfAttn(md, heads=heads)
        self.pi_q = nn.Linear(2 * ch, md)
        self.pi_s = nn.Linear(md, 1)
        self.dw = nn.Parameter(torch.tensor([1.5, 0.2, 0.0, 0.0, 0.0, 1.0, 0.0, 1.2, -0.8]))
        self.v1 = nn.Linear(2 * ch, self.v_hid)
        self.v2 = nn.Linear(self.v_hid, 1)

        self.after_net = nn.Sequential(
            nn.Linear(2 * ch + md, 2 * ch), nn.SiLU(), nn.Linear(2 * ch, 2 * ch)
        )
        self.rew_head = nn.Linear(2 * ch, 1)
        self.chance_enc = nn.Sequential(nn.Linear(4 * ch, 128), nn.SiLU(), nn.Linear(128, n_chance))
        self.chance_prior = nn.Linear(2 * ch, n_chance)
        self.chance_emb = nn.Embedding(n_chance, 2 * ch)
        self.next_dyn = nn.Sequential(nn.Linear(4 * ch, 2 * ch), nn.SiLU(), nn.Linear(2 * ch, 2 * ch))

        self.proj = nn.Sequential(nn.Linear(2 * ch, 128), nn.LayerNorm(128), nn.SiLU(), nn.Linear(128, 128))
        self.pred = nn.Sequential(nn.Linear(128, 128), nn.SiLU(), nn.Linear(128, 128))

    def represent(self, bp, vec, k=8, use_slice_unfold=False):
        cond = self.cond_net(vec)
        x = self.stem(bp) + self.vec_in(vec)[:, :, None, None]

        fwd_states = []
        for _ in range(k):
            fwd_states.append(x)
            x = self.fwd_nca(x, cond, use_slice_unfold=use_slice_unfold)

        b = self.back_init(x)
        for t in reversed(range(k)):
            b = self.bwd_nca(b, cond, fwd_ctx=fwd_states[t], use_slice_unfold=use_slice_unfold)

        z_grid = self.out_norm(x + b)
        pool = torch.cat([z_grid.mean((2, 3)), z_grid.amax((2, 3))], 1)
        return pool, z_grid

    def forward(self, bp, vec, mf, mm, mcells, k=8, use_slice_unfold=False):
        pool, z_grid = self.represent(bp, vec, k, use_slice_unfold=use_slice_unfold)

        B, K, W = mcells.shape
        z_flat = z_grid.reshape(B, self.ch, 225)
        z_pad = torch.cat([z_flat, z_flat[:, :, :1] * 0.0], dim=2)
        idx = mcells.long().clamp(0, 225).reshape(B, 1, K * W).expand(-1, self.ch, -1)
        g = z_pad.gather(2, idx).reshape(B, self.ch, K, W)
        cm = (mcells < 225).unsqueeze(1).to(g.dtype)
        m_board = ((g * cm).sum(dim=3) / cm.sum(dim=3).clamp(min=1.0)).permute(0, 2, 1)

        me = self.move_enc(mf) + self.board_move(m_board) + self.pool_move(pool).unsqueeze(1)
        me = self.cand_attn(me, mm)

        direct = (mf * self.dw).sum(-1)
        logits = (self.pi_s(me * self.pi_q(pool).unsqueeze(1)).squeeze(-1) + direct).float()
        logits = logits.masked_fill(~mm, -1e9)
        value = self.v2(F.silu(self.v1(pool))).squeeze(1).float()
        return logits, value, pool, me

    def imagine_next(self, pool, me_cands):
        K = me_cands.shape[0]
        p_exp = pool.expand(K, -1)
        z_after = p_exp + self.after_net(torch.cat([p_exp, me_cands], 1))
        r_hat = self.rew_head(z_after).squeeze(1)
        cp = F.softmax(self.chance_prior(z_after).float(), -1)
        za = z_after.unsqueeze(1).expand(-1, self.n_chance, -1).reshape(K * self.n_chance, -1)
        ce = self.chance_emb.weight.to(za.dtype).unsqueeze(0).expand(K, -1, -1).reshape(K * self.n_chance, -1)
        zn = za + self.next_dyn(torch.cat([za, ce], 1))
        vn = self.v2(F.silu(self.v1(zn))).squeeze(1).float().reshape(K, self.n_chance)
        return r_hat.float(), (cp * vn).sum(1)


class PolicyWrapper(nn.Module):
    def __init__(self, net, k):
        super().__init__()
        self.net = net
        self.k = k

    def forward(self, bp, vec, mf, mm, mcells):
        return self.net(bp, vec, mf, mm, mcells, k=self.k, use_slice_unfold=True)


class ImagineWrapper(nn.Module):
    def __init__(self, net):
        super().__init__()
        self.net = net

    def forward(self, pool, me_cands):
        return self.net.imagine_next(pool, me_cands)


def load_pt(path):
    ck = torch.load(path, map_location="cpu")
    net = DemonNet(ck["ch"], ck.get("heads", 8), ck.get("n_chance", 32))
    sd = {k.replace("_orig_mod.", ""): v for k, v in ck["state_dict"].items()}
    net.load_state_dict(sd)
    net.rstd = float(ck.get("rstd", 1.0))
    net.eval()
    return net, ck


def export_checkpoint(ckpt_path, out_dir, prefix="", watch_k=8):
    net, ck = load_pt(ckpt_path)
    policy_path = os.path.join(out_dir, f"{prefix}model.onnx")
    imagine_path = os.path.join(out_dir, f"{prefix}imagine.onnx")
    meta_path = os.path.join(out_dir, f"{prefix}model.json")

    bp = torch.randn(1, N_B, BS, BS)
    vec = torch.randn(1, N_V)
    mf = torch.randn(1, 24, N_MF)
    mm = torch.ones(1, 24, dtype=torch.bool)
    mm[:, 18:] = False
    mcells = torch.full((1, 24, 15), 225, dtype=torch.int64)
    mcells[:, :18, :5] = torch.randint(0, 225, (1, 18, 5))

    pw = PolicyWrapper(net, watch_k).eval()
    iw = ImagineWrapper(net).eval()

    with torch.no_grad():
        torch.onnx.export(
            pw,
            (bp, vec, mf, mm, mcells),
            policy_path,
            input_names=["bp", "vec", "mf", "mm", "mcells"],
            output_names=["logits", "value", "pool", "me"],
            dynamic_axes={
                "bp": {0: "batch"},
                "vec": {0: "batch"},
                "mf": {0: "batch", 1: "k_moves"},
                "mm": {0: "batch", 1: "k_moves"},
                "mcells": {0: "batch", 1: "k_moves", 2: "max_word"},
                "logits": {0: "batch", 1: "k_moves"},
                "value": {0: "batch"},
                "pool": {0: "batch"},
                "me": {0: "batch", 1: "k_moves"},
            },
            opset_version=17,
            do_constant_folding=True,
            dynamo=False,
        )

        pool_in = torch.randn(1, 2 * net.ch)
        me_cands = torch.randn(12, net.move_dim)
        torch.onnx.export(
            iw,
            (pool_in, me_cands),
            imagine_path,
            input_names=["pool", "me_cands"],
            output_names=["r_hat", "opp_val"],
            dynamic_axes={
                "me_cands": {0: "n_cands"},
                "r_hat": {0: "n_cands"},
                "opp_val": {0: "n_cands"},
            },
            opset_version=17,
            do_constant_folding=True,
            dynamo=False,
        )

    meta = {
        "source_ckpt": os.path.basename(ckpt_path),
        "ch": int(net.ch),
        "heads": int(net.heads),
        "n_chance": int(net.n_chance),
        "move_dim": int(net.move_dim),
        "max_word": int(ck.get("max_word", 15)),
        "watch_k": int(watch_k),
        "rstd": float(net.rstd),
        "best_mean": float(ck.get("best_mean", -1.0)),
    }
    with open(meta_path, "w") as f:
        json.dump(meta, f, indent=2)

    print(f"Exported {policy_path} ({os.path.getsize(policy_path):,} bytes)")
    print(f"Exported {imagine_path} ({os.path.getsize(imagine_path):,} bytes)")
    print(f"Wrote    {meta_path}")
    return net, policy_path, imagine_path


def verify_onnx(net, policy_path, imagine_path, watch_k=8):
    import onnxruntime as ort

    sess_p = ort.InferenceSession(policy_path, providers=["CPUExecutionProvider"])
    sess_i = ort.InferenceSession(imagine_path, providers=["CPUExecutionProvider"])

    for (B, K, W) in [(1, 16, 15), (4, 64, 15), (2, 1, 7)]:
        bp = torch.zeros(B, N_B, BS, BS)
        bp[:, 26, :, :] = 1.0
        vec = torch.rand(B, N_V) * 0.5
        mf = torch.rand(B, K, N_MF)
        mm = torch.ones(B, K, dtype=torch.bool)
        if K > 1:
            mm[:, K // 2:] = False
        mcells = torch.full((B, K, W), 225, dtype=torch.int64)
        mcells[:, 0, :min(4, W)] = torch.tensor([112, 113, 114, 115][:min(4, W)])

        with torch.no_grad():
            pt_lg, pt_v, pt_pool, pt_me = net(bp, vec, mf, mm, mcells, k=watch_k, use_slice_unfold=False)

        ort_lg, ort_v, ort_pool, ort_me = sess_p.run(
            None,
            {
                "bp": bp.numpy(),
                "vec": vec.numpy(),
                "mf": mf.numpy(),
                "mm": mm.numpy(),
                "mcells": mcells.numpy(),
            },
        )
        valid_mask = mm.numpy()
        pt_vlg, ort_vlg = pt_lg.numpy()[valid_mask], ort_lg[valid_mask]
        valid_lg = float(abs(pt_vlg - ort_vlg).max())
        rel_lg = valid_lg / max(1.0, float(abs(pt_vlg).max()))
        max_v = float(abs(pt_v.numpy() - ort_v).max())
        max_p = float(abs(pt_pool.numpy() - ort_pool).max())
        max_m = float(abs(pt_me.numpy() - ort_me).max())
        print(f"  Policy parity (B={B}, K={K}, W={W}): valid_lg={valid_lg:.2e} (rel={rel_lg:.2e}) val={max_v:.2e} pool={max_p:.2e} me={max_m:.2e}")
        assert max(rel_lg, max_v, max_p, max_m) < 1e-4

    for n_cands in (1, 12):
        pool_in = torch.randn(1, 2 * net.ch)
        me_in = torch.randn(n_cands, net.move_dim)
        with torch.no_grad():
            pt_r, pt_ov = net.imagine_next(pool_in, me_in)
        ort_r, ort_ov = sess_i.run(None, {"pool": pool_in.numpy(), "me_cands": me_in.numpy()})
        max_r = float(abs(pt_r.numpy() - ort_r).max())
        max_ov = float(abs(pt_ov.numpy() - ort_ov).max())
        print(f"  Imagine parity (n_cands={n_cands}): r_hat={max_r:.2e} opp_val={max_ov:.2e}")
        assert max(max_r, max_ov) < 1e-4


if __name__ == "__main__":
    p = argparse.ArgumentParser()
    p.add_argument("--ckpt", default="scrabble_b300_best.pt")
    p.add_argument("--out", default=".")
    p.add_argument("--prefix", default="")
    p.add_argument("--watch-k", type=int, default=8)
    args = p.parse_args()

    net, pol, img = export_checkpoint(args.ckpt, args.out, args.prefix, args.watch_k)
    verify_onnx(net, pol, img, args.watch_k)
