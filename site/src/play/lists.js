// The word lists you can pick from (made in lists.js, at the root of the site), and the one you picked last.
export const LISTS = __LISTS__;
const KEY = 'subzero-list', find = (id) => LISTS.find((l) => l.id === id);
/** A list by its name. One this version doesn't have becomes everything, so no word already on a board is ever lost. */
export const listOf = (id) => find(id) || LISTS.at(-1);
export const lastList = () => { try { return find(localStorage.getItem(KEY)) || find('north'); } catch { return find('north'); } };
export const keepList = (id) => { try { localStorage.setItem(KEY, id); } catch { /* storage refused */ } };
