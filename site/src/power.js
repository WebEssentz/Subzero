// What this device has shown it can draw. Nothing here is a guess from its name, memory or number of cores (iPhones do not even tell): it is timed once, by really drawing, and remembered.
const KEY = 'subzero-draws', DAY = 864e5;
/** 0 (sharpest) to 4 (lightest), 'still' when even the lightest is too slow, or null if it has not been timed lately. */
export const drawn = () => { try { const now = sessionStorage.getItem(KEY); if (now !== null) return +now; const { v, at } = JSON.parse(localStorage.getItem(KEY)); return Date.now() - at < (v === 'still' ? 2 : 21) * DAY ? v : null; } catch { return null; } }; // a bad day (hot phone, low battery) is soon forgiven
export const remember = (v) => { try { localStorage.setItem(KEY, JSON.stringify({ v, at: Date.now() })); } catch { /* storage refused */ } };
/** A change made along the way, when the page finds itself running slow or fast. It lasts for this visit only: one busy moment should not make every later visit blurrier. */
export const forNow = (v) => { try { sessionStorage.setItem(KEY, v); } catch { /* storage refused */ } };
/** The person has asked their browser to go easy on data. */
export const sparing = () => !!navigator.connection?.saveData;
