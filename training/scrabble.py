# %pip install torch numpy
import torch, torch.nn as nn, torch.nn.functional as F
import numpy as np, random, math, time, os, copy, urllib.request
import multiprocessing as mp
from collections import deque, defaultdict
from torch.distributions import Categorical

# ══════════════════════════════════════════════════════════════════════
#  SCRABBLE DEMON RL  —  SUPERHUMAN B300 EDITION
#  All-Core Trie Envs + BF16 PPO + Forward-Backward Local-Attn NCA
#  + Candidate Self-Attention + Bayesian Belief + Stochastic MuZero + EZ
#  + League Self-Play + Tile Exchanges + Official Endgame + Search Head
# ══════════════════════════════════════════════════════════════════════
MODE      = "train"     # "train" or "watch"
CKPT_DIR  = os.environ.get("CKPT_DIR", ".")
os.makedirs(CKPT_DIR, exist_ok=True)
WEIGHTS   = os.path.join(CKPT_DIR, "scrabble_b300_best.pt")
LATEST    = os.path.join(CKPT_DIR, "scrabble_b300_latest.pt")
RESUME    = "auto"      # resumes from LATEST when it exists

# ---- B300 Scale & PPO ----
CPU_CORES = os.cpu_count() or 8
N_WORKERS = CPU_CORES
N_ENVS    = max(256, min(1024, CPU_CORES * 16))
CH        = 256         # matches saved CH=256 checkpoints (pool = 512)
HEADS     = 8
K_MOVES   = 64          # mixed top raw-score + top leave-equity + exchanges
MAX_WORD  = 15
KMIN, KMAX= 4, 8
ROLLOUT   = 32
EPOCHS    = 4
MINIBATCH = 8
LR        = 1e-4
GAMMA     = 0.995
LAM       = 0.95
CLIP      = 0.15
ENT       = 0.03
TOTAL     = 100_000_000
MAX_TURNS = 300
USE_COMPILE = True

# ---- League & Annealing ----
LEAGUE_FRAC = 0.25      # 25% of envs battle frozen historical checkpoints
POOL_SIZE   = 6         # max frozen checkpoints kept in league pool
POOL_EVERY  = 50        # snapshot into league pool every N updates

# ---- World Model & Shaping ----
N_CHANCE  = 32
EZ_COEF   = 0.5
REW_COEF  = 0.5
SHAPE_COEF= 1.5         # anneals 1.5 -> 0.30 over training for ruthless win play
DANGER_PEN= 0.12
RANK_BONUS= 8.0
RANK_PCT  = 75

# ---- Play-time Search Head (Dreaming + Bayesian + Exact Endgame) ----
WATCH_K      = KMAX
WATCH_TOPK   = 12
BAYES_WORLDS = 6        # sampled opponent racks when 1 <= bag <= 14
EXACT_TOP    = 10       # root candidates searched exactly when bag == 0
EXACT_OPP_K  = 8        # opponent replies searched at ply 2
# ══════════════════════════════════════════════════════════════════════

BS = 15
TILE_FREQ = {'A':9,'B':2,'C':2,'D':4,'E':12,'F':2,'G':3,'H':2,'I':9,
             'J':1,'K':1,'L':4,'M':2,'N':6,'O':8,'P':2,'Q':1,'R':6,
             'S':4,'T':6,'U':4,'V':2,'W':2,'X':1,'Y':2,'Z':1,'?':2}
TILE_VAL  = {'A':1,'B':3,'C':3,'D':2,'E':1,'F':4,'G':2,'H':4,'I':1,
             'J':8,'K':5,'L':1,'M':3,'N':1,'O':1,'P':3,'Q':10,'R':1,
             'S':1,'T':1,'U':1,'V':4,'W':4,'X':8,'Y':4,'Z':10,'?':0}
LETTERS = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ'
L2I = {c: i for i, c in enumerate(LETTERS)}
VOWELS = set('AEIOU')
SYNERGY = {'S':0.8,'?':1.5,'E':0.35,'R':0.35,'T':0.3,'N':0.3,'A':0.25,'I':0.25}
ALL26 = (1 << 26) - 1
TILE_ITEMS = [(L2I[l] if l != '?' else 26, l, freq) for l, freq in TILE_FREQ.items()]
BASE_BAG = [l for l, n in TILE_FREQ.items() for _ in range(n)]

# ── BONUS BOARD  0=plain 1=DL 2=TL 3=DW 4=TW ──────────────────────────
BONUS = [[0]*BS for _ in range(BS)]
for r, c in [(0,0),(0,7),(0,14),(7,0),(7,14),(14,0),(14,7),(14,14)]:
    BONUS[r][c] = 4
for r, c in [(1,1),(2,2),(3,3),(4,4),(7,7),(1,13),(2,12),(3,11),(4,10),
             (10,4),(11,3),(12,2),(13,1),(10,10),(11,11),(12,12),(13,13)]:
    BONUS[r][c] = 3
for r, c in [(1,5),(1,9),(5,1),(5,5),(5,9),(5,13),
             (9,1),(9,5),(9,9),(9,13),(13,5),(13,9)]:
    BONUS[r][c] = 2
for r, c in [(0,3),(0,11),(2,6),(2,8),(3,0),(3,7),(3,14),(6,2),(6,6),(6,8),
             (6,12),(7,3),(7,11),(8,2),(8,6),(8,8),(8,12),(11,0),(11,7),
             (11,14),(12,6),(12,8),(14,3),(14,11)]:
    BONUS[r][c] = 1

BONUS_T = torch.zeros(4, BS, BS)
for r in range(BS):
    for c in range(BS):
        b = BONUS[r][c]
        if b > 0:
            BONUS_T[b - 1, r, c] = 1.0

# ── WORD LIST + TRIE ──────────────────────────────────────────────────
_FALLBACK = {
    'AA','AB','AD','AE','AG','AH','AI','AL','AM','AN','AR','AS','AT','AW','AX','AY',
    'BA','BE','BI','BO','BY','DA','DE','DO','ED','EF','EH','EL','EM','EN','ER','ES',
    'ET','EX','FA','FE','GO','HA','HE','HI','HM','HO','ID','IF','IN','IS','IT',
    'JO','KA','KI','LA','LI','LO','MA','ME','MI','MO','MU','MY','NA','NE','NO','NU',
    'OD','OE','OF','OH','OI','OM','ON','OP','OR','OS','OW','OX','OY','PA','PE','PI',
    'QI','RE','SH','SI','SO','TA','TI','TO','UH','UM','UN','UP','UR','US','UT',
    'WE','WO','XI','XU','YA','YE','YO','ZA',
    'CAT','DOG','RAT','BAT','HAT','RAN','CAN','MAN','FAN','PAN','TAN','BAN',
    'RUN','FUN','SUN','GUN','BET','GET','JET','LET','MET','NET','PET','SET','WET',
    'BIG','DIG','FIG','JIG','PIG','RIG','BOX','FOX','MAX','TAX','LAX','WAX','ZAX',
    'ATE','APE','ACE','AGE','ARE','AXE','AYE','OAK','OAR','OAT','ODD','ODE',
    'OHM','OIL','OLD','ONE','ORB','ORE','OUR','OUT','OWE','OWL','OWN','ICE',
    'ILL','INK','INN','IRE','ARM','ART','ACT','ADD','AGO','AID','AIM','AIR',
    'EAR','EEL','EGG','END','ERA','EWE','EYE','FAD','FAR','FAT','FAX','FED',
    'FEW','FIT','FIX','FLY','FOG','FRY','GAL','GAP','GAS','GAY','GEL','GEM',
    'GOD','GOT','GUM','GUY','GYM','HAD','HAM','HAS','HAY','HEM','HER','HEW',
    'HIM','HIP','HIT','HOG','HOP','HOT','HOW','HUG','HUM','JAB','JAM','JAR',
    'JAW','JAY','JOB','JOG','JOT','JOY','JUG','KEG','KID','KIT','LAD','LAW',
    'LAY','LEA','LED','LEG','LID','LIE','LIT','LOB','LOG','LOT','LOW','MAP',
    'MAR','MAT','MAY','MID','MIX','MOB','MOD','MOM','MOP','MOW','MUD','MUG',
    'NAP','NAY','NIB','NIT','NOD','NOT','NOW','NUT','PAD','PAL','PAR','PAT',
    'PAW','PAY','PEA','PEG','PEN','PET','PEW','PIE','PIG','PIT','POD','POP',
    'POT','POW','PUB','PUP','PUT','RAG','RAM','RAP','RAW','RAY','RED','RIB',
    'RID','RIG','RIM','RIP','ROB','ROD','ROT','ROW','RUB','RUG','RUM','RUT',
    'SAG','SAP','SAT','SAW','SAY','SEA','SET','SEW','SKI','SKY','SLY','SOB',
    'SOD','SOW','SOY','SPA','SPY','SUE','SUM','TAB','TAD','TAP','TAR','TAX',
    'TEA','TED','TEN','TIE','TIP','TOE','TON','TOP','TOY','TUB','TUG','TWO',
    'URN','USE','VAT','VET','VOW','WAD','WAR','WAY','WEB','WED','WIG','WIT',
    'WOE','WOK','WOO','YAK','YAM','YAP','YEA','YES','YET','YEW','YOU','ZAP',
    'ZED','ZOO','CATS','DOGS','BATS','HATS','RATS','RUNS','FUNS','BETS','JETS',
    'NETS','SETS','GETS','LETS','METS','PETS','WETS','VETS','BIGS','DIGS',
    'FIGS','JIGS','PIGS','RIGS','WIGS','CANS','MANS','FANS','PANS','TANS',
    'BANS','VANS','GUST','RUST','MUST','JUST','BUST','DUST','LUST',
    'LAND','SAND','BAND','HAND','WAND','RAND','REND','BEND','FEND','LEND',
    'MEND','SEND','TEND','VEND','BIND','FIND','KIND','MIND','WIND','BOND',
    'FOND','POND','WOND','FUND','BUNT','HUNT','PUNT','RUNT','STUN',
}

def load_words():
    path = os.path.join(CKPT_DIR, f'twl{MAX_WORD}.txt')
    if os.path.exists(path):
        with open(path) as f:
            return {w.strip().upper() for w in f
                    if 2 <= len(w.strip()) <= MAX_WORD and w.strip().isalpha()}
    url = 'https://raw.githubusercontent.com/redbo/scrabble/master/dictionary.txt'
    try:
        with urllib.request.urlopen(url, timeout=30) as r:
            words = {w.decode().strip().upper() for w in r
                     if 2 <= len(w.decode().strip()) <= MAX_WORD
                     and w.decode().strip().isalpha()}
        with open(path, 'w') as f:
            f.write('\n'.join(sorted(words)))
        print(f"Downloaded {len(words):,} words (max {MAX_WORD} letters)")
        return words
    except Exception as e:
        print(f"Download failed ({e}). Using built-in fallback.")
        return {w for w in _FALLBACK if len(w) <= MAX_WORD}

def build_trie(ws):
    root = {}
    for w in ws:
        n = root
        for ch in w:
            n = n.setdefault(ch, {})
        n['$'] = w
    return root

# ── LEAVE QUALITY + THREAT ESTIMATORS ─────────────────────────────────
def leave_potential(rack):
    if not rack:
        return 0.0
    vow = sum(1 for t in rack if t in VOWELS)
    con = sum(1 for t in rack if t not in VOWELS and t != '?')
    bal = 1.0 - abs(vow - con * 0.65) / 7.0
    syn = sum(SYNERGY.get(t, 0.0) for t in rack)
    dups = sum(max(0, rack.count(t) - 1) for t in set(rack) if t != '?')
    return max(0.0, bal * 0.4 + syn * 0.15 - dups * 0.25)

def board_danger(board, r, c, h, word):
    if r < 0:
        return 0.0
    dr, dc = (0, 1) if h else (1, 0)
    danger = 0.0
    for i in range(len(word)):
        rr, cc = r + i * dr, c + i * dc
        for d2r, d2c in [(-1,0),(1,0),(0,-1),(0,1)]:
            nr, nc = rr + d2r, cc + d2c
            if 0 <= nr < BS and 0 <= nc < BS and not board[nr][nc]:
                bt = BONUS[nr][nc]
                if bt == 4:
                    danger += 1.0
                elif bt == 3:
                    danger += 0.5
    return min(1.0, danger / 3.0)

# ── FAST TRIE + MIXED LEAVE-EQUITY + EXCHANGE MOVE GENERATOR ──────────
def gen_moves(board, rack, ws, trie, can_exch=False, limit=K_MOVES):
    has = any(board[r][c] for r in range(BS) for c in range(BS))
    rack_cnt = [0] * 26
    blanks = 0
    for ch in rack:
        if ch == '?':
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
                    if (r > 0 and b[r-1][c]) or (r < BS-1 and b[r+1][c]) or \
                       (c > 0 and row[c-1]) or (c < BS-1 and row[c+1]):
                        is_anc[r][c] = True
                    ab, rr = [], r - 1
                    while rr >= 0 and b[rr][c]:
                        ab.append(b[rr][c]); rr -= 1
                    bl, rr = [], r + 1
                    while rr < BS and b[rr][c]:
                        bl.append(b[rr][c]); rr += 1
                    if ab or bl:
                        ab.reverse()
                        pre, suf = ''.join(ab), ''.join(bl)
                        has_cross[r][c] = True
                        csum[r][c] = sum(TILE_VAL[x] for x in ab) + sum(TILE_VAL[x] for x in bl)
                        m = 0
                        for li, ch in enumerate(LETTERS):
                            if (pre + ch + suf) in ws:
                                m |= (1 << li)
                        cmask[r][c] = m

        def dfs(r, c0, c, node, mv, wm, cs, placed, bl_left, touched):
            if '$' in node and placed > 0 and touched and (c >= BS or not b[r][c]):
                word = node['$']
                tot = mv * wm + cs + (50 if placed == 7 else 0)
                ro, co = (r, c0) if horiz else (c0, r)
                key = (ro, co, horiz, word)
                if key not in seen:
                    seen.add(key)
                    moves.append((tot, ro, co, horiz, word, placed))
            if c >= BS or (c - c0) >= MAX_WORD:
                return
            ex = b[r][c]
            if ex:
                nxt = node.get(ex)
                if nxt is not None:
                    dfs(r, c0, c + 1, nxt, mv + TILE_VAL[ex], wm, cs, placed, bl_left, True)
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
                        dfs(r, c0, c + 1, nxt, mv + tv, nwm, cs + cadd, placed + 1, 0, tn)
                        rack_cnt[li] += 1
                else:
                    for ch, nxt in node.items():
                        if ch == '$':
                            continue
                        li = L2I[ch]
                        if not (m & (1 << li)):
                            continue
                        tv = TILE_VAL[ch] * lm
                        cadd = (cs0 + tv) * wf if hc else 0
                        if rack_cnt[li] > 0:
                            rack_cnt[li] -= 1
                            dfs(r, c0, c + 1, nxt, mv + tv, nwm, cs + cadd, placed + 1, bl_left, tn)
                            rack_cnt[li] += 1
                        else:
                            dfs(r, c0, c + 1, nxt, mv + tv, nwm, cs + cadd, placed + 1, bl_left - 1, tn)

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
                                ok = False; break
                            mv += TILE_VAL[row[cc]]
                        if ok:
                            dfs(r, c0, ac, node, mv, 1, 0, 0, blanks, True)
                else:
                    for c0 in range(max(pa + 1, ac - (MAX_WORD - 1)), ac + 1):
                        if c0 > 0 and row[c0 - 1]:
                            continue
                        dfs(r, c0, c0, trie, 0, 1, 0, 0, blanks, False)
                pa = ac

    scan_dir(board, True)
    scan_dir([[board[c][r] for c in range(BS)] for r in range(BS)], False)

    exch_opts = []
    if can_exch and len(rack) >= 2:
        seen_t, scored_tiles = set(), []
        has_u = ('U' in rack)
        for idx_t, t in enumerate(rack):
            dup = t in seen_t
            seen_t.add(t)
            ks = (SYNERGY.get(t, 0.0) - (0.6 if dup else 0.0)
                  - (0.45 if t == 'Q' and not has_u else 0.0)
                  - (0.2 if t in ('V', 'W') else 0.0))
            scored_tiles.append((ks, idx_t, t))
        scored_tiles.sort(key=lambda x: x[0])
        seen_ex = set()
        for cnt in (2, 4, len(rack)):
            if cnt > len(rack):
                continue
            swap = ''.join(sorted(x[2] for x in scored_tiles[:cnt]))
            if swap and swap not in seen_ex:
                seen_ex.add(swap)
                exch_opts.append((0, -1, -1, False, swap, 0))

    word_cap = max(1, limit - len(exch_opts))
    if len(moves) > word_cap:
        by_raw = sorted(moves, key=lambda x: -x[0])
        top_n = (word_cap * 3) // 4
        kept = by_raw[:top_n]
        used = set(kept)
        # Re-rank remaining top placements by immediate score + leave quality - danger
        pool_eval = []
        for mv in by_raw[top_n:top_n + 200]:
            sc2, r, c, h, word, _ = mv
            rc = list(rack)
            dr, dc = (0, 1) if h else (1, 0)
            for j, l in enumerate(word):
                ri, ci = r + j * dr, c + j * dc
                if not board[ri][ci]:
                    if l in rc: rc.remove(l)
                    elif '?' in rc: rc.remove('?')
            eq = sc2 + 14.0 * leave_potential(rc) - 4.0 * board_danger(board, r, c, h, word)
            pool_eval.append((eq, mv))
        pool_eval.sort(key=lambda x: -x[0])
        for _, mv in pool_eval:
            if len(kept) >= word_cap:
                break
            if mv not in used:
                kept.append(mv); used.add(mv)
        moves = kept
    else:
        moves.sort(key=lambda x: -x[0])

    return (moves[:word_cap] + exch_opts)[:limit]

# ── GAME (OFFICIAL ENDGAME SCORING + TILE EXCHANGE + CLONE) ───────────
class Game:
    def __init__(self):
        self.reset()

    def reset(self):
        self.board = [[None]*BS for _ in range(BS)]
        self.board_idx = np.full((BS, BS), 26, dtype=np.uint8)
        self.board_cnt = defaultdict(int)
        self.bag = list(BASE_BAG)
        random.shuffle(self.bag)
        self.racks = [[], []]
        self.scores = [0, 0]
        self.current = 0
        self.turn = 0
        self.passes = 0
        self.over = False
        self.opp_passed = [False, False]
        self.phi = [0.0, 0.0]
        for p in range(2):
            self._draw(p)
            self.phi[p] = leave_potential(self.racks[p])

    def clone(self):
        c = Game.__new__(Game)
        c.board = [row[:] for row in self.board]
        c.board_idx = self.board_idx.copy()
        c.board_cnt = defaultdict(int, self.board_cnt)
        c.bag = list(self.bag)
        c.racks = [list(self.racks[0]), list(self.racks[1])]
        c.scores = list(self.scores)
        c.current = self.current
        c.turn = self.turn
        c.passes = self.passes
        c.over = self.over
        c.opp_passed = list(self.opp_passed)
        c.phi = list(self.phi)
        return c

    def _draw(self, p):
        need = max(0, 7 - len(self.racks[p]))
        if need:
            self.racks[p].extend(self.bag[:need])
            del self.bag[:need]

    def apply(self, move, shape_coef=SHAPE_COEF):
        p = self.current
        if move is None:
            self.passes += 1
            self.opp_passed[p] = True
            sc, dng = 0, 0.0
        elif move[1] == -1:
            # Official tile exchange (returns swapped tiles to bag and reshuffles)
            swap = list(move[4])
            rack = list(self.racks[p])
            removed = []
            for t in swap:
                if t in rack:
                    rack.remove(t)
                    removed.append(t)
            n_draw = min(len(removed), len(self.bag))
            rack.extend(self.bag[:n_draw])
            del self.bag[:n_draw]
            self.bag.extend(removed)
            random.shuffle(self.bag)
            self.racks[p] = rack
            self.passes += 1
            self.opp_passed[p] = True
            sc, dng = 0, 0.0
        else:
            sc, r, c, h, word = move[:5]
            dr, dc = (0, 1) if h else (1, 0)
            rack = list(self.racks[p])
            for i, l in enumerate(word):
                ri, ci = r + i * dr, c + i * dc
                if not self.board[ri][ci]:
                    if l in rack:
                        rack.remove(l)
                    elif '?' in rack:
                        rack.remove('?')
                    self.board[ri][ci] = l
                    self.board_idx[ri, ci] = L2I[l]
                    self.board_cnt[l] += 1
            dng = board_danger(self.board, r, c, h, word)
            self.racks[p] = rack
            self._draw(p)
            self.scores[p] += sc
            self.passes = 0
            self.opp_passed[p] = False

        went_out = (not self.racks[p] and not self.bag)
        done = went_out or self.passes >= 6 or self.turn >= MAX_TURNS
        if done:
            if went_out:
                opp_rem = sum(TILE_VAL.get(t, 0) for t in self.racks[1 - p])
                self.scores[p] += opp_rem
                self.scores[1 - p] -= opp_rem
            else:
                for pp in range(2):
                    self.scores[pp] -= sum(TILE_VAL.get(t, 0) for t in self.racks[pp])
            self.over = True

        new_phi = 0.0 if self.over else leave_potential(self.racks[p])
        shaped = shape_coef * (GAMMA * new_phi - self.phi[p]) - DANGER_PEN * dng
        self.phi[p] = new_phi
        self.current = 1 - self.current
        self.turn += 1
        return sc, shaped

# ── BELIEF STATE + SPATIAL MOVE FOOTPRINT ENCODING ────────────────────
N_B, N_V, N_MF = 30, 59, 9

def encode_np(g, ws, trie, limit=K_MOVES):
    p = g.current
    opp = 1 - p
    rack = g.racks[p]

    vec = np.zeros(N_V, dtype=np.float32)
    mc = defaultdict(int)
    for t in rack:
        idx = L2I.get(t, 26) if t != '?' else 26
        vec[idx] += 1.0 / 7.0
        mc[t if t != '?' else '?'] += 1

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
    vec[58] = g.turn / float(MAX_TURNS)

    moves = gen_moves(g.board, rack, ws, trie, can_exch=(len(g.bag) >= 7), limit=limit)
    mf = np.zeros((limit, N_MF), dtype=np.float32)
    mm = np.zeros(limit, dtype=bool)
    mcells = np.full((limit, MAX_WORD), 225, dtype=np.uint8)
    mm[0] = True

    for i, (sc2, r, c, h, word, placed) in enumerate(moves):
        rc = list(rack)
        if r == -1:
            for t in word:
                if t in rc: rc.remove(t)
        else:
            dr, dc = (0, 1) if h else (1, 0)
            for j, l in enumerate(word):
                ri, ci = r + j * dr, c + j * dc
                if j < MAX_WORD:
                    mcells[i, j] = ri * BS + ci
                if not g.board[ri][ci]:
                    if l in rc: rc.remove(l)
                    elif '?' in rc: rc.remove('?')
        lv = leave_potential(rc)
        dng = board_danger(g.board, r, c, h, word)
        mf[i] = (sc2 / 150., 0.0 if r == -1 else len(word) / 15.,
                 0.5 if r == -1 else r / 14., 0.5 if c == -1 else c / 14.,
                 float(h), float(placed == 7),
                 sum(TILE_VAL.get(t, 0) for t in rc) / 70., lv / 3.0, dng)
        mm[i] = True
    return g.board_idx, vec, mf, mm, mcells, moves

# ── MULTI-CORE ENV WORKERS (MIRROR + LEAGUE SUPPORT) ──────────────────
class EnvShard:
    def __init__(self, n, ws, trie, m_end):
        self.n, self.ws, self.trie = n, ws, trie
        self.m_end = m_end  # [0..m_end) mirror self-play, [m_end..n) league
        self.games = [Game() for _ in range(n)]
        self.mcache = [[] for _ in range(n)]
        self.thr = 1e9
        self.shape_coef = SHAPE_COEF
        self.pending = {}
        self.opp_mcache = {}
        self.b = np.empty((n, BS, BS), dtype=np.uint8)
        self.v = np.empty((n, N_V), dtype=np.float32)
        self.mf = np.empty((n, K_MOVES, N_MF), dtype=np.float32)
        self.mm = np.empty((n, K_MOVES), dtype=bool)
        self.mc = np.full((n, K_MOVES, MAX_WORD), 225, dtype=np.uint8)

    def get_obs(self):
        for i, g in enumerate(self.games):
            b, v, mf, mm, mc, mvs = encode_np(g, self.ws, self.trie)
            self.b[i], self.v[i], self.mf[i], self.mm[i], self.mc[i] = b, v, mf, mm, mc
            self.mcache[i] = mvs
        return self.b, self.v, self.mf, self.mm, self.mc

    def _end_sig(self, g, learner_p):
        margin = g.scores[learner_p] - g.scores[1 - learner_p]
        win_sig = math.copysign(RANK_BONUS, margin) if margin != 0 else 0.0
        pct_sig = 2.0 * (1.0 if g.scores[learner_p] >= self.thr else -1.0)
        return win_sig + pct_sig

    def step_phase1(self, actions, use_league):
        rews = np.zeros(self.n, dtype=np.float32)
        dones = np.zeros(self.n, dtype=bool)
        finals = []
        self.pending.clear()
        self.opp_mcache.clear()
        opp_idxs, ob, ov, omf, omm, omc = [], [], [], [], [], []
        split = self.m_end if use_league else self.n

        for i, a in enumerate(actions):
            g = self.games[i]
            p = g.current
            moves = self.mcache[i]
            move = moves[a] if moves and a < len(moves) else None
            sc, shaped = g.apply(move, self.shape_coef)
            rew = sc / 25.0 + shaped
            if i < split:
                if g.over:
                    rew += self._end_sig(g, p)
                    finals.append(float(g.scores[p]))
                    dones[i] = True
                    g.reset()
                rews[i] = rew
            else:
                if g.over:
                    rew += self._end_sig(g, p)
                    finals.append(float(g.scores[p]))
                    dones[i] = True
                    rews[i] = rew
                    g.reset()
                else:
                    self.pending[i] = (p, rew)
                    b, v, mf, mm, mc, mvs = encode_np(g, self.ws, self.trie)
                    self.opp_mcache[i] = mvs
                    opp_idxs.append(i)
                    ob.append(b); ov.append(v); omf.append(mf); omm.append(mm); omc.append(mc)

        if not use_league:
            b, v, mf, mm, mc = self.get_obs()
            return rews, dones, finals, b, v, mf, mm, mc

        if opp_idxs:
            opp_pack = (opp_idxs, np.asarray(ob), np.asarray(ov),
                        np.asarray(omf), np.asarray(omm), np.asarray(omc))
        else:
            opp_pack = ([], None, None, None, None, None)
        return rews, dones, finals, opp_pack

    def step_phase2(self, rews, dones, finals, opp_idxs, opp_actions):
        for i, oa in zip(opp_idxs, opp_actions):
            g = self.games[i]
            learner_p, base_rew = self.pending[i]
            mvs = self.opp_mcache[i]
            omv = mvs[oa] if mvs and oa < len(mvs) else None
            osc, _ = g.apply(omv, self.shape_coef)
            rew = base_rew - osc / 25.0
            if g.over:
                rew += self._end_sig(g, learner_p)
                finals.append(float(g.scores[learner_p]))
                dones[i] = True
                g.reset()
            rews[i] = rew
        b, v, mf, mm, mc = self.get_obs()
        return rews, dones, finals, b, v, mf, mm, mc

def _worker_loop(conn, n, m_end, ws, trie, seed):
    random.seed(seed)
    shard = EnvShard(n, ws, trie, m_end)
    last_state = None
    while True:
        cmd, payload = conn.recv()
        if cmd == 'obs':
            conn.send(shard.get_obs())
        elif cmd == 'step1':
            acts, use_league = payload
            res = shard.step_phase1(acts, use_league)
            if not use_league:
                conn.send(res)
            else:
                rews, dones, finals, opp_pack = res
                last_state = (rews, dones, finals, opp_pack[0])
                conn.send((len(opp_pack[0]), opp_pack[1:]))
        elif cmd == 'step2':
            rews, dones, finals, opp_idxs = last_state
            conn.send(shard.step_phase2(rews, dones, finals, opp_idxs, payload))
        elif cmd == 'cfg':
            shard.thr, shard.shape_coef = payload
        elif cmd == 'close':
            conn.close(); break

class ParallelEnvs:
    def __init__(self, n_envs, ws, trie, dev, n_workers=N_WORKERS):
        self.n, self.dev = n_envs, dev
        self.e_league = int(n_envs * LEAGUE_FRAC)
        self.e_mirror = n_envs - self.e_league
        self.bonus_gpu = BONUS_T.to(dev)
        in_nb = hasattr(__builtins__, '__IPYTHON__') or not os.path.exists(globals().get('__file__', ''))
        can_fork = 'fork' in mp.get_all_start_methods()
        use_mp = n_workers > 1 and n_envs >= n_workers and (can_fork or (__name__ == '__main__' and not in_nb))
        self.procs, self.conns = [], []
        if use_mp:
            ctx = mp.get_context('fork' if can_fork else 'spawn')
            sizes = [n_envs // n_workers + (1 if i < n_envs % n_workers else 0) for i in range(n_workers)]
            self.offsets, off = [], 0
            for wi, sz in enumerate(sizes):
                if sz == 0: continue
                m_end = max(0, min(sz, self.e_mirror - off))
                pc, cc = ctx.Pipe()
                p = ctx.Process(target=_worker_loop, args=(cc, sz, m_end, ws, trie, 1000 + wi), daemon=True)
                p.start(); cc.close()
                self.procs.append(p); self.conns.append(pc); self.offsets.append((off, off + sz)); off += sz
            self.shard = None
            print(f"Env workers: {len(self.procs)} CPU processes ({self.e_mirror} mirror / {self.e_league} league)")
        else:
            self.shard = EnvShard(n_envs, ws, trie, self.e_mirror)
            print(f"Env workers: single-process fast Trie ({self.e_mirror} mirror / {self.e_league} league)")

    def set_cfg(self, thr, shape_coef):
        if self.shard is not None:
            self.shard.thr, self.shard.shape_coef = thr, shape_coef
        else:
            for c in self.conns: c.send(('cfg', (thr, shape_coef)))

    def _to_gpu(self, b_np, v_np, mf_np, mm_np, mc_np):
        n_b = b_np.shape[0]
        bt = torch.from_numpy(b_np).to(self.dev, dtype=torch.long, non_blocking=True)
        planes = F.one_hot(bt, 27)[..., :26].permute(0, 3, 1, 2).float()
        bp = torch.cat([planes, self.bonus_gpu.unsqueeze(0).expand(n_b, -1, -1, -1)], 1)
        return (bp,
                torch.from_numpy(v_np).to(self.dev, non_blocking=True),
                torch.from_numpy(mf_np).to(self.dev, non_blocking=True),
                torch.from_numpy(mm_np).to(self.dev, non_blocking=True),
                torch.from_numpy(mc_np).to(self.dev, non_blocking=True))

    def get_obs(self):
        if self.shard is not None:
            return self._to_gpu(*self.shard.get_obs())
        for c in self.conns: c.send(('obs', None))
        bs, vs, mfs, mms, mcs = zip(*(c.recv() for c in self.conns))
        return self._to_gpu(np.concatenate(bs), np.concatenate(vs),
                            np.concatenate(mfs), np.concatenate(mms), np.concatenate(mcs))

    def step(self, actions_cpu, opp_net=None, amp_dtype=torch.float32, use_amp=False, k=KMAX):
        acts = actions_cpu.tolist()
        use_league = (opp_net is not None and self.e_league > 0)

        if self.shard is not None:
            res = self.shard.step_phase1(acts, use_league)
            if not use_league:
                rews, dones, finals, b, v, mf, mm, mc = res
            else:
                rews, dones, finals, (opp_idxs, ob, ov, omf, omm, omc) = res
                if opp_idxs:
                    gpu_o = self._to_gpu(ob, ov, omf, omm, omc)
                    with torch.inference_mode(), torch.amp.autocast('cuda', dtype=amp_dtype, enabled=use_amp):
                        olg, _, _, _ = opp_net(*gpu_o, k)
                    oacts = Categorical(logits=olg).sample().cpu().tolist()
                else:
                    oacts = []
                rews, dones, finals, b, v, mf, mm, mc = self.shard.step_phase2(rews, dones, finals, opp_idxs, oacts)
        else:
            for c, (lo, hi) in zip(self.conns, self.offsets):
                c.send(('step1', (acts[lo:hi], use_league)))
            if not use_league:
                res = [c.recv() for c in self.conns]
            else:
                p1 = [c.recv() for c in self.conns]
                counts = [r[0] for r in p1]
                non_empty = [r[1] for r in p1 if r[0] > 0]
                if non_empty:
                    ob = np.concatenate([x[0] for x in non_empty])
                    ov = np.concatenate([x[1] for x in non_empty])
                    omf = np.concatenate([x[2] for x in non_empty])
                    omm = np.concatenate([x[3] for x in non_empty])
                    omc = np.concatenate([x[4] for x in non_empty])
                    gpu_o = self._to_gpu(ob, ov, omf, omm, omc)
                    with torch.inference_mode(), torch.amp.autocast('cuda', dtype=amp_dtype, enabled=use_amp):
                        olg, _, _, _ = opp_net(*gpu_o, k)
                    all_oa = Categorical(logits=olg).sample().cpu().tolist()
                else:
                    all_oa = []
                off = 0
                for c, cnt in zip(self.conns, counts):
                    c.send(('step2', all_oa[off:off + cnt])); off += cnt
                res = [c.recv() for c in self.conns]
            rews = np.concatenate([r[0] for r in res])
            dones = np.concatenate([r[1] for r in res])
            finals = [f for r in res for f in r[2]]
            b = np.concatenate([r[3] for r in res]); v = np.concatenate([r[4] for r in res])
            mf = np.concatenate([r[5] for r in res]); mm = np.concatenate([r[6] for r in res])
            mc = np.concatenate([r[7] for r in res])

        return (torch.from_numpy(rews).to(self.dev, non_blocking=True),
                torch.from_numpy(dones).to(self.dev, dtype=torch.float32, non_blocking=True),
                finals, self._to_gpu(b, v, mf, mm, mc))

    def close(self):
        for c in self.conns:
            try: c.send(('close', None))
            except Exception: pass
        for p in self.procs: p.join(timeout=1)

# ── LOCAL-ATTENTION NCA + CANDIDATE SELF-ATTENTION ────────────────────
def _make_nb_mask():
    mask = torch.zeros(1, 1, 9, BS * BS)
    dirs = [(-1,-1),(-1,0),(-1,1),(0,-1),(0,0),(0,1),(1,-1),(1,0),(1,1)]
    for r in range(BS):
        for c in range(BS):
            p = r * BS + c
            for ni, (dr, dc) in enumerate(dirs):
                if not (0 <= r + dr < BS and 0 <= c + dc < BS):
                    mask[0, 0, ni, p] = -1e4
    return mask

class LocalAttnStep(nn.Module):
    def __init__(self, ch, cond_dim, heads=HEADS, extra_in=0):
        super().__init__()
        assert ch % heads == 0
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
        nn.init.orthogonal_(self.mlp[-1].weight, 0.05)
        nn.init.zeros_(self.mlp[-1].bias)

    def forward(self, x, cond, fwd_ctx=None):
        B = x.shape[0]
        h = self.in_mix(torch.cat([x, fwd_ctx], 1)) if fwd_ctx is not None else x
        h = self.norm(h)

        q = (self.q_proj(h) + self.cond_q(cond)[:, :, None, None]).view(B, self.H, self.dh, 1, 225)
        kv = F.unfold(self.kv_proj(h), kernel_size=3, padding=1)
        kv = kv.view(B, 2, self.H, self.dh, 9, 225)
        k_nb, v_nb = kv[:, 0], kv[:, 1]

        scores = (q * k_nb).sum(dim=2) / math.sqrt(self.dh) + self.rel_bias + self.nb_mask
        attn = scores.float().softmax(dim=2).to(x.dtype)
        msg = (attn.unsqueeze(2) * v_nb).sum(dim=3).reshape(B, self.ch, BS, BS)
        return x + self.mlp(torch.cat([h, msg], dim=1))

class CandSelfAttn(nn.Module):
    def __init__(self, dim, heads=HEADS):
        super().__init__()
        assert dim % heads == 0
        self.H, self.dh, self.dim = heads, dim // heads, dim
        self.norm = nn.LayerNorm(dim)
        self.qkv = nn.Linear(dim, 3 * dim)
        self.proj = nn.Linear(dim, dim)
        nn.init.orthogonal_(self.proj.weight, 0.1)
        nn.init.zeros_(self.proj.bias)

    def forward(self, x, mm):
        B, K, D = x.shape
        h = self.norm(x)
        q, k, v = self.qkv(h).view(B, K, 3, self.H, self.dh).permute(2, 0, 3, 1, 4)
        att = (q @ k.transpose(-2, -1)) / math.sqrt(self.dh)
        att = att.float().masked_fill(~mm[:, None, None, :], -1e9).softmax(-1).to(x.dtype)
        out = (att @ v).transpose(1, 2).reshape(B, K, D)
        return x + self.proj(out)

# ── DEMON NETWORK (Forward-Backward NCA + Cand Attn + MuZero + EZ) ────
class DemonNet(nn.Module):
    def __init__(self, ch=CH, heads=HEADS, n_chance=N_CHANCE):
        super().__init__()
        assert ch % 8 == 0 and ch % heads == 0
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
        self.move_enc = nn.Sequential(
            nn.Linear(N_MF, md), nn.SiLU(), nn.Linear(md, md)
        )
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

        nn.init.orthogonal_(self.pi_q.weight, 0.01)
        nn.init.orthogonal_(self.pi_s.weight, 0.01)

    def compile_steps(self):
        if USE_COMPILE and hasattr(torch, "compile"):
            try:
                self.fwd_nca = torch.compile(self.fwd_nca)
                self.bwd_nca = torch.compile(self.bwd_nca)
                print("Compiled LocalAttnStep kernels for B300")
            except Exception as e:
                print(f"torch.compile skipped ({e})")

    def represent(self, bp, vec, k=KMAX):
        cond = self.cond_net(vec)
        x = self.stem(bp) + self.vec_in(vec)[:, :, None, None]

        fwd_states = []
        for _ in range(k):
            fwd_states.append(x)
            x = self.fwd_nca(x, cond)

        b = self.back_init(x)
        for t in reversed(range(k)):
            b = self.bwd_nca(b, cond, fwd_ctx=fwd_states[t])

        z_grid = self.out_norm(x + b)
        pool = torch.cat([z_grid.mean((2, 3)), z_grid.amax((2, 3))], 1)
        return pool, z_grid

    def forward(self, bp, vec, mf, mm, mcells, k=KMAX):
        pool, z_grid = self.represent(bp, vec, k)

        B, K, W = mcells.shape
        z_pad = torch.cat([z_grid.reshape(B, self.ch, 225),
                           z_grid.new_zeros(B, self.ch, 1)], dim=2)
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

    def world_model_loss(self, pool_t, me_act, pool_next, rew_true, not_done):
        z_after = pool_t + self.after_net(torch.cat([pool_t, me_act], 1))
        r_hat = self.rew_head(z_after).squeeze(1)
        l_rew = F.smooth_l1_loss(r_hat.float() * not_done, rew_true * not_done)

        c_logits = self.chance_enc(torch.cat([z_after, pool_next.detach()], 1))
        c_probs = F.gumbel_softmax(c_logits.float(), tau=1.0, hard=True)
        c_prior = self.chance_prior(z_after)
        l_chance = F.kl_div(F.log_softmax(c_prior.float(), -1),
                            F.softmax(c_logits.detach().float(), -1), reduction='batchmean')
        c_vec = (c_probs.to(self.chance_emb.weight.dtype) @ self.chance_emb.weight).to(z_after.dtype)
        z_next = z_after + self.next_dyn(torch.cat([z_after, c_vec], 1))

        p1 = F.normalize(self.pred(self.proj(z_next)).float(), dim=-1)
        z2 = F.normalize(self.proj(pool_next).detach().float(), dim=-1)
        denom = not_done.sum().clamp(min=1.0)
        l_ez = ((1.0 - (p1 * z2).sum(-1)) * not_done).sum() / denom
        return l_rew, l_ez + 0.1 * l_chance

    @torch.inference_mode()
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

class RunStd:
    def __init__(self):
        self.mean, self.var, self.count = 0.0, 1.0, 1e-4

    def update(self, x):
        bm, bv, bc = x.mean().item(), x.var().item(), x.numel()
        d = bm - self.mean
        tot = self.count + bc
        self.mean += d * bc / tot
        m2 = self.var * self.count + bv * bc + d * d * self.count * bc / tot
        self.var = m2 / tot
        self.count = tot

def save_weights(net, path, rstd=1.0, best_mean=-1.0):
    tmp = path + ".tmp"
    sd = {k.replace("_orig_mod.", ""): v for k, v in net.state_dict().items()}
    torch.save({"ch": net.ch, "heads": net.heads, "n_chance": net.n_chance,
                "max_word": MAX_WORD, "rstd": float(rstd),
                "best_mean": float(best_mean), "state_dict": sd}, tmp)
    os.replace(tmp, path)
    callback = globals().get("on_checkpoint")
    if callable(callback):
        callback()

def load_weights(path, dev="cpu"):
    ck = torch.load(path, map_location=dev)
    net = DemonNet(ck["ch"], ck.get("heads", HEADS), ck.get("n_chance", N_CHANCE)).to(dev)
    sd = {k.replace("_orig_mod.", ""): v for k, v in ck["state_dict"].items()}
    net.load_state_dict(sd)
    net.rstd = float(ck.get("rstd", 1.0))
    net.eval()
    return net

# ── SUPERHUMAN PLAY-TIME HEAD (Exact Endgame + Bayesian Search + Dream) ─
class Head:
    def __init__(self, net, ws, trie, dev):
        self.net, self.ws, self.trie, self.dev = net, ws, trie, dev
        self.bonus_gpu = BONUS_T.to(dev)
        self.expect_board = None
        self.dreams = 0
        self.replans = 0

    def reset(self):
        self.expect_board = None

    def _to_gpu_batch(self, items):
        bs = np.asarray([x[0] for x in items])
        vs = np.asarray([x[1] for x in items])
        mfs = np.asarray([x[2] for x in items])
        mms = np.asarray([x[3] for x in items])
        mcs = np.asarray([x[4] for x in items])
        bt = torch.from_numpy(bs).to(self.dev, dtype=torch.long)
        planes = F.one_hot(bt, 27)[..., :26].permute(0, 3, 1, 2).float()
        bp = torch.cat([planes, self.bonus_gpu.unsqueeze(0).expand(len(items), -1, -1, -1)], 1)
        return (bp, torch.from_numpy(vs).to(self.dev), torch.from_numpy(mfs).to(self.dev),
                torch.from_numpy(mms).to(self.dev), torch.from_numpy(mcs).to(self.dev))

    def _unseen_tiles(self, g):
        rem = []
        rack_cnt = defaultdict(int)
        for t in g.racks[g.current]:
            rack_cnt[t] += 1
        for _, l, freq in TILE_ITEMS:
            left = max(0, freq - g.board_cnt.get(l, 0) - rack_cnt.get(l, 0))
            rem.extend([l] * left)
        return rem

    def _exact_endgame_pick(self, g, moves, cands):
        """When bag == 0, opponent's rack is 100% known -> exact 2-ply minimax."""
        p = g.current
        opp = 1 - p
        opp_rack = self._unseen_tiles(g)
        cands = [int(i) for i in cands[:EXACT_TOP]]

        sims, term_val, leaf_jobs = [], {}, []
        for idx in cands:
            sim = g.clone()
            sc1, _ = sim.apply(moves[idx], shape_coef=0.0)
            if sim.over:
                margin = sim.scores[p] - sim.scores[opp]
                term_val[idx] = 1e4 + margin if margin > 0 else (-1e4 + margin if margin < 0 else 0.0)
                continue
            sim.racks[opp] = list(opp_rack)
            omvs = gen_moves(sim.board, opp_rack, self.ws, self.trie, can_exch=False, limit=EXACT_OPP_K)
            if not omvs:
                omvs = [None]
            sims.append((idx, sc1, sim, omvs))
            for oi, omv in enumerate(omvs):
                s2 = sim.clone()
                osc, _ = s2.apply(omv, shape_coef=0.0)
                if s2.over:
                    margin = s2.scores[p] - s2.scores[opp]
                    val = 1e4 + margin if margin > 0 else (-1e4 + margin if margin < 0 else 0.0)
                    leaf_jobs.append((idx, oi, True, val, None))
                else:
                    enc = encode_np(s2, self.ws, self.trie)
                    leaf_jobs.append((idx, oi, False, (sc1 - osc) / 25.0, enc[:5]))

        eval_items = [j[4] for j in leaf_jobs if not j[2]]
        vals = {}
        if eval_items:
            gpu_b = self._to_gpu_batch(eval_items)
            _, v_out, _, _ = self.net(*gpu_b, WATCH_K)
            vi = 0
            for idx, oi, is_done, base, _ in leaf_jobs:
                if is_done:
                    vals[(idx, oi)] = base
                else:
                    vals[(idx, oi)] = base + GAMMA * float(v_out[vi].item())
                    vi += 1
        else:
            for idx, oi, _, base, _ in leaf_jobs:
                vals[(idx, oi)] = base

        best_idx, best_score = cands[0], -1e9
        for idx in cands:
            if idx in term_val:
                sc_worst = term_val[idx]
            else:
                omv_vals = [vals[(idx, oi)] for (i2, oi, _, _, _) in leaf_jobs if i2 == idx]
                sc_worst = min(omv_vals) if omv_vals else -1e9
            if sc_worst > best_score:
                best_score, best_idx = sc_worst, idx
        return best_idx

    def _bayesian_pick(self, g, moves, cands):
        """Sample BAYES_WORLDS plausible opponent racks when 1 <= bag <= 14."""
        p, opp = g.current, 1 - g.current
        unseen = self._unseen_tiles(g)
        opp_n = len(g.racks[opp])
        cands = [int(i) for i in cands[:min(8, len(cands))]]
        worlds = []
        for _ in range(BAYES_WORLDS):
            u = list(unseen)
            random.shuffle(u)
            worlds.append((u[:opp_n], u[opp_n:]))

        tot_scores = {idx: 0.0 for idx in cands}
        leaf_jobs = []
        for idx in cands:
            for wi, (orack, bag_rem) in enumerate(worlds):
                sim = g.clone()
                sim.bag = list(bag_rem)
                sc1, _ = sim.apply(moves[idx], shape_coef=0.0)
                if sim.over:
                    margin = sim.scores[p] - sim.scores[opp]
                    leaf_jobs.append((idx, wi, True, sc1 / 25.0 + 0.5 * margin, None))
                    continue
                sim.racks[opp] = list(orack)
                omvs = gen_moves(sim.board, orack, self.ws, self.trie, can_exch=False, limit=1)
                omv = omvs[0] if omvs else None
                osc, _ = sim.apply(omv, shape_coef=0.0)
                if sim.over:
                    margin = sim.scores[p] - sim.scores[opp]
                    leaf_jobs.append((idx, wi, True, (sc1 - osc) / 25.0 + 0.5 * margin, None))
                else:
                    enc = encode_np(sim, self.ws, self.trie)
                    leaf_jobs.append((idx, wi, False, (sc1 - osc) / 25.0, enc[:5]))

        eval_items = [j[4] for j in leaf_jobs if not j[2]]
        v_list = []
        if eval_items:
            gpu_b = self._to_gpu_batch(eval_items)
            _, v_out, _, _ = self.net(*gpu_b, WATCH_K)
            v_list = v_out.tolist()

        vi = 0
        for idx, _, is_done, base, _ in leaf_jobs:
            if is_done:
                tot_scores[idx] += base
            else:
                tot_scores[idx] += base + GAMMA * v_list[vi]
                vi += 1
        return max(cands, key=lambda idx: tot_scores[idx])

    @torch.inference_mode()
    def move(self, g):
        if self.expect_board is not None and self.expect_board != g.board:
            self.replans += 1
        b_np, v_np, mf_np, mm_np, mc_np, moves = encode_np(g, self.ws, self.trie)
        if not moves:
            self.expect_board = None
            return None

        bt = torch.from_numpy(b_np).to(self.dev, dtype=torch.long).unsqueeze(0)
        planes = F.one_hot(bt, 27)[..., :26].permute(0, 3, 1, 2).float()
        bp = torch.cat([planes, self.bonus_gpu.unsqueeze(0)], 1)
        vec = torch.from_numpy(v_np).to(self.dev).unsqueeze(0)
        mf = torch.from_numpy(mf_np).to(self.dev).unsqueeze(0)
        mm = torch.from_numpy(mm_np).to(self.dev).unsqueeze(0)
        mc = torch.from_numpy(mc_np).to(self.dev).unsqueeze(0)

        logits, _, pool, me = self.net(bp, vec, mf, mm, mc, WATCH_K)
        kk = min(WATCH_TOPK, len(moves))
        tl, ta = logits.topk(kk, dim=1)
        cands = ta[0][tl[0] > -1e8]

        if cands.numel() == 0:
            idx = 0
        elif len(g.bag) == 0:
            idx = self._exact_endgame_pick(g, moves, cands)
        elif len(g.bag) <= 14:
            idx = self._bayesian_pick(g, moves, cands)
        else:
            r_hat, opp_val = self.net.imagine_next(pool[0:1], me[0, cands])
            score = r_hat - GAMMA * opp_val + 0.2 * tl[0][:cands.numel()]
            idx = int(cands[score.argmax()].item())
        self.dreams += 1

        chosen = moves[idx] if idx < len(moves) else None
        if chosen is not None and chosen[1] != -1:
            _, r0, c0, h, word = chosen[:5]
            exp = [row[:] for row in g.board]
            dr, dc = (0, 1) if h else (1, 0)
            for i, ch in enumerate(word):
                exp[r0 + i * dr][c0 + i * dc] = ch
            self.expect_board = exp
        else:
            self.expect_board = [row[:] for row in g.board]
        return chosen

# ── TRAINING ──────────────────────────────────────────────────────────
def train():
    dev = torch.device('cuda' if torch.cuda.is_available() else 'cpu')
    use_amp = (dev.type == 'cuda')
    amp_dtype = torch.bfloat16 if (use_amp and torch.cuda.is_bf16_supported()) else torch.float16
    if use_amp:
        torch.backends.cudnn.benchmark = True
        torch.backends.cuda.matmul.allow_tf32 = True
        torch.backends.cudnn.allow_tf32 = True
        torch.set_float32_matmul_precision('high')
    gpu_name = torch.cuda.get_device_name(0) if use_amp else "CPU"
    print(f"GPU: {gpu_name} | AMP: {amp_dtype if use_amp else 'off'} | N_ENVS: {N_ENVS} | CH: {CH} | MAX_WORD: {MAX_WORD} | K_MOVES: {K_MOVES}")

    ws = load_words()
    trie = build_trie(ws)
    print(f"{len(ws):,} words indexed in Trie")

    net = DemonNet(CH, HEADS, N_CHANCE).to(dev)
    print(f"Params: {sum(p.numel() for p in net.parameters()):,}")

    best_mean = -1.0
    if os.path.exists(WEIGHTS):
        try:
            best_mean = float(torch.load(WEIGHTS, map_location="cpu").get("best_mean", -1.0))
        except Exception:
            pass

    opp_pool = deque(maxlen=POOL_SIZE)
    ckpt_path = LATEST if RESUME == "auto" and os.path.exists(LATEST) else RESUME
    if ckpt_path and os.path.exists(ckpt_path):
        ck = torch.load(ckpt_path, map_location=dev)
        sd = {k.replace("_orig_mod.", ""): v for k, v in ck["state_dict"].items()}
        net.load_state_dict(sd)
        best_mean = max(best_mean, float(ck.get("best_mean", -1.0)))
        snap = copy.deepcopy(net).eval()
        for p in snap.parameters(): p.requires_grad_(False)
        opp_pool.append(snap)
        print(f"Resumed weights from {ckpt_path} (best_mean={best_mean:.1f})")

    if use_amp:
        net.compile_steps()
    opt = torch.optim.Adam(net.parameters(), lr=LR, eps=1e-5)
    use_scaler = use_amp and (amp_dtype == torch.float16)
    scaler = torch.amp.GradScaler('cuda', enabled=use_scaler)
    envs = ParallelEnvs(N_ENVS, ws, trie, dev)

    T, E = ROLLOUT, N_ENVS
    B = {
        'bp':    torch.empty(T, E, N_B, BS, BS, device=dev),
        'vec':   torch.empty(T, E, N_V, device=dev),
        'mf':    torch.empty(T, E, K_MOVES, N_MF, device=dev),
        'mm':    torch.empty(T, E, K_MOVES, dtype=torch.bool, device=dev),
        'mc':    torch.empty(T, E, K_MOVES, MAX_WORD, dtype=torch.uint8, device=dev),
        'nbp':   torch.empty(T, E, N_B, BS, BS, device=dev),
        'nvec':  torch.empty(T, E, N_V, device=dev),
        'act':   torch.empty(T, E, dtype=torch.long, device=dev),
        'lp':    torch.empty(T, E, device=dev),
        'val':   torch.empty(T, E, device=dev),
        'rew':   torch.empty(T, E, device=dev),
        'done':  torch.empty(T, E, device=dev),
        'mir':   torch.empty(T, E, device=dev),
    }

    rs, ret_acc = RunStd(), torch.zeros(E, device=dev)
    hist = deque(maxlen=500)
    steps, upd, t0 = 0, 0, time.time()
    bp, vec, mf, mm, mc = envs.get_obs()
    mirror_mask = torch.zeros(E, device=dev)
    mirror_mask[:envs.e_mirror] = 1.0
    all_mirror = torch.ones(E, device=dev)

    hdr = (f"{'upd':>5}  {'steps':>11}  {'st/s':>7}  {'games':>5}  "
           f"{'avg':>7}  {'max':>6}  {'bar':>6}  {'ent':>6}  {'ez':>6}  {'k':>2}")
    print('\n' + '═' * len(hdr)); print(hdr); print('═' * len(hdr))

    try:
        while steps < TOTAL:
            k = random.randint(KMIN, KMAX)
            opp_net = random.choice(opp_pool) if opp_pool else None
            cur_mir = mirror_mask if opp_net is not None else all_mirror
            sgn = 1.0 - 2.0 * cur_mir  # -1 for alternating mirror, +1 for league

            with torch.inference_mode():
                for t in range(T):
                    B['bp'][t] = bp; B['vec'][t] = vec
                    B['mf'][t] = mf; B['mm'][t] = mm; B['mc'][t] = mc
                    B['mir'][t] = cur_mir
                    with torch.amp.autocast('cuda', dtype=amp_dtype, enabled=use_amp):
                        lg, val, _, _ = net(bp, vec, mf, mm, mc, k)
                    dist = Categorical(logits=lg)
                    acts = dist.sample()
                    B['act'][t] = acts; B['lp'][t] = dist.log_prob(acts); B['val'][t] = val
                    rews, dones, finals, (bp, vec, mf, mm, mc) = envs.step(
                        acts.cpu(), opp_net, amp_dtype, use_amp, k
                    )
                    B['rew'][t] = rews; B['done'][t] = dones
                    B['nbp'][t] = bp; B['nvec'][t] = vec
                    hist.extend(finals)
            steps += T * E

            cur_shape = SHAPE_COEF * max(0.20, 1.0 - 0.80 * min(1.0, steps / 30_000_000))
            cur_thr = float(np.percentile(list(hist), RANK_PCT)) if len(hist) >= 100 else 1e9
            envs.set_cfg(cur_thr, cur_shape)

            rets = torch.zeros_like(B['rew'])
            for t in range(T):
                ret_acc = ret_acc * GAMMA + B['rew'][t]
                rets[t] = ret_acc
                ret_acc = ret_acc * (1.0 - B['done'][t])
            rs.update(rets)
            rstd = math.sqrt(rs.var + 1e-8)
            rn = (B['rew'] / rstd).clamp(-10.0, 10.0)

            with torch.inference_mode(), torch.amp.autocast('cuda', dtype=amp_dtype, enabled=use_amp):
                _, lv, _, _ = net(bp, vec, mf, mm, mc, k)
            adv = torch.zeros_like(rn)
            gae = torch.zeros(E, device=dev)
            for t in reversed(range(T)):
                nv = lv if t == T - 1 else B['val'][t + 1]
                nd = 1.0 - B['done'][t]
                delta = rn[t] + sgn * GAMMA * nv * nd - B['val'][t]
                gae = delta + sgn * GAMMA * LAM * nd * gae
                adv[t] = gae
            ret = adv + B['val']

            BS_ = T * E
            mb = max(1, BS_ // MINIBATCH)
            fp = {key: B[key].reshape(BS_, *B[key].shape[2:]) for key in B}
            fa, fr, frn = adv.reshape(BS_), ret.reshape(BS_), rn.reshape(BS_)
            ent_v = ez_v = 0.0

            for _ in range(EPOCHS):
                idx = torch.randperm(BS_, device=dev)
                for s in range(0, BS_, mb):
                    ii = idx[s:s + mb]
                    with torch.amp.autocast('cuda', dtype=amp_dtype, enabled=use_amp):
                        lg, vl, pool_t, me = net(fp['bp'][ii], fp['vec'][ii],
                                                 fp['mf'][ii], fp['mm'][ii], fp['mc'][ii], k)
                        with torch.no_grad():
                            pool_next, _ = net.represent(fp['nbp'][ii], fp['nvec'][ii], k)
                        me_act = me[torch.arange(ii.numel(), device=dev), fp['act'][ii]]
                        wm_mask = (1.0 - fp['done'][ii]) * fp['mir'][ii]
                        l_rew, l_ez = net.world_model_loss(pool_t, me_act, pool_next,
                                                           frn[ii], wm_mask)

                    dist = Categorical(logits=lg)
                    nlp = dist.log_prob(fp['act'][ii])
                    ent = dist.entropy().mean()
                    ratio = (nlp - fp['lp'][ii]).exp()
                    ad = fa[ii]
                    ad = (ad - ad.mean()) / (ad.std() + 1e-8)
                    pl = -torch.min(ratio * ad, ratio.clamp(1 - CLIP, 1 + CLIP) * ad).mean()
                    vl_ = F.smooth_l1_loss(vl, fr[ii])
                    ent_floor = max(0.05, 0.22 - 0.17 * min(1.0, steps / 10_000_000))
                    ent_pen = F.relu(ent_floor - ent / math.log(K_MOVES))
                    loss = (pl + 0.5 * vl_ - ENT * ent + REW_COEF * l_rew
                            + EZ_COEF * l_ez + 1.5 * ent_pen)

                    opt.zero_grad(set_to_none=True)
                    if use_scaler:
                        scaler.scale(loss).backward()
                        scaler.unscale_(opt)
                        nn.utils.clip_grad_norm_(net.parameters(), 0.5)
                        scaler.step(opt)
                        scaler.update()
                    else:
                        loss.backward()
                        nn.utils.clip_grad_norm_(net.parameters(), 0.5)
                        opt.step()
                    ent_v, ez_v = ent.item(), l_ez.item()

            upd += 1
            mean = float(np.mean(hist)) if hist else 0.0
            if upd % 5 == 0:
                rate = steps / (time.time() - t0)
                mx = float(max(hist)) if hist else 0.0
                bar = float(np.percentile(list(hist), RANK_PCT)) if len(hist) >= 100 else 0.0
                print(f"{upd:>5}  {steps:>11,}  {rate:>7.0f}  {len(hist):>5}  "
                      f"{mean:>7.1f}  {mx:>6.0f}  {bar:>6.0f}  {ent_v:>6.2f}  {ez_v:>6.3f}  {k:>2}", flush=True)
            if upd % POOL_EVERY == 0:
                snap = DemonNet(CH, HEADS, N_CHANCE).to(dev)
                sd_clean = {kk.replace("_orig_mod.", ""): vv for kk, vv in net.state_dict().items()}
                snap.load_state_dict(sd_clean)
                snap.eval()
                for p in snap.parameters(): p.requires_grad_(False)
                opp_pool.append(snap)
                save_weights(net, LATEST, rstd, best_mean)
            if len(hist) >= 200 and upd % 10 == 0 and mean > best_mean:
                best_mean = mean
                save_weights(net, WEIGHTS, rstd, best_mean)
    except KeyboardInterrupt:
        print("\nStopping...")
    finally:
        save_weights(net, LATEST, math.sqrt(rs.var + 1e-8), best_mean)
        if best_mean < 0:
            save_weights(net, WEIGHTS, math.sqrt(rs.var + 1e-8), best_mean)
        envs.close()

# ── WATCH SELF-PLAY WITH DREAM + EXACT ENDGAME + REPLAN TELEMETRY ─────
def watch(n_games=3):
    dev = torch.device('cuda' if torch.cuda.is_available() else 'cpu')
    ws = load_words()
    trie = build_trie(ws)
    net = load_weights(WEIGHTS, dev)
    heads = [Head(net, ws, trie, dev), Head(net, ws, trie, dev)]
    for gi in range(n_games):
        g = Game()
        heads[0].reset(); heads[1].reset()
        while not g.over:
            p = g.current
            mv = heads[p].move(g)
            sc, _ = g.apply(mv, shape_coef=0.0)
            if g.turn <= 10 or g.over:
                w = "PASS" if mv is None else (f"EXCH({mv[4]})" if mv[1] == -1 else mv[4])
                print(f"G{gi+1} T{g.turn:02d} P{p}: {w:<15} (+{sc:2d}) | Score {g.scores[0]}-{g.scores[1]} | replans {heads[0].replans}/{heads[1].replans}")
        print(f"=== Game {gi+1} Final: {g.scores[0]} vs {g.scores[1]} ===\n")

if __name__ == '__main__':
    if MODE == "train":
        train()
    else:
        watch()