// One tooltip for the whole site: a small label that names whatever has data-tip.
// Mouse: after a short rest. Keyboard: on focus. Finger: nothing to hover, so data-now says what a tap has just done.
import './tips.css';
const tall = matchMedia('(max-aspect-ratio: 1/1)'), el = document.createElement('div'); el.className = 'hinted'; el.setAttribute('aria-hidden', 'true'); document.body.append(el); // buttons carry their own spoken names
let on = null, timer = 0, lastOff = 0, quiet = null;
const watch = new MutationObserver(() => { if (on && !on.isConnected) hide(); else if (on) put(on, on.dataset.tip); });
function put(b, text) {
  if (!text) return hide(); if (el.textContent !== text) el.textContent = text;
  const r = b.getBoundingClientRect(), side = tall.matches && b.dataset.side !== 'left' ? '' : b.dataset.side, left = side === 'left' || side === 'wide', beside = left || side === 'right', w = el.offsetWidth, h = el.offsetHeight, below = r.top + r.height / 2 < innerHeight / 2, y = beside ? r.top + r.height / 2 - h / 2 : below ? r.bottom + 9 : r.top - h - 9;
  el.style.left = Math.round(Math.max(10, Math.min(document.documentElement.clientWidth - w - 10, left ? r.left - w - 12 : side === 'right' ? r.right + 14 : r.left + r.width / 2 - w / 2))) + 'px'; el.style.top = Math.round(Math.max(8, Math.min(innerHeight - h - 8, y))) + 'px'; el.style.setProperty('--from', below ? '-4px' : '4px');
}
function show(b, text) { clearTimeout(timer); on = b; put(b, text); if (on) { el.classList.add('on'); document.body.classList.toggle('tipping', !!b.closest('[data-hush], .bag')); } }
function hide() { clearTimeout(timer); watch.disconnect(); if (el.classList.contains('on')) lastOff = performance.now(); el.classList.remove('on'); document.body.classList.remove('tipping'); on = null; }
const find = (e) => { const b = e.target.closest?.('[data-tip]'); return b && tall.matches && b.closest('[data-hush]') ? null : b; }; // stacked layouts have no free room beside the game buttons, and those carry their names
addEventListener('pointerover', (e) => {
  if (e.pointerType === 'touch') return; const b = find(e); if (b === on) return; if (b !== quiet) quiet = null; hide(); if (!b || b === quiet || e.buttons) return;
  on = b; timer = setTimeout(() => { if (!b.isConnected) return; show(b, b.dataset.tip); watch.observe(b, { attributes: true, attributeFilter: ['data-tip'] }); }, performance.now() - lastOff < 250 ? 40 : 380); // moving along a row of buttons, the next one answers at once
});
addEventListener('pointerdown', (e) => { quiet = find(e) || null; hide(); }, true); // pressed: out of the way until the pointer comes back
document.addEventListener('pointerleave', hide); addEventListener('scroll', hide, { passive: true, capture: true }); addEventListener('blur', hide);
addEventListener('focusin', (e) => { const b = find(e); if (b?.matches(':focus-visible')) { show(b, b.dataset.tip); watch.observe(b, { attributes: true, attributeFilter: ['data-tip'] }); } }); addEventListener('focusout', hide);
addEventListener('keydown', (e) => e.key === 'Escape' && hide());
addEventListener('click', (e) => { const b = e.target.closest?.('[data-now]'); if (!b || e.pointerType !== 'touch') return; const was = b.dataset.now; let n = 0; const wait = () => { if (b.dataset.now === was && n++ < 20) return setTimeout(wait, 50); show(b, b.dataset.now); timer = setTimeout(hide, 1500); }; setTimeout(wait, 60); });
