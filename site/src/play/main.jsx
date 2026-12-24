import { createElement } from 'react';
import { createRoot } from 'react-dom/client';

// The opening, the same as the homepage: one pen draws the S, then the 0, then the mark flies into the header as the game comes up.
// The game is only put on the page once the pen has lifted, so nothing interrupts the line.
const root = document.documentElement, splash = document.getElementById('splash'), still = matchMedia('(prefers-reduced-motion: reduce)').matches;
const wait = (ms) => new Promise((r) => setTimeout(r, ms)), frame = () => Promise.race([new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))), wait(120)]); // a hidden tab draws no frames
const code = import('./App.jsx');
(async () => {
  await Promise.race([code.catch(() => {}), wait(600)]); await frame(); root.classList.add('pen');
  if (!still) await Promise.race([Promise.all(splash.getAnimations({ subtree: true }).map((a) => a.finished)).catch(() => {}), wait(1600)]);
  const { App } = await code; createRoot(document.getElementById('app')).render(createElement(App));
  let mark; for (let i = 0; i < 40 && !mark; i++) { await frame(); mark = document.querySelector('.brand svg'); }
  root.classList.add('go'); if (still || !mark) return splash.remove();
  root.classList.add('flying'); const g = mark.getBoundingClientRect(), s = splash.getBoundingClientRect();
  const fly = splash.animate([{ transform: 'none' }, { transform: `translate(${g.left + g.width / 2 - s.left - s.width / 2}px, ${g.top + g.height / 2 - s.top - s.height / 2}px) scale(${g.width / s.width})` }], { duration: 720, easing: 'cubic-bezier(.7, 0, .15, 1)', fill: 'forwards' });
  await Promise.race([fly.finished, wait(1200)]); root.classList.remove('flying'); splash.remove();
})();
