// How much larger than the laptop design this screen draws everything. 1 on laptops and phones; css reads the same number as --px (see unit.css).
const wide = matchMedia('(min-width: 1500px) and (min-aspect-ratio: 1/1)');
export const unit = () => (wide.matches ? Math.min(2.2, Math.max(1, Math.min(innerWidth / 1500, innerHeight / 700))) : 1);
/** Crystals planned at laptop size, enlarged to this screen. */
export const enlarge = (list, u = unit()) => { if (u !== 1) for (const s of list) { s.x *= u; s.y *= u; s.len *= u; s.w *= u; } return list; };
