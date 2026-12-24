// Day and night, shared by both pages. The choice is remembered; until there is one, the visitor's own device decides.
const root = document.documentElement, KEY = 'sky', heard = new Set(), device = matchMedia('(prefers-color-scheme: dark)'), calm = matchMedia('(prefers-reduced-motion: reduce)');
const saved = () => { try { return localStorage.getItem(KEY); } catch { return null; } };
export const isNight = () => root.dataset.sky === 'night';
export const onSky = (f) => { heard.add(f); f(isNight()); return () => heard.delete(f); };
function apply(v) { if (v === isNight()) return; root.dataset.sky = v ? 'night' : 'day'; paintBar(); heard.forEach((f) => f(v)); }
const paintBar = () => { const m = document.querySelector('meta[name="theme-color"]'); m.dataset.day ||= m.content; m.content = isNight() ? '#050f45' : m.dataset.day; };
let busy = false;
export const turning = () => busy;
// one soft fade of the whole page on a computer. A phone has to photograph the whole page first, which is the lag you feel, so there it changes at once
export function setNight(v) {
  if (v === isNight() || busy) return; try { localStorage.setItem(KEY, v ? 'night' : 'day'); } catch {}
  if (!document.startViewTransition || calm.matches || document.hidden || matchMedia('(pointer: coarse)').matches) return apply(v);
  busy = true; const t = document.startViewTransition(() => apply(v)); t.ready.catch(() => {}); t.finished.finally(() => { busy = false; });
}
device.addEventListener('change', (e) => saved() || apply(e.matches));
addEventListener('storage', (e) => e.key === KEY && apply(e.newValue === 'night')); // another tab changed it
paintBar();
