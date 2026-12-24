// S with a subscript zero, sitting where a tile keeps its points.
export const S_PATH = 'M61.5 29.5C57.5 21.5 48.5 18 40 18.5 29.5 19.2 22.5 25 22.5 33 22.5 51.5 60.5 43.5 60.5 61 60.5 70 52 75.5 41.5 75.5 32 75.5 24.5 71.5 21 63.5';
export const mark = ({ tile = true, one = false } = {}) => `
  ${tile ? '<rect class="lt" x="2" y="2" width="96" height="96" rx="25"/><path class="lg" d="M70 2h3a25 25 0 0 1 25 25v3z"/>' : ''}
  <path class="ls" pathLength="1" d="${S_PATH}"/>
  <ellipse class="l0" cx="79" cy="77" rx="7.2" ry="9.2"/>
  ${one ? '<path class="l1" d="M75.5 70.5l5-3.2v19.4"/>' : ''}`;
