'use strict';

const BS = 15;
const TILE_VAL = {
  A: 1, B: 3, C: 3, D: 2, E: 1, F: 4, G: 2, H: 4, I: 1,
  J: 8, K: 5, L: 1, M: 3, N: 1, O: 1, P: 3, Q: 10, R: 1,
  S: 1, T: 1, U: 1, V: 4, W: 4, X: 8, Y: 4, Z: 10, '?': 0,
};
const BAG_ORDER = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ?'.split('');

const BONUS = Array.from({ length: BS }, () => Array(BS).fill(0));
for (const [r, c] of [[0,0],[0,7],[0,14],[7,0],[7,14],[14,0],[14,7],[14,14]]) BONUS[r][c] = 4;
for (const [r, c] of [[1,1],[2,2],[3,3],[4,4],[7,7],[1,13],[2,12],[3,11],[4,10],
                      [10,4],[11,3],[12,2],[13,1],[10,10],[11,11],[12,12],[13,13]]) BONUS[r][c] = 3;
for (const [r, c] of [[1,5],[1,9],[5,1],[5,5],[5,9],[5,13],
                      [9,1],[9,5],[9,9],[9,13],[13,5],[13,9]]) BONUS[r][c] = 2;
for (const [r, c] of [[0,3],[0,11],[2,6],[2,8],[3,0],[3,7],[3,14],[6,2],[6,6],[6,8],
                      [6,12],[7,3],[7,11],[8,2],[8,6],[8,8],[8,12],[11,0],[11,7],
                      [11,14],[12,6],[12,8],[14,3],[14,11]]) BONUS[r][c] = 1;

const BONUS_TAG = { 1: 'DL', 2: 'TL', 3: 'DW', 4: 'TW' };

const SPEEDS = {
  human: { thinkMin: 320, stagger: 120, fly: 320, afterLand: 180, refillDelay: 220, swapPause: 250 },
  fast:  { thinkMin: 110, stagger: 55,  fly: 185, afterLand: 90,  refillDelay: 120, swapPause: 120 },
  turbo: { thinkMin: 0,   stagger: 16,  fly: 85,  afterLand: 30,  refillDelay: 45,  swapPause: 45  },
};

const $ = (sel, root = document) => root.querySelector(sel);
const $$ = (sel, root = document) => Array.from(root.querySelectorAll(sel));
const sleep = ms => new Promise(res => setTimeout(res, ms));

const state = {
  data: null,
  playing: true,
  busy: false,
  speed: 'human',
  soundOn: true,
  peekHands: false,
  gen: 0,
  displayedScores: [0, 0],
  lastJustPlayed: new Set(),
  thinkTimer: 0,
};

let audioCtx = null;
function ensureAudio() {
  if (!state.soundOn) return null;
  if (!audioCtx) {
    const Ctx = window.AudioContext || window.webkitAudioContext;
    if (Ctx) {
      try { audioCtx = new Ctx(); } catch (_) { return null; }
    }
  }
  if (audioCtx && audioCtx.state === 'suspended') {
    audioCtx.resume().catch(() => {});
  }
  return audioCtx;
}

function playWoodTap(pitch = 1.0, vol = 0.08) {
  const ctx = ensureAudio();
  if (!ctx || ctx.state !== 'running') return;
  const now = ctx.currentTime;
  const osc = ctx.createOscillator();
  const gain = ctx.createGain();
  osc.type = 'triangle';
  osc.frequency.setValueAtTime(240 * pitch, now);
  osc.frequency.exponentialRampToValueAtTime(85 * pitch, now + 0.045);
  gain.gain.setValueAtTime(vol, now);
  gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.055);
  osc.connect(gain);
  gain.connect(ctx.destination);
  osc.start(now);
  osc.stop(now + 0.06);
}

function playWordChime(isBingo) {
  const ctx = ensureAudio();
  if (!ctx || ctx.state !== 'running') return;
  const notes = isBingo ? [523.25, 659.25, 783.99, 1046.5] : [440, 554.37];
  notes.forEach((freq, i) => {
    const t = ctx.currentTime + i * 0.055;
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(freq, t);
    g.gain.setValueAtTime(0.04, t);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 0.18);
    osc.connect(g);
    g.connect(ctx.destination);
    osc.start(t);
    osc.stop(t + 0.2);
  });
}

const cellEls = Array.from({ length: BS }, () => Array(BS).fill(null));
const bagCellEls = {};

function initBoardDom() {
  const grid = $('#boardGrid');
  grid.innerHTML = '';

  for (let r = 0; r < BS; r++) {
    for (let c = 0; c < BS; c++) {
      const cell = document.createElement('div');
      cell.className = 'cell';
      const b = BONUS[r][c];
      if (r === 7 && c === 7) {
        cell.classList.add('center');
        const tag = document.createElement('span');
        tag.className = 'cell-tag';
        tag.textContent = '★';
        cell.appendChild(tag);
      } else if (b > 0) {
        cell.classList.add('b-' + b);
        const tag = document.createElement('span');
        tag.className = 'cell-tag';
        tag.textContent = BONUS_TAG[b];
        cell.appendChild(tag);
      }
      grid.appendChild(cell);
      cellEls[r][c] = cell;
    }
  }

  const bagGrid = $('#bagGrid');
  bagGrid.innerHTML = '';
  for (const ch of BAG_ORDER) {
    const el = document.createElement('div');
    el.className = 'bag-cell';
    el.innerHTML = `<span class="bl">${ch}</span><span class="bc">0</span>`;
    bagGrid.appendChild(el);
    bagCellEls[ch] = el;
  }

  const rack = $('#activeRack');
  rack.innerHTML = '';
  for (let i = 0; i < 7; i++) {
    const slot = document.createElement('div');
    slot.className = 'tray-slot';
    slot.dataset.slot = String(i);
    rack.appendChild(slot);
  }
}

function makeTileEl(letter, isBlank, ownerId = null, justPlayed = false) {
  const t = document.createElement('div');
  t.className = 'tile';
  if (isBlank || letter === '?') t.classList.add('blank');
  if (ownerId) t.classList.add('owner-' + ownerId);
  if (justPlayed) t.classList.add('just-played');

  const chSpan = document.createElement('span');
  chSpan.className = 't-ch';
  chSpan.textContent = letter === '?' ? '' : letter;
  t.appendChild(chSpan);

  if (!isBlank && letter !== '?') {
    const ptSpan = document.createElement('span');
    ptSpan.className = 't-pts';
    ptSpan.textContent = String(TILE_VAL[letter] ?? 0);
    t.appendChild(ptSpan);
  }
  return t;
}

function renderMiniRack(el, letters) {
  el.innerHTML = '';
  for (let i = 0; i < 7; i++) {
    const div = document.createElement('div');
    const ch = letters[i];
    if (!ch) {
      div.className = 'mini-tile empty';
    } else if (!state.peekHands) {
      div.className = 'mini-tile hidden-back';
    } else {
      div.className = 'mini-tile' + (ch === '?' ? ' blank' : '');
      div.textContent = ch === '?' ? '?' : ch;
      if (ch !== '?') {
        const sub = document.createElement('sub');
        sub.textContent = String(TILE_VAL[ch] ?? 0);
        div.appendChild(sub);
      }
    }
    el.appendChild(div);
  }
}

function renderActiveRack(letters, identity, animateSwap = false, freshIdxs = null) {
  const dock = $('#rackDock');
  const rack = $('#activeRack');
  dock.dataset.identity = identity;

  if (animateSwap) {
    rack.classList.remove('swap-in');
    void rack.offsetWidth;
    rack.classList.add('swap-in');
  } else {
    rack.classList.remove('swap-in');
  }

  const slots = $$('.tray-slot', rack);
  for (let i = 0; i < 7; i++) {
    const slot = slots[i];
    slot.innerHTML = '';
    const ch = letters[i];
    if (ch) {
      const tile = makeTileEl(ch, ch === '?');
      if (freshIdxs && freshIdxs.has(i)) tile.classList.add('draw-in');
      slot.appendChild(tile);
    }
  }
}

function renderBoardFromData(d) {
  const players = d.players;
  for (let r = 0; r < BS; r++) {
    for (let c = 0; c < BS; c++) {
      const cell = cellEls[r][c];
      const existingTile = $('.tile', cell);
      const info = d.board[r][c];
      if (!info) {
        cell.classList.remove('occupied');
        if (existingTile) existingTile.remove();
        continue;
      }
      cell.classList.add('occupied');
      const ownerId = players[info.owner]?.id || 'best';
      const isRecent = state.lastJustPlayed.has(`${r},${c}`);
      if (!existingTile) {
        cell.appendChild(makeTileEl(info.letter, info.blank, ownerId, isRecent));
      } else {
        existingTile.classList.toggle('just-played', isRecent);
      }
    }
  }
}

function animateScore(slot, target) {
  const el = $(slot === 0 ? '#scoreP0' : '#scoreP1');
  const mobEl = $(slot === 0 ? '#mobScoreP0' : '#mobScoreP1');
  const start = state.displayedScores[slot];
  if (start === target) {
    el.textContent = String(target);
    mobEl.textContent = String(target);
    return;
  }
  const t0 = performance.now();
  const dur = 320;
  function tick(now) {
    const p = Math.min(1, (now - t0) / dur);
    const e = 1 - Math.pow(1 - p, 3);
    const val = Math.round(start + (target - start) * e);
    el.textContent = String(val);
    mobEl.textContent = String(val);
    if (p < 1) {
      requestAnimationFrame(tick);
    } else {
      state.displayedScores[slot] = target;
    }
  }
  requestAnimationFrame(tick);
}

function updateBalanceBar(scores, searchVal = null) {
  const diff = scores[0] - scores[1];
  const pct = Math.max(8, Math.min(92, 50 + diff * 0.25));
  const fill = $('#evalFillP0');
  const id0 = state.data.players[0].id;
  const id1 = state.data.players[1].id;
  fill.style.width = `${pct.toFixed(1)}%`;
  fill.style.background = id0 === 'latest' ? 'var(--p1)' : 'var(--p0)';
  fill.parentElement.style.background = id1 === 'latest' ? 'var(--p1)' : 'var(--p0)';
  const name0 = id0.toUpperCase();
  const name1 = id1.toUpperCase();
  if (diff === 0) $('#evalDelta').textContent = 'EVEN';
  else $('#evalDelta').textContent = diff > 0 ? `${name0} +${diff}` : `${name1} +${Math.abs(diff)}`;

  if (searchVal !== null) {
    $('#evalLatency').textContent = `${searchVal.think_ms}ms`;
    const modeMap = {
      dream: 'Dream · 32 futures',
      bayes: 'Bayes · 6 worlds',
      exact: 'Exact · 2-ply',
      pass: 'No moves',
    };
    $('#evalModeLabel').textContent = modeMap[searchVal.mode] || searchVal.mode;
  }
}

function updateBagUI(d) {
  $('#bagCount').textContent = `${d.bag_left} tiles left`;
  $('#mobBag').textContent = `${d.bag_left} left`;
  for (const ch of BAG_ORDER) {
    const cell = bagCellEls[ch];
    const n = d.bag_counts[ch] ?? 0;
    $('.bc', cell).textContent = String(n);
    cell.classList.toggle('zero', n === 0);
  }
}

function updatePlayersUI(d) {
  for (let i = 0; i < 2; i++) {
    const p = d.players[i];
    const card = $(`#cardP${i}`);
    const mob = $(`#mobP${i}`);
    card.dataset.identity = p.id;
    mob.dataset.identity = p.id;
    $(`#nameP${i}`).textContent = p.label;
    $(`#subP${i}`).textContent = p.subtitle;
    $(`#mobNameP${i}`).textContent = p.id.toUpperCase();

    const isAct = !d.over && d.current === i;
    card.classList.toggle('active', isAct);

    let stText = 'WAITING';
    if (d.over) {
      if (d.winner === 'draw') stText = 'DRAW';
      else stText = d.winner === i ? 'WINNER' : 'FINAL';
    } else if (isAct) {
      stText = 'READY';
    }
    $(`#statusP${i}`).textContent = stText;
    renderMiniRack($(`#miniRackP${i}`), d.racks[i]);
  }
  $('#roundTag').textContent = `Turn ${d.turn}`;
  $('#mobRound').textContent = `T${d.turn}`;
}

function renderFeed(history) {
  const list = $('#feedList');
  list.innerHTML = '';
  for (let i = history.length - 1; i >= 0; i--) {
    const item = history[i];
    const row = document.createElement('div');
    row.className = 'feed-row';
    const ptsText = item.move_type === 'play' ? `+${item.score}` : (item.move_type === 'exchange' ? 'EXCH' : 'PASS');
    const wordText = item.move_type === 'exchange' ? `EXCH(${item.word})` : item.word;
    const extra = item.cross_words && item.cross_words.length ? ` · +${item.cross_words.join(',')}` : '';
    const bingoTag = item.is_bingo ? ' ★' : '';
    row.innerHTML = `
      <div class="feed-left">
        <span class="feed-dot ${item.model_id}"></span>
        <span class="feed-turn">#${item.turn}</span>
        <span class="feed-word">${wordText}${bingoTag}${extra}</span>
      </div>
      <span class="feed-pts">${ptsText}</span>
    `;
    list.appendChild(row);
  }
}

function renderCandidates(search) {
  const box = $('#candsList');
  const tag = $('#brainModeTag');
  const labels = {
    dream: 'DREAM · 32',
    bayes: 'BAYES · 6',
    exact: 'EXACT 2-PLY',
    pass: 'NO PLAYS',
  };
  tag.textContent = labels[search.mode] || 'SEARCH';
  box.innerHTML = '';
  if (!search.candidates || !search.candidates.length) {
    box.innerHTML = '<div class="cand-empty">No legal words available.</div>';
    return;
  }
  for (const c of search.candidates) {
    const row = document.createElement('div');
    row.className = 'cand-row' + (c.chosen ? ' chosen' : '');
    const pct = typeof c.conf === 'number' ? `${Math.round(c.conf)}%` : '';
    row.innerHTML = `
      <span class="cand-word">${c.word}</span>
      <span class="cand-meta">${c.exchange ? 'swap' : '+' + c.score}${pct ? ' · ' + pct : ''}</span>
    `;
    box.appendChild(row);
  }
}

function showScorePop(placedTiles, score, isBingo, modelId) {
  if (!placedTiles.length || score <= 0) return;
  const shell = $('.board-shell').getBoundingClientRect();
  let sx = 0, minY = Infinity;
  for (const pt of placedTiles) {
    const rect = cellEls[pt.r][pt.c].getBoundingClientRect();
    sx += rect.left + rect.width / 2;
    if (rect.top < minY) minY = rect.top;
  }
  sx /= placedTiles.length;

  const pop = document.createElement('div');
  pop.className = `score-pop ${modelId}${isBingo ? ' bingo' : ''}`;
  pop.textContent = isBingo ? `BINGO +${score}!` : `+${score}`;
  pop.style.left = `${sx - shell.left}px`;
  pop.style.top = `${Math.max(16, minY - shell.top)}px`;
  $('#fxLayer').appendChild(pop);
  setTimeout(() => pop.remove(), 1400);
}

function startThinkingVisuals(playerSlot, playerMeta, bagLeft) {
  stopThinkingVisuals();
  const dock = $('#rackDock');
  dock.classList.add('thinking');
  const modeHint = bagLeft === 0
    ? 'Solving exact endgame…'
    : (bagLeft <= 14 ? 'Sampling Bayesian racks…' : 'Dreaming futures…');
  $('#rackTurnText').textContent = `${playerMeta.id.toUpperCase()} · THINKING`;
  $('#rackPreview').textContent = modeHint;
  $(`#statusP${playerSlot}`).textContent = 'THINKING';
  $(`#statusP${1 - playerSlot}`).textContent = 'WAITING';

  state.thinkTimer = setInterval(() => {
    const tiles = $$('.tray-slot .tile', $('#activeRack'));
    tiles.forEach(t => t.classList.remove('consider'));
    if (tiles.length) {
      const pick = tiles[Math.floor(Math.random() * tiles.length)];
      pick.classList.add('consider');
    }
  }, 260);
}

function stopThinkingVisuals() {
  if (state.thinkTimer) {
    clearInterval(state.thinkTimer);
    state.thinkTimer = 0;
  }
  $('#rackDock').classList.remove('thinking');
  $$('.tray-slot .tile.consider', $('#activeRack')).forEach(t => t.classList.remove('consider'));
}

async function flyTileFromRackToBoard(tileInfo, ownerId, flyMs, myGen) {
  const slots = $$('.tray-slot', $('#activeRack'));
  const srcSlot = slots[tileInfo.rack_idx];
  const srcTile = srcSlot ? $('.tile', srcSlot) : null;
  const dstCell = cellEls[tileInfo.r][tileInfo.c];

  if (!srcTile || !dstCell) {
    if (dstCell && !$('.tile', dstCell)) {
      dstCell.classList.add('occupied');
      dstCell.appendChild(makeTileEl(tileInfo.letter, tileInfo.is_blank, ownerId, true));
    }
    return;
  }

  const sRect = srcTile.getBoundingClientRect();
  const dRect = dstCell.getBoundingClientRect();
  srcTile.style.visibility = 'hidden';

  const flyer = makeTileEl(tileInfo.letter, tileInfo.is_blank, ownerId, false);
  flyer.classList.add('flying');
  flyer.style.left = `${sRect.left}px`;
  flyer.style.top = `${sRect.top}px`;
  flyer.style.width = `${sRect.width}px`;
  flyer.style.height = `${sRect.height}px`;
  flyer.style.fontSize = getComputedStyle(srcTile).fontSize;
  $('#flyLayer').appendChild(flyer);

  const dx = (dRect.left + dRect.width / 2) - (sRect.left + sRect.width / 2);
  const dy = (dRect.top + dRect.height / 2) - (sRect.top + sRect.height / 2);
  const scaleEnd = dRect.width / Math.max(1, sRect.width);
  const tilt = ((tileInfo.r + tileInfo.c) % 2 === 0 ? 1 : -1) * 2.5;

  const anim = flyer.animate([
    { transform: 'translate(0px, 0px) scale(1) rotate(0deg)' },
    { transform: `translate(${dx * 0.48}px, ${dy * 0.48 - 16}px) scale(${Math.max(1.14, scaleEnd * 1.15)}) rotate(${tilt}deg)`, offset: 0.46 },
    { transform: `translate(${dx}px, ${dy}px) scale(${scaleEnd}) rotate(0deg)` },
  ], {
    duration: flyMs,
    easing: 'cubic-bezier(0.22, 1, 0.36, 1)',
    fill: 'forwards',
  });

  await Promise.race([anim.finished.catch(() => {}), sleep(flyMs + 60)]);
  flyer.remove();
  if (myGen !== state.gen) return;

  dstCell.classList.add('occupied');
  const landed = makeTileEl(tileInfo.letter, tileInfo.is_blank, ownerId, true);
  landed.classList.add('land');
  dstCell.appendChild(landed);
  playWoodTap(0.95 + Math.random() * 0.14, 0.085);
}

async function animateExchange(ev, cfg, myGen) {
  const slots = $$('.tray-slot', $('#activeRack'));
  const swappedIdxs = new Set(ev.placed_tiles.map(t => t.rack_idx));
  swappedIdxs.forEach(idx => {
    const t = slots[idx] && $('.tile', slots[idx]);
    if (t) {
      t.animate([
        { transform: 'translateY(0) scale(1)', opacity: 1 },
        { transform: 'translateY(16px) scale(0.75)', opacity: 0 },
      ], { duration: cfg.fly, easing: 'ease-in', fill: 'forwards' });
    }
  });
  const bagPill = $('#btnBagToggle');
  bagPill.classList.remove('shake');
  void bagPill.offsetWidth;
  bagPill.classList.add('shake');
  playWoodTap(0.7, 0.05);

  await sleep(cfg.fly + 60);
  if (myGen !== state.gen) return;
  renderActiveRack(ev.rack_after, ev.model_id, false, swappedIdxs);
}

async function playTurnSequence(payload, myGen) {
  const ev = payload.turn_event;
  const nextState = payload.state;
  const cfg = SPEEDS[state.speed];

  stopThinkingVisuals();
  if (!ev || myGen !== state.gen) return;

  renderCandidates(ev.search);
  updateBalanceBar(ev.scores_after, ev.search);

  const pIdx = ev.player;
  $(`#statusP${pIdx}`).textContent = ev.move_type === 'play' ? 'PLACING' : (ev.move_type === 'exchange' ? 'SWAPPING' : 'PASSED');
  $(`#statusP${1 - pIdx}`).textContent = 'WAITING';
  $('#rackTurnText').textContent = `${ev.model_id.toUpperCase()} · ${ev.move_type === 'play' ? 'PLAYING ' + ev.word : ev.move_type.toUpperCase()}`;
  $('#rackPreview').textContent = ev.move_type === 'play'
    ? `+${ev.score} pts${ev.is_bingo ? ' · BINGO!' : ''}`
    : (ev.move_type === 'exchange' ? `Exchanging ${ev.word}` : 'Pass turn');

  $$('.tile.just-played', $('#boardGrid')).forEach(t => t.classList.remove('just-played'));
  state.lastJustPlayed = new Set();

  if (ev.move_type === 'play' && ev.placed_tiles.length) {
    const flights = [];
    for (let i = 0; i < ev.placed_tiles.length; i++) {
      const pt = ev.placed_tiles[i];
      state.lastJustPlayed.add(`${pt.r},${pt.c}`);
      flights.push(flyTileFromRackToBoard(pt, ev.model_id, cfg.fly, myGen));
      if (i < ev.placed_tiles.length - 1) {
        const jitter = Math.max(10, cfg.stagger + Math.round((Math.random() - 0.5) * 24));
        await sleep(jitter);
        if (myGen !== state.gen) return;
      }
    }
    await Promise.all(flights);
    if (myGen !== state.gen) return;

    showScorePop(ev.placed_tiles, ev.score, ev.is_bingo, ev.model_id);
    if (ev.is_bingo || ev.score >= 45) playWordChime(ev.is_bingo);
  } else if (ev.move_type === 'exchange') {
    await animateExchange(ev, cfg, myGen);
    if (myGen !== state.gen) return;
  }

  animateScore(0, ev.scores_after[0]);
  animateScore(1, ev.scores_after[1]);
  $(`#lastP${pIdx}`).textContent = ev.move_type === 'play'
    ? `${ev.word} +${ev.score}`
    : (ev.move_type === 'exchange' ? `EXCH(${ev.word})` : 'PASS');

  await sleep(cfg.afterLand);
  if (myGen !== state.gen) return;

  if (ev.move_type === 'play') {
    const usedSlots = new Set(ev.placed_tiles.map(t => t.rack_idx));
    renderActiveRack(ev.rack_after, ev.model_id, false, usedSlots);
    updateBagUI(nextState);
    if (ev.drawn && ev.drawn.length) {
      playWoodTap(1.25, 0.04);
      await sleep(cfg.refillDelay);
      if (myGen !== state.gen) return;
    }
  }

  state.data = nextState;
  renderBoardFromData(nextState);
  updateBagUI(nextState);
  updatePlayersUI(nextState);
  renderFeed(nextState.history);
  updateBalanceBar(nextState.scores);

  if (nextState.over) {
    showEndOverlay(nextState);
    setPlaying(false);
    return;
  }

  const nextSlot = nextState.current;
  const nextId = nextState.players[nextSlot].id;
  renderActiveRack(nextState.racks[nextSlot], nextId, true);
  $('#rackTurnText').textContent = `${nextId.toUpperCase()} · READY`;
  $('#rackPreview').textContent = `${nextState.bag_left} tiles in bag`;
  await sleep(cfg.swapPause);
}

function showEndOverlay(d) {
  const overlay = $('#endOverlay');
  const p0 = d.players[0], p1 = d.players[1];
  const reasonMap = {
    out: d.end_bonus > 0 ? `RACK EMPTIED · +${d.end_bonus}×2 ENDGAME SWEEP` : 'RACK EMPTIED',
    passes: 'SIX CONSECUTIVE SCORELESS TURNS',
    turns: 'TURN LIMIT REACHED',
  };
  $('#endReason').textContent = reasonMap[d.end_reason] || 'MATCH COMPLETE';
  if (d.winner === 'draw') {
    $('#endWinner').textContent = 'DRAW MATCH';
  } else {
    const winP = d.players[d.winner];
    const margin = Math.abs(d.scores[0] - d.scores[1]);
    $('#endWinner').textContent = `${winP.id.toUpperCase()} WINS BY ${margin}`;
  }
  $('#endScores').textContent = `${p0.id.toUpperCase()} ${d.scores[0]} — ${d.scores[1]} ${p1.id.toUpperCase()}`;
  overlay.hidden = false;
}

function clearTransientFX() {
  stopThinkingVisuals();
  $('#flyLayer').innerHTML = '';
  $('#fxLayer').innerHTML = '';
}

function hydrateFullState(d) {
  state.data = d;
  state.lastJustPlayed = new Set();
  state.displayedScores = [d.scores[0], d.scores[1]];
  $('#scoreP0').textContent = String(d.scores[0]);
  $('#scoreP1').textContent = String(d.scores[1]);
  $('#mobScoreP0').textContent = String(d.scores[0]);
  $('#mobScoreP1').textContent = String(d.scores[1]);
  $('#lastP0').textContent = '—';
  $('#lastP1').textContent = '—';
  $('#endOverlay').hidden = true;
  $('#candsList').innerHTML = '<div class="cand-empty">Waiting for opening play…</div>';
  $('#brainModeTag').textContent = 'DREAM · 32';
  $('#evalModeLabel').textContent = 'Dream Lookahead';
  $('#evalLatency').textContent = '—';

  renderBoardFromData(d);
  updateBagUI(d);
  updatePlayersUI(d);
  renderFeed(d.history);
  updateBalanceBar(d.scores);

  const cur = d.current;
  const curId = d.players[cur].id;
  renderActiveRack(d.racks[cur], curId, true);
  $('#rackTurnText').textContent = `${curId.toUpperCase()} · READY`;
  $('#rackPreview').textContent = `${d.bag_left} tiles in bag`;
}

async function runOneTurn() {
  if (state.busy || !state.data || state.data.over) return;
  const myGen = state.gen;
  state.busy = true;
  const d = state.data;
  const curSlot = d.current;
  const curMeta = d.players[curSlot];
  const cfg = SPEEDS[state.speed];

  try {
    startThinkingVisuals(curSlot, curMeta, d.bag_left);
    const t0 = performance.now();
    const res = await fetch('/api/turn', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ match_id: d.match_id }),
    });
    const payload = await res.json();
    if (myGen !== state.gen || payload.stale) return;

    const elapsed = performance.now() - t0;
    if (elapsed < cfg.thinkMin) {
      await sleep(cfg.thinkMin - elapsed);
      if (myGen !== state.gen) return;
    }
    await playTurnSequence(payload, myGen);
  } catch (err) {
    console.error(err);
    stopThinkingVisuals();
    setPlaying(false);
  } finally {
    state.busy = false;
  }

  if (state.playing && myGen === state.gen && state.data && !state.data.over) {
    runOneTurn();
  }
}

function setPlaying(on) {
  state.playing = on;
  $('#btnPlayPause').textContent = on ? 'Pause' : 'Resume';
  $('#btnStep').disabled = on || (state.data && state.data.over);
  if (on && !state.busy && state.data && !state.data.over) {
    runOneTurn();
  }
}

async function resetMatch(swapSides = false) {
  state.gen += 1;
  clearTransientFX();
  state.busy = false;
  const res = await fetch('/api/new-match', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ swap_sides: swapSides }),
  });
  const d = await res.json();
  hydrateFullState(d);
  setPlaying(true);
}

function bindUI() {
  $('#btnPlayPause').addEventListener('click', () => {
    ensureAudio();
    setPlaying(!state.playing);
  });
  $('#btnStep').addEventListener('click', () => {
    ensureAudio();
    if (!state.playing && !state.busy) runOneTurn();
  });
  $('#btnNewMatch').addEventListener('click', () => {
    ensureAudio();
    resetMatch(false);
  });
  $('#btnSwapSides').addEventListener('click', () => {
    ensureAudio();
    resetMatch(true);
  });
  $('#btnRematchSwap').addEventListener('click', () => {
    ensureAudio();
    resetMatch(true);
  });
  $('#btnInspectBoard').addEventListener('click', () => {
    $('#endOverlay').hidden = true;
  });
  $('#btnSound').addEventListener('click', () => {
    state.soundOn = !state.soundOn;
    $('#btnSound').textContent = state.soundOn ? 'Sound' : 'Muted';
    $('#btnSound').setAttribute('aria-pressed', String(state.soundOn));
    if (state.soundOn) playWoodTap(1.05, 0.06);
  });
  $('#btnBagToggle').addEventListener('click', () => {
    const drw = $('#bagDrawer');
    const open = !drw.hidden;
    drw.hidden = open;
    $('#btnBagToggle').setAttribute('aria-expanded', String(!open));
  });
  $('#btnPeekHands').addEventListener('click', () => {
    state.peekHands = !state.peekHands;
    $('#btnPeekHands').setAttribute('aria-pressed', String(state.peekHands));
    if (state.data) updatePlayersUI(state.data);
  });
  $$('.ctrl-speed .spd').forEach(btn => {
    btn.addEventListener('click', () => {
      state.speed = btn.dataset.speed;
      $$('.ctrl-speed .spd').forEach(b => b.classList.toggle('on', b === btn));
    });
  });
}

async function boot() {
  initBoardDom();
  bindUI();
  const res = await fetch('/api/state');
  const d = await res.json();
  hydrateFullState(d);
  setPlaying(true);
}

boot();
