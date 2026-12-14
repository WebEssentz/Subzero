"""Real-time Scrabble AI vs. AI Arena server (BEST vs. LATEST via ONNX Runtime)."""

from collections import defaultdict
from http import HTTPStatus
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
import json
import math
import os
import random
import threading
import time
import urllib.parse

import numpy as np
import onnxruntime as ort

HERE = os.path.dirname(os.path.abspath(__file__))

BS = 15
K_MOVES = 64
MAX_WORD = 15
GAMMA = 0.995
WATCH_TOPK = 12
BAYES_WORLDS = 2
BAYES_TOP = 3
EXACT_TOP = 4
EXACT_OPP_K = 6

TILE_FREQ = {
    "A": 9, "B": 2, "C": 2, "D": 4, "E": 12, "F": 2, "G": 3, "H": 2, "I": 9,
    "J": 1, "K": 1, "L": 4, "M": 2, "N": 6, "O": 8, "P": 2, "Q": 1, "R": 6,
    "S": 4, "T": 6, "U": 4, "V": 2, "W": 2, "X": 1, "Y": 2, "Z": 1, "?": 2,
}
TILE_VAL = {
    "A": 1, "B": 3, "C": 3, "D": 2, "E": 1, "F": 4, "G": 2, "H": 4, "I": 1,
    "J": 8, "K": 5, "L": 1, "M": 3, "N": 1, "O": 1, "P": 3, "Q": 10, "R": 1,
    "S": 1, "T": 1, "U": 1, "V": 4, "W": 4, "X": 8, "Y": 4, "Z": 10, "?": 0,
}
LETTERS = "ABCDEFGHIJKLMNOPQRSTUVWXYZ"
L2I = {c: i for i, c in enumerate(LETTERS)}
VOWELS = set("AEIOU")
SYNERGY = {"S": 0.8, "?": 1.5, "E": 0.35, "R": 0.35, "T": 0.3, "N": 0.3, "A": 0.25, "I": 0.25}
ALL26 = (1 << 26) - 1
TILE_ITEMS = [(L2I[l] if l != "?" else 26, l, freq) for l, freq in TILE_FREQ.items()]
BASE_BAG = [l for l, n in TILE_FREQ.items() for _ in range(n)]

# 0=plain, 1=DL, 2=TL, 3=DW, 4=TW
BONUS = [[0] * BS for _ in range(BS)]
for r, c in [(0, 0), (0, 7), (0, 14), (7, 0), (7, 14), (14, 0), (14, 7), (14, 14)]:
    BONUS[r][c] = 4
for r, c in [(1, 1), (2, 2), (3, 3), (4, 4), (7, 7), (1, 13), (2, 12), (3, 11), (4, 10),
             (10, 4), (11, 3), (12, 2), (13, 1), (10, 10), (11, 11), (12, 12), (13, 13)]:
    BONUS[r][c] = 3
for r, c in [(1, 5), (1, 9), (5, 1), (5, 5), (5, 9), (5, 13),
             (9, 1), (9, 5), (9, 9), (9, 13), (13, 5), (13, 9)]:
    BONUS[r][c] = 2
for r, c in [(0, 3), (0, 11), (2, 6), (2, 8), (3, 0), (3, 7), (3, 14), (6, 2), (6, 6), (6, 8),
             (6, 12), (7, 3), (7, 11), (8, 2), (8, 6), (8, 8), (8, 12), (11, 0), (11, 7),
             (11, 14), (12, 6), (12, 8), (14, 3), (14, 11)]:
    BONUS[r][c] = 1

BONUS_NP = np.zeros((4, BS, BS), dtype=np.float32)
for r in range(BS):
    for c in range(BS):
        b = BONUS[r][c]
        if b > 0:
            BONUS_NP[b - 1, r, c] = 1.0

N_B, N_V, N_MF = 30, 59, 9


def load_words():
    path = os.path.join(HERE, f"twl{MAX_WORD}.txt")
    with open(path, "r", encoding="utf-8") as f:
        ws = {w.strip().upper() for w in f if 2 <= len(w.strip()) <= MAX_WORD and w.strip().isalpha()}
    root = {}
    for w in ws:
        n = root
        for ch in w:
            n = n.setdefault(ch, {})
        n["$"] = w
    return ws, root


def leave_potential(rack):
    if not rack:
        return 0.0
    vow = sum(1 for t in rack if t in VOWELS)
    con = sum(1 for t in rack if t not in VOWELS and t != "?")
    bal = 1.0 - abs(vow - con * 0.65) / 7.0
    syn = sum(SYNERGY.get(t, 0.0) for t in rack)
    dups = sum(max(0, rack.count(t) - 1) for t in set(rack) if t != "?")
    return max(0.0, bal * 0.4 + syn * 0.15 - dups * 0.25)


def board_danger(board, r, c, h, word):
    if r < 0:
        return 0.0
    dr, dc = (0, 1) if h else (1, 0)
    danger = 0.0
    for i in range(len(word)):
        rr, cc = r + i * dr, c + i * dc
        for d2r, d2c in [(-1, 0), (1, 0), (0, -1), (0, 1)]:
            nr, nc = rr + d2r, cc + d2c
            if 0 <= nr < BS and 0 <= nc < BS and not board[nr][nc]:
                bt = BONUS[nr][nc]
                if bt == 4:
                    danger += 1.0
                elif bt == 3:
                    danger += 0.5
    return min(1.0, danger / 3.0)


def gen_moves(board, rack, ws, trie, can_exch=False, limit=K_MOVES):
    has = any(board[r][c] for r in range(BS) for c in range(BS))
    rack_cnt = [0] * 26
    blanks = 0
    for ch in rack:
        if ch == "?":
            blanks += 1
        else:
            rack_cnt[L2I[ch]] += 1
    rack_letters = [LETTERS[i] for i in range(26) if rack_cnt[i] > 0]

    moves, seen = [], set()

    def scan_dir(b, horiz):
        cmask = [[ALL26] * BS for _ in range(BS)]
        csum = [[0] * BS for _ in range(BS)]
        has_cross = [[False] * BS for _ in range(BS)]
        is_anc = [[False] * BS for _ in range(BS)]

        if not has:
            is_anc[7][7] = True
        else:
            for r in range(BS):
                row = b[r]
                for c in range(BS):
                    if row[c]:
                        continue
                    if (r > 0 and b[r - 1][c]) or (r < BS - 1 and b[r + 1][c]) or \
                       (c > 0 and row[c - 1]) or (c < BS - 1 and row[c + 1]):
                        is_anc[r][c] = True
                    ab, rr = [], r - 1
                    while rr >= 0 and b[rr][c]:
                        ab.append(b[rr][c])
                        rr -= 1
                    bl, rr = [], r + 1
                    while rr < BS and b[rr][c]:
                        bl.append(b[rr][c])
                        rr += 1
                    if ab or bl:
                        ab.reverse()
                        pre, suf = "".join(ab), "".join(bl)
                        has_cross[r][c] = True
                        csum[r][c] = sum(TILE_VAL[x] for x in ab) + sum(TILE_VAL[x] for x in bl)
                        m = 0
                        if blanks > 0:
                            for li, ch in enumerate(LETTERS):
                                if (pre + ch + suf) in ws:
                                    m |= (1 << li)
                        else:
                            for ch in rack_letters:
                                if (pre + ch + suf) in ws:
                                    m |= (1 << L2I[ch])
                        cmask[r][c] = m

        def dfs(r, c0, c, node, mv, wm, cs, placed, bl_left, touched, bmask):
            if "$" in node and placed > 0 and touched and (c >= BS or not b[r][c]):
                word = node["$"]
                tot = mv * wm + cs + (50 if placed == 7 else 0)
                ro, co = (r, c0) if horiz else (c0, r)
                key = (ro, co, horiz, word, bmask)
                if key not in seen:
                    seen.add(key)
                    moves.append((tot, ro, co, horiz, word, placed, bmask))
            if c >= BS or (c - c0) >= MAX_WORD:
                return
            ex = b[r][c]
            if ex:
                nxt = node.get(ex)
                if nxt is not None:
                    dfs(r, c0, c + 1, nxt, mv + TILE_VAL[ex], wm, cs, placed, bl_left, True, bmask)
            else:
                m = cmask[r][c]
                if m == 0:
                    return
                bt = BONUS[r][c]
                lm = 2 if bt == 1 else (3 if bt == 2 else 1)
                wf = 2 if bt == 3 else (3 if bt == 4 else 1)
                nwm = wm * wf
                hc, cs0 = has_cross[r][c], csum[r][c]
                tn = touched or is_anc[r][c]
                if bl_left == 0:
                    for ch in rack_letters:
                        li = L2I[ch]
                        if rack_cnt[li] == 0 or not (m & (1 << li)):
                            continue
                        nxt = node.get(ch)
                        if nxt is None:
                            continue
                        tv = TILE_VAL[ch] * lm
                        cadd = (cs0 + tv) * wf if hc else 0
                        rack_cnt[li] -= 1
                        dfs(r, c0, c + 1, nxt, mv + tv, nwm, cs + cadd, placed + 1, 0, tn, bmask)
                        rack_cnt[li] += 1
                else:
                    for ch, nxt in node.items():
                        if ch == "$":
                            continue
                        li = L2I[ch]
                        if not (m & (1 << li)):
                            continue
                        tv = TILE_VAL[ch] * lm
                        cadd = (cs0 + tv) * wf if hc else 0
                        if rack_cnt[li] > 0:
                            rack_cnt[li] -= 1
                            dfs(r, c0, c + 1, nxt, mv + tv, nwm, cs + cadd, placed + 1, bl_left, tn, bmask)
                            rack_cnt[li] += 1
                        else:
                            # Blank scores 0 points; mark bit at offset (c - c0)
                            cadd_b = cs0 * wf if hc else 0
                            dfs(r, c0, c + 1, nxt, mv, nwm, cs + cadd_b, placed + 1, bl_left - 1, tn, bmask | (1 << (c - c0)))

        for r in range(BS):
            row = b[r]
            ancs = [c for c in range(BS) if is_anc[r][c]]
            if not ancs:
                continue
            pa = -1
            for ac in ancs:
                if ac > 0 and row[ac - 1]:
                    c0 = ac - 1
                    while c0 > 0 and row[c0 - 1]:
                        c0 -= 1
                    if ac - c0 < MAX_WORD:
                        node, mv, ok = trie, 0, True
                        for cc in range(c0, ac):
                            node = node.get(row[cc])
                            if node is None:
                                ok = False
                                break
                            mv += TILE_VAL[row[cc]]
                        if ok:
                            dfs(r, c0, ac, node, mv, 1, 0, 0, blanks, True, 0)
                else:
                    for c0 in range(max(pa + 1, ac - (MAX_WORD - 1)), ac + 1):
                        if c0 > 0 and row[c0 - 1]:
                            continue
                        dfs(r, c0, c0, trie, 0, 1, 0, 0, blanks, False, 0)
                pa = ac

    scan_dir(board, True)
    scan_dir([[board[c][r] for c in range(BS)] for r in range(BS)], False)

    # Deduplicate (ro, co, horiz, word) keeping best non-blank score
    best_by_key = {}
    for mv in moves:
        k = mv[:5]
        if k not in best_by_key or mv[0] > best_by_key[k][0]:
            best_by_key[k] = mv
    moves = list(best_by_key.values())

    exch_opts = []
    if can_exch and len(rack) >= 2:
        seen_t, scored_tiles = set(), []
        has_u = ("U" in rack)
        for idx_t, t in enumerate(rack):
            dup = t in seen_t
            seen_t.add(t)
            ks = (
                SYNERGY.get(t, 0.0)
                - (0.6 if dup else 0.0)
                - (0.45 if t == "Q" and not has_u else 0.0)
                - (0.2 if t in ("V", "W") else 0.0)
            )
            scored_tiles.append((ks, idx_t, t))
        scored_tiles.sort(key=lambda x: x[0])
        seen_ex = set()
        for cnt in (2, 4, len(rack)):
            if cnt > len(rack):
                continue
            swap = "".join(sorted(x[2] for x in scored_tiles[:cnt]))
            if swap and swap not in seen_ex:
                seen_ex.add(swap)
                exch_opts.append((0, -1, -1, False, swap, 0, 0))

    word_cap = max(1, limit - len(exch_opts))
    if len(moves) > word_cap:
        by_raw = sorted(moves, key=lambda x: -x[0])
        top_n = (word_cap * 3) // 4
        kept = by_raw[:top_n]
        used = set(kept)
        pool_eval = []
        for mv in by_raw[top_n:top_n + 200]:
            sc2, r, c, h, word, _, _ = mv
            rc = list(rack)
            dr, dc = (0, 1) if h else (1, 0)
            for j, l in enumerate(word):
                ri, ci = r + j * dr, c + j * dc
                if not board[ri][ci]:
                    if l in rc:
                        rc.remove(l)
                    elif "?" in rc:
                        rc.remove("?")
            eq = sc2 + 14.0 * leave_potential(rc) - 4.0 * board_danger(board, r, c, h, word)
            pool_eval.append((eq, mv))
        pool_eval.sort(key=lambda x: -x[0])
        for _, mv in pool_eval:
            if len(kept) >= word_cap:
                break
            if mv not in used:
                kept.append(mv)
                used.add(mv)
        moves = kept
    else:
        moves.sort(key=lambda x: -x[0])

    return (moves[:word_cap] + exch_opts)[:limit]


class Game:
    def __init__(self, seed=None):
        self.rng = random.Random(seed) if seed is not None else random.Random()
        self.reset()

    def reset(self):
        self.board = [[None] * BS for _ in range(BS)]
        self.meta = [[None] * BS for _ in range(BS)]
        self.board_idx = np.full((BS, BS), 26, dtype=np.uint8)
        self.board_cnt = defaultdict(int)
        self.bag = list(BASE_BAG)
        self.rng.shuffle(self.bag)
        self.racks = [[], []]
        self.scores = [0, 0]
        self.current = 0
        self.turn = 0
        self.passes = 0
        self.over = False
        self.end_reason = None
        self.end_bonus = 0
        self.opp_passed = [False, False]
        for p in range(2):
            self._draw(p)

    def clone(self):
        c = Game.__new__(Game)
        c.rng = random.Random(0)
        c.board = [row[:] for row in self.board]
        c.meta = [row[:] for row in self.meta]
        c.board_idx = self.board_idx.copy()
        c.board_cnt = defaultdict(int, self.board_cnt)
        c.bag = list(self.bag)
        c.racks = [list(self.racks[0]), list(self.racks[1])]
        c.scores = list(self.scores)
        c.current = self.current
        c.turn = self.turn
        c.passes = self.passes
        c.over = self.over
        c.end_reason = self.end_reason
        c.end_bonus = self.end_bonus
        c.opp_passed = list(self.opp_passed)
        return c

    def _draw(self, p):
        need = max(0, 7 - len(self.racks[p]))
        drawn = []
        if need:
            drawn = self.bag[:need]
            self.racks[p].extend(drawn)
            del self.bag[:need]
        return drawn

    def _extract_cross_words(self, r, c, h, word, placed_set):
        dr, dc = (0, 1) if h else (1, 0)
        cdr, cdc = (1, 0) if h else (0, 1)
        extras = []
        for i in range(len(word)):
            ri, ci = r + i * dr, c + i * dc
            if (ri, ci) not in placed_set:
                continue
            sr, sc = ri, ci
            while 0 <= sr - cdr < BS and 0 <= sc - cdc < BS and self.board[sr - cdr][sc - cdc]:
                sr -= cdr
                sc -= cdc
            letters = []
            cr, cc = sr, sc
            while 0 <= cr < BS and 0 <= cc < BS and self.board[cr][cc]:
                letters.append(self.board[cr][cc])
                cr += cdr
                cc += cdc
            if len(letters) > 1:
                extras.append("".join(letters))
        return extras

    def apply(self, move):
        p = self.current
        rack_before = list(self.racks[p])
        placed_tiles = []
        cross_words = []
        drawn = []

        if move is None:
            self.passes += 1
            self.opp_passed[p] = True
            sc = 0
        elif move[1] == -1:
            swap = list(move[4])
            rack = list(self.racks[p])
            avail = list(enumerate(rack))
            removed = []
            for t in swap:
                for pos, (orig_i, val) in enumerate(avail):
                    if val == t:
                        removed.append(t)
                        placed_tiles.append({"rack_idx": orig_i, "letter": t, "is_blank": t == "?"})
                        avail.pop(pos)
                        break
            rack = [val for _, val in avail]
            n_draw = min(len(removed), len(self.bag))
            drawn = self.bag[:n_draw]
            rack.extend(drawn)
            del self.bag[:n_draw]
            self.bag.extend(removed)
            self.rng.shuffle(self.bag)
            self.racks[p] = rack
            self.passes += 1
            self.opp_passed[p] = True
            sc = 0
        else:
            sc, r, c, h, word, _, bmask = move
            dr, dc = (0, 1) if h else (1, 0)
            avail = list(enumerate(rack_before))
            placed_coords = set()

            for i, l in enumerate(word):
                ri, ci = r + i * dr, c + i * dc
                if not self.board[ri][ci]:
                    want_blank = bool((bmask >> i) & 1)
                    picked_idx = None
                    used_blank = False
                    if not want_blank:
                        for pos, (orig_i, val) in enumerate(avail):
                            if val == l:
                                picked_idx = orig_i
                                avail.pop(pos)
                                break
                    if picked_idx is None:
                        for pos, (orig_i, val) in enumerate(avail):
                            if val == "?":
                                picked_idx = orig_i
                                used_blank = True
                                avail.pop(pos)
                                break
                    if picked_idx is None:
                        for pos, (orig_i, val) in enumerate(avail):
                            if val == l:
                                picked_idx = orig_i
                                avail.pop(pos)
                                break

                    self.board[ri][ci] = l
                    self.meta[ri][ci] = {
                        "letter": l,
                        "blank": used_blank,
                        "owner": p,
                        "turn": self.turn + 1,
                    }
                    self.board_idx[ri, ci] = L2I[l]
                    self.board_cnt["?" if used_blank else l] += 1
                    placed_coords.add((ri, ci))
                    placed_tiles.append({
                        "rack_idx": picked_idx if picked_idx is not None else 0,
                        "letter": l,
                        "is_blank": used_blank,
                        "r": ri,
                        "c": ci,
                        "pts": 0 if used_blank else TILE_VAL[l],
                    })

            self.racks[p] = [val for _, val in avail]
            drawn = self._draw(p)
            self.scores[p] += sc
            self.passes = 0
            self.opp_passed[p] = False
            cross_words = self._extract_cross_words(r, c, h, word, placed_coords)

        went_out = (not self.racks[p] and not self.bag)
        if went_out:
            opp_rem = sum(TILE_VAL.get(t, 0) for t in self.racks[1 - p])
            self.scores[p] += opp_rem
            self.scores[1 - p] -= opp_rem
            self.over = True
            self.end_reason = "out"
            self.end_bonus = opp_rem
        elif self.passes >= 6 or self.turn + 1 >= 300:
            for pp in range(2):
                self.scores[pp] -= sum(TILE_VAL.get(t, 0) for t in self.racks[pp])
            self.over = True
            self.end_reason = "passes" if self.passes >= 6 else "turns"
            self.end_bonus = 0

        self.current = 1 - self.current
        self.turn += 1
        return {
            "score": sc,
            "rack_before": rack_before,
            "rack_after": list(self.racks[p]),
            "drawn": drawn,
            "placed_tiles": placed_tiles,
            "cross_words": cross_words,
        }


def encode_np(g, ws, trie, limit=K_MOVES):
    p = g.current
    opp = 1 - p
    rack = g.racks[p]

    vec = np.zeros(N_V, dtype=np.float32)
    mc = defaultdict(int)
    for t in rack:
        idx = L2I.get(t, 26) if t != "?" else 26
        vec[idx] += 1.0 / 7.0
        mc[t if t != "?" else "?"] += 1

    bc = g.board_cnt
    rem_tot = max(1, 100 - sum(bc.values()) - len(rack))
    opp_n = len(g.racks[opp])
    for idx, l, freq in TILE_ITEMS:
        rem = max(0, freq - bc.get(l, 0) - mc.get(l, 0))
        vec[27 + idx] = min(1.0, (rem / rem_tot) * opp_n)

    vec[54] = len(g.bag) / 100.0
    vec[55] = (g.scores[p] - g.scores[opp]) / 100.0
    vec[56] = len(rack) / 7.0
    vec[57] = float(g.opp_passed[opp])
    vec[58] = g.turn / 300.0

    moves = gen_moves(g.board, rack, ws, trie, can_exch=(len(g.bag) >= 7), limit=limit)
    mf = np.zeros((limit, N_MF), dtype=np.float32)
    mm = np.zeros(limit, dtype=bool)
    mcells = np.full((limit, MAX_WORD), 225, dtype=np.int64)
    mm[0] = True

    for i, (sc2, r, c, h, word, placed, _) in enumerate(moves):
        rc = list(rack)
        if r == -1:
            for t in word:
                if t in rc:
                    rc.remove(t)
        else:
            dr, dc = (0, 1) if h else (1, 0)
            for j, l in enumerate(word):
                ri, ci = r + j * dr, c + j * dc
                if j < MAX_WORD:
                    mcells[i, j] = ri * BS + ci
                if not g.board[ri][ci]:
                    if l in rc:
                        rc.remove(l)
                    elif "?" in rc:
                        rc.remove("?")
        lv = leave_potential(rc)
        dng = board_danger(g.board, r, c, h, word)
        mf[i] = (
            sc2 / 150.0,
            0.0 if r == -1 else len(word) / 15.0,
            0.5 if r == -1 else r / 14.0,
            0.5 if c == -1 else c / 14.0,
            float(h),
            float(placed == 7),
            sum(TILE_VAL.get(t, 0) for t in rc) / 70.0,
            lv / 3.0,
            dng,
        )
        mm[i] = True
    return g.board_idx, vec, mf, mm, mcells, moves


def to_ort_inputs(items):
    n = len(items)
    bs = np.stack([x[0] for x in items]).astype(np.int64)
    planes = np.eye(27, dtype=np.float32)[bs][..., :26].transpose(0, 3, 1, 2)
    bonus = np.broadcast_to(BONUS_NP[None, :, :, :], (n, 4, BS, BS))
    bp = np.concatenate([planes, bonus], axis=1).astype(np.float32)
    vec = np.stack([x[1] for x in items]).astype(np.float32)
    mf = np.stack([x[2] for x in items]).astype(np.float32)
    mm = np.stack([x[3] for x in items]).astype(bool)
    mc = np.stack([x[4] for x in items]).astype(np.int64)
    return {"bp": bp, "vec": vec, "mf": mf, "mm": mm, "mcells": mc}


class OrtHead:
    def __init__(self, model_id, label, subtitle, policy_onnx, imagine_onnx, meta_json, ws, trie):
        self.model_id = model_id
        self.label = label
        self.subtitle = subtitle
        with open(meta_json, "r", encoding="utf-8") as f:
            self.meta = json.load(f)
        opts = ort.SessionOptions()
        opts.intra_op_num_threads = os.cpu_count() or 4
        opts.inter_op_num_threads = 1
        opts.graph_optimization_level = ort.GraphOptimizationLevel.ORT_ENABLE_ALL
        self.sess_p = ort.InferenceSession(policy_onnx, sess_options=opts, providers=["CPUExecutionProvider"])
        self.sess_i = ort.InferenceSession(imagine_onnx, sess_options=opts, providers=["CPUExecutionProvider"])
        self.ws = ws
        self.trie = trie
        self.expect_board = None
        self.replans = 0
        self.dreams = 0

    def reset(self):
        self.expect_board = None
        self.replans = 0
        self.dreams = 0

    def _unseen_tiles(self, g):
        rem = []
        rack_cnt = defaultdict(int)
        for t in g.racks[g.current]:
            rack_cnt[t] += 1
        for _, l, freq in TILE_ITEMS:
            left = max(0, freq - g.board_cnt.get(l, 0) - rack_cnt.get(l, 0))
            rem.extend([l] * left)
        return rem

    def _exact_endgame(self, g, moves, cands):
        p, opp = g.current, 1 - g.current
        opp_rack = self._unseen_tiles(g)
        cands = [int(i) for i in cands[:EXACT_TOP]]

        term_val, worst_leaves = {}, []
        for idx in cands:
            sim = g.clone()
            info1 = sim.apply(moves[idx])
            sc1 = info1["score"]
            if sim.over:
                margin = sim.scores[p] - sim.scores[opp]
                term_val[idx] = 1e4 + margin if margin > 0 else (-1e4 + margin if margin < 0 else 0.0)
                continue
            sim.racks[opp] = list(opp_rack)
            omvs = gen_moves(sim.board, opp_rack, self.ws, self.trie, can_exch=False, limit=EXACT_OPP_K)
            if not omvs:
                omvs = [None]
            best_opp_score, best_s2, best_osc = -1e9, None, 0
            best_over_margin = None
            for omv in omvs:
                s2 = sim.clone()
                osc = s2.apply(omv)["score"]
                if s2.over:
                    margin = s2.scores[p] - s2.scores[opp]
                    opp_util = -margin
                    if opp_util > best_opp_score:
                        best_opp_score = opp_util
                        best_s2, best_osc = s2, osc
                        best_over_margin = margin
                else:
                    opp_util = osc + 10.0 * leave_potential(s2.racks[opp])
                    if opp_util > best_opp_score:
                        best_opp_score = opp_util
                        best_s2, best_osc = s2, osc
                        best_over_margin = None

            if best_over_margin is not None:
                term_val[idx] = 1e4 + best_over_margin if best_over_margin > 0 else (-1e4 + best_over_margin if best_over_margin < 0 else 0.0)
            else:
                enc = encode_np(best_s2, self.ws, self.trie)
                worst_leaves.append((idx, (sc1 - best_osc) / 25.0, enc[:5]))

        cand_scores = dict(term_val)
        if worst_leaves:
            _, v_out, _, _ = self.sess_p.run(None, to_ort_inputs([w[2] for w in worst_leaves]))
            for (idx, base, _), val in zip(worst_leaves, v_out):
                cand_scores[idx] = base + GAMMA * float(val)

        best_idx = max(cands, key=lambda idx: cand_scores.get(idx, -1e9))
        return best_idx, cand_scores

    def _bayesian_pick(self, g, moves, cands):
        p, opp = g.current, 1 - g.current
        unseen = self._unseen_tiles(g)
        opp_n = len(g.racks[opp])
        cands = [int(i) for i in cands[:min(BAYES_TOP, len(cands))]]
        worlds = []
        rng = random.Random(g.turn * 997 + p)
        for _ in range(BAYES_WORLDS):
            u = list(unseen)
            rng.shuffle(u)
            worlds.append((u[:opp_n], u[opp_n:]))

        tot_scores = {idx: 0.0 for idx in cands}
        leaf_jobs = []
        for idx in cands:
            for wi, (orack, bag_rem) in enumerate(worlds):
                sim = g.clone()
                sim.bag = list(bag_rem)
                sc1 = sim.apply(moves[idx])["score"]
                if sim.over:
                    margin = sim.scores[p] - sim.scores[opp]
                    leaf_jobs.append((idx, wi, True, sc1 / 25.0 + 0.5 * margin, None))
                    continue
                sim.racks[opp] = list(orack)
                omvs = gen_moves(sim.board, orack, self.ws, self.trie, can_exch=False, limit=1)
                omv = omvs[0] if omvs else None
                osc = sim.apply(omv)["score"]
                if sim.over:
                    margin = sim.scores[p] - sim.scores[opp]
                    leaf_jobs.append((idx, wi, True, (sc1 - osc) / 25.0 + 0.5 * margin, None))
                else:
                    enc = encode_np(sim, self.ws, self.trie)
                    leaf_jobs.append((idx, wi, False, (sc1 - osc) / 25.0, enc[:5]))

        eval_items = [j[4] for j in leaf_jobs if not j[2]]
        v_out = []
        if eval_items:
            _, v_arr, _, _ = self.sess_p.run(None, to_ort_inputs(eval_items))
            v_out = v_arr.tolist()
        vi = 0
        for idx, _, is_done, base, _ in leaf_jobs:
            if is_done:
                tot_scores[idx] += base
            else:
                tot_scores[idx] += base + GAMMA * v_out[vi]
                vi += 1
        avg_scores = {k: v / len(worlds) for k, v in tot_scores.items()}
        best_idx = max(cands, key=lambda idx: avg_scores[idx])
        return best_idx, avg_scores

    def commit_move(self, prev_board, chosen, info):
        if self.expect_board is not None and self.expect_board != prev_board:
            self.replans += 1
        if info.get("mode") != "pass":
            self.dreams += 1
        if chosen is not None and chosen[1] != -1:
            _, r0, c0, h, word, _, _ = chosen
            exp = [row[:] for row in prev_board]
            dr, dc = (0, 1) if h else (1, 0)
            for i, ch in enumerate(word):
                exp[r0 + i * dr][c0 + i * dc] = ch
            self.expect_board = exp
        else:
            self.expect_board = [row[:] for row in prev_board]

    def move(self, g, commit=True):
        t0 = time.perf_counter()
        b_np, v_np, mf_np, mm_np, mc_np, moves = encode_np(g, self.ws, self.trie)
        if not moves:
            info = {"mode": "pass", "think_ms": round((time.perf_counter() - t0) * 1000, 1),
                    "value": 0.0, "candidates": []}
            if commit:
                self.commit_move([row[:] for row in g.board], None, info)
            return None, info

        ort_in = to_ort_inputs([(b_np, v_np, mf_np, mm_np, mc_np)])
        logits, val_arr, pool, me = self.sess_p.run(None, ort_in)
        lg = logits[0]
        kk = min(WATCH_TOPK, len(moves))
        top_order = np.argsort(-lg)[:kk]
        cands = [int(i) for i in top_order if lg[i] > -1e8]

        if not cands:
            idx = 0
            cand_scores = {0: 0.0}
            mode = "dream"
        elif len(g.bag) == 0:
            mode = "exact"
            idx, cand_scores = self._exact_endgame(g, moves, cands)
        elif len(g.bag) <= 14:
            mode = "bayes"
            idx, cand_scores = self._bayesian_pick(g, moves, cands)
        else:
            mode = "dream"
            r_hat, opp_val = self.sess_i.run(None, {"pool": pool, "me_cands": me[0, cands]})
            scores_arr = r_hat - GAMMA * opp_val + 0.2 * lg[cands]
            cand_scores = {c: float(s) for c, s in zip(cands, scores_arr)}
            idx = max(cands, key=lambda c: cand_scores[c])

        chosen = moves[idx] if idx < len(moves) else None

        ranked_cands = sorted(cand_scores.keys(), key=lambda c: -cand_scores[c])
        if ranked_cands:
            vals = np.array([cand_scores[c] for c in ranked_cands], dtype=np.float64)
            scale = max(1.0, float(vals.std()) if len(vals) > 1 else 1.0)
            exps = np.exp(np.clip((vals - vals[0]) / scale, -20.0, 0.0))
            probs = exps / exps.sum()
        else:
            probs = []

        cand_list = []
        for ci, pr in zip(ranked_cands[:3], probs[:3]):
            mv = moves[ci]
            lbl = f"EXCH({mv[4]})" if mv[1] == -1 else mv[4]
            cand_list.append({
                "word": lbl,
                "score": int(mv[0]),
                "conf": round(float(pr) * 100.0, 1),
                "chosen": ci == idx,
                "exchange": mv[1] == -1,
            })

        info = {
            "mode": mode,
            "think_ms": round((time.perf_counter() - t0) * 1000, 1),
            "value": round(float(val_arr[0]), 2),
            "candidates": cand_list,
        }
        if commit:
            self.commit_move([row[:] for row in g.board], chosen, info)
        return chosen, info


class ArenaManager:
    def __init__(self):
        self.ws, self.trie = load_words()
        self.heads_by_id = {
            "best": OrtHead(
                "best",
                "RUN 2 · upd 110",
                "428.3 avg · 761 max",
                os.path.join(HERE, "model.onnx"),
                os.path.join(HERE, "imagine.onnx"),
                os.path.join(HERE, "model.json"),
                self.ws,
                self.trie,
            ),
            "latest": OrtHead(
                "latest",
                "RUN 2 · BEST",
                "435.7 avg peak · ~6M",
                os.path.join(HERE, "latest_model.onnx"),
                os.path.join(HERE, "latest_imagine.onnx"),
                os.path.join(HERE, "latest_model.json"),
                self.ws,
                self.trie,
            ),
        }
        self.lock = threading.Lock()
        self.cond = threading.Condition(self.lock)
        self.infer_lock = threading.Lock()
        self.match_id = 1
        self.p0_id = "best"
        self.game = Game()
        self.history = []
        self._cache = None
        self._inflight = None
        self._reset_heads()
        with self.lock:
            self._schedule_prefetch_locked()

    def _players(self):
        p1_id = "latest" if self.p0_id == "best" else "best"
        return [self.heads_by_id[self.p0_id], self.heads_by_id[p1_id]]

    def _reset_heads(self):
        for h in self.heads_by_id.values():
            h.reset()

    def _bag_counts(self):
        cnt = {k: 0 for k in TILE_FREQ}
        for t in self.game.bag:
            cnt[t] += 1
        return cnt

    def state_payload(self):
        players = self._players()
        g = self.game
        winner = None
        if g.over:
            winner = 0 if g.scores[0] > g.scores[1] else (1 if g.scores[1] > g.scores[0] else "draw")
        return {
            "match_id": self.match_id,
            "turn": g.turn,
            "current": g.current,
            "over": g.over,
            "winner": winner,
            "end_reason": g.end_reason,
            "end_bonus": g.end_bonus,
            "scores": list(g.scores),
            "bag_left": len(g.bag),
            "bag_counts": self._bag_counts(),
            "racks": [list(g.racks[0]), list(g.racks[1])],
            "board": g.meta,
            "players": [
                {
                    "slot": i,
                    "id": h.model_id,
                    "label": h.label,
                    "subtitle": h.subtitle,
                    "replans": h.replans,
                    "dreams": h.dreams,
                }
                for i, h in enumerate(players)
            ],
            "history": self.history[-40:],
        }

    def _schedule_prefetch_locked(self):
        if self.game.over:
            return
        key = (self.match_id, self.game.turn)
        if (self._cache is not None and self._cache[:2] == key) or self._inflight == key:
            return
        g_clone = self.game.clone()
        head = self._players()[self.game.current]
        self._inflight = key
        t = threading.Thread(target=self._prefetch_worker, args=(key, g_clone, head), daemon=True)
        t.start()

    def _prefetch_worker(self, key, g_clone, head):
        try:
            with self.infer_lock:
                with self.lock:
                    if self.match_id != key[0] or self.game.turn != key[1] or self.game.over:
                        return
                mv, info = head.move(g_clone, commit=False)
            with self.lock:
                if self.match_id == key[0] and self.game.turn == key[1] and not self.game.over:
                    self._cache = (key[0], key[1], mv, info)
        finally:
            with self.lock:
                if self._inflight == key:
                    self._inflight = None
                self.cond.notify_all()

    def new_match(self, swap_sides=False):
        with self.lock:
            self.match_id += 1
            if swap_sides:
                self.p0_id = "latest" if self.p0_id == "best" else "best"
            self.game = Game()
            self.history = []
            self._cache = None
            self._reset_heads()
            self.cond.notify_all()
            payload = self.state_payload()
            self._schedule_prefetch_locked()
            return payload

    def step_turn(self, client_match_id=None):
        with self.lock:
            if client_match_id is not None and client_match_id != self.match_id:
                return {"stale": True, "state": self.state_payload()}
            if self.game.over:
                return {"stale": False, "turn_event": None, "state": self.state_payload()}

            key = (self.match_id, self.game.turn)
            while self._inflight == key and (self._cache is None or self._cache[:2] != key):
                self.cond.wait()
                if client_match_id is not None and client_match_id != self.match_id:
                    return {"stale": True, "state": self.state_payload()}
                if self.game.over:
                    return {"stale": False, "turn_event": None, "state": self.state_payload()}

            if self._cache is not None and self._cache[:2] == key:
                _, _, mv, info = self._cache
                self._cache = None
            else:
                g_clone = self.game.clone()
                head = self._players()[self.game.current]
                self.lock.release()
                try:
                    with self.infer_lock:
                        mv, info = head.move(g_clone, commit=False)
                finally:
                    self.lock.acquire()

                if (client_match_id is not None and client_match_id != self.match_id) or (self.match_id, self.game.turn) != key:
                    return {"stale": True, "state": self.state_payload()}
                if self.game.over:
                    return {"stale": False, "turn_event": None, "state": self.state_payload()}

            g = self.game
            p = g.current
            players = self._players()
            head = players[p]
            prev_board = [row[:] for row in g.board]
            head.commit_move(prev_board, mv, info)
            turn_no = g.turn + 1
            res = g.apply(mv)

            if mv is None:
                move_type = "pass"
                word = "PASS"
                row = col = -1
                horiz = True
                is_bingo = False
            elif mv[1] == -1:
                move_type = "exchange"
                word = mv[4]
                row = col = -1
                horiz = True
                is_bingo = False
            else:
                move_type = "play"
                word = mv[4]
                row, col, horiz = mv[1], mv[2], bool(mv[3])
                is_bingo = (mv[5] == 7)

            event = {
                "turn": turn_no,
                "player": p,
                "model_id": head.model_id,
                "model_label": head.label,
                "move_type": move_type,
                "word": word,
                "row": row,
                "col": col,
                "horiz": horiz,
                "score": res["score"],
                "is_bingo": is_bingo,
                "placed_tiles": res["placed_tiles"],
                "cross_words": res["cross_words"],
                "rack_before": res["rack_before"],
                "rack_after": res["rack_after"],
                "drawn": res["drawn"],
                "search": info,
                "scores_after": list(g.scores),
            }
            self.history.append({
                "turn": turn_no,
                "player": p,
                "model_id": head.model_id,
                "move_type": move_type,
                "word": word,
                "score": res["score"],
                "is_bingo": is_bingo,
                "cross_words": res["cross_words"],
                "mode": info["mode"],
            })
            self._cache = None
            self._schedule_prefetch_locked()
            return {"stale": False, "turn_event": event, "state": self.state_payload()}


ARENA = None
STATIC_TYPES = {
    ".html": "text/html; charset=utf-8",
    ".css": "text/css; charset=utf-8",
    ".js": "application/javascript; charset=utf-8",
    ".json": "application/json; charset=utf-8",
    ".svg": "image/svg+xml",
}


class Handler(BaseHTTPRequestHandler):
    def _send_json(self, obj, status=HTTPStatus.OK):
        raw = json.dumps(obj).encode("utf-8")
        self.send_response(status)
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Content-Length", str(len(raw)))
        self.send_header("Cache-Control", "no-store")
        self.end_headers()
        self.wfile.write(raw)

    def _read_body(self):
        n = int(self.headers.get("Content-Length", "0") or "0")
        if n <= 0:
            return {}
        return json.loads(self.rfile.read(n).decode("utf-8"))

    def do_GET(self):
        path = urllib.parse.urlparse(self.path).path
        if path == "/api/state":
            return self._send_json(ARENA.state_payload())

        rel = "index.html" if path == "/" else path.lstrip("/")
        if rel not in ("index.html", "style.css", "app.js"):
            self.send_error(HTTPStatus.NOT_FOUND)
            return
        full = os.path.join(HERE, rel)
        if not os.path.isfile(full):
            self.send_error(HTTPStatus.NOT_FOUND)
            return
        ext = os.path.splitext(rel)[1]
        with open(full, "rb") as f:
            data = f.read()
        self.send_response(HTTPStatus.OK)
        self.send_header("Content-Type", STATIC_TYPES.get(ext, "application/octet-stream"))
        self.send_header("Content-Length", str(len(data)))
        self.send_header("Cache-Control", "no-store")
        self.end_headers()
        self.wfile.write(data)

    def do_POST(self):
        path = urllib.parse.urlparse(self.path).path
        body = self._read_body()
        if path == "/api/turn":
            return self._send_json(ARENA.step_turn(body.get("match_id")))
        if path == "/api/new-match":
            return self._send_json(ARENA.new_match(bool(body.get("swap_sides", False))))
        self.send_error(HTTPStatus.NOT_FOUND)

    def log_message(self, format, *args):
        pass


def main():
    global ARENA
    t0 = time.time()
    print("Loading Scrabble Trie + ONNX models (BEST & LATEST)...")
    ARENA = ArenaManager()
    print(f"Ready in {time.time() - t0:.2f}s on http://127.0.0.1:8765")
    srv = ThreadingHTTPServer(("127.0.0.1", 8765), Handler)
    srv.serve_forever()


if __name__ == "__main__":
    main()
