// Makes everyday.txt and international.txt out of two downloads from https://app.aspell.net/create (US, GB -ise and GB -ize spellings, variant level 2, accents stripped):
//   node lists/clean.mjs <size 50 download> <size 80 download>
// The downloads also hold abbreviations (KG, BLVD) and halves of words (HAEMO), which are no fun to lose to. A word the North American list knows is always fine; any other short one has to earn its place.
import { readFileSync, writeFileSync } from 'node:fs';
const at = (f) => new URL(f, import.meta.url), north = new Set(readFileSync(at('../twl15.txt'), 'utf8').split(/\r?\n/).filter(Boolean)), set = (s) => new Set(s.trim().split(/\s+/));
const SHORT = set(`CH DI EA EE EW FY GU JA KY NY OK OO OU ST TE ZO
  ABB ACH AHH ALU ARR BOR CHA CIT DOB DOH DOP DOX DUX DZO EMO ERK ERM EWW EXO FAE FAH FRA GAZ GEO GIS GON HOO JAK JOL KAI KED KET LAH LOL LUR LYS MAL MAM MEH MOI MUX MYO NAV OCH OIK OMA OOF OWT PHO PRE PYO REN RIT ROO SAN SIG SOH SUR SUS TIG TIX TOX TUM TYG UNI YER ZEA ZHO ZOS`);
const ALONE = set('BLING BANTS CHOUX DUNNO GONNA GOTTA WANNA KINDA LEMME GIMME INNIT INTEL WIFI LAKSA PANIR REGGO SYRAH TEMPE UHURU VEREY YIPEE ZAKAT NAFF NOWT SUMMAT TWERK EMOJI MULTI INTRA GENRE FUFU HALAL KAPOW'); // real words that never change their ending
const NOT = set(`ACCT ACCTS ADVT ADVTS AMT AMTS APPROX APPT APPTS ASSOC ASSOCS ASST ASSTS ASSN ASSNS ATTY AUTH AVDP CONT CONTD CORP CORPS DEPT DEPTS DIST DISTS EQUIV ESTD GOVT GOVTS INCL INST INSTS NATL OBJ PRES PRON PROB QUOT RECD SECY SUBJ TREAS UNIV VOL VOLS XREF ILLUS MANUF MILIT WHSLE HDQRS TBSP TBSPS HWY HWYS INTL MISC PRELIM DEF ADJ ADJS ADV CAL CEN CHEM COMM COMMS CONJ EST ETC FEC GEN GOV GOVS IBID INC IND INT ORG ORGS PCT POSS RESP SEQ SPEC SUPP TEL VIZ ABBR ABBRS ABBREV ABBREVS ACRON EDUC GRAV BIBL CAUS CANC POLIT DERIB GEOD MARG TERR COSMO PHILO SURV ARCHT DISTR MILIT AERON THEOL ECOL LITHOL CHRON ANTLIA TAEGU VOROUS ICIAN ACCRA SMURF SMURFS PIET CONG`);
const RUDE = /^(NIGG(A|AZ|ER|RA|UH)|PIKEY|PIKIE|GIPPO|GYPPO|KAFF?IR|KIKE|SPICK?|CHINK|COON|DARK(Y|IE|EY)|FAGG?(OT|Y|OTRY)?|PAKI|WOG|DAGO|WETBACK|RAGHEAD|TOWELHEAD|GOLLIWOG|SHEENY|GOOK|HONK(Y|IE|EY)|POOFTER|TRANNY|TRANNIE|RETARD|JIGABOO|PICKANINNY|SQUAW|MONG|JEW|CUNT|MILF)(S|ES|IES|ED|ING|Y)?$/, FINE = /^SPIC(Y|ES|ED|ING)$/;
function clean(file) {
  const t = readFileSync(file, 'utf8').split(/\r?\n/), all = new Set(t.slice(t.indexOf('---') + 1).filter((w) => /^[a-z]{2,15}$/.test(w)).map((w) => w.toUpperCase())); all.add('OK');
  const has = (w) => all.has(w), related = (w) => ['S', 'ES', 'ED', 'ING', 'ER', 'LY', 'NESS'].some((e) => has(w + e)) || [[/S$/, ''], [/ES$/, ''], [/IES$/, 'Y'], [/E?D$/, 'E'], [/ED$/, ''], [/ING$/, ''], [/ING$/, 'E'], [/E?R$/, 'E'], [/ER$/, ''], [/IER$/, 'Y'], [/IEST$/, 'Y'], [/LY$/, '']].some(([e, y]) => e.test(w) && w.length > 3 && has(w.replace(e, y)) && w.replace(e, y).length > 2) || (w.endsWith('Y') && has(w.slice(0, -1) + 'IER')) || (w.endsWith('E') && has(w.slice(0, -1) + 'ING'));
  const ok = (w) => (!RUDE.test(w) || FINE.test(w)) && (north.has(w) || (w.length < 4 ? SHORT.has(w) : /[AEIOUY]/.test(w) && !NOT.has(w) && (w.length > 6 || (w.length === 6 && !/[OC]$/.test(w)) || (w.length === 5 && /Y$/.test(w)) || ALONE.has(w) || related(w))));
  return [...all].filter(ok).sort();
}
const [, , a, b] = process.argv, everyday = clean(a), wide = [...new Set([...clean(b), ...everyday])].sort(); // everything in the everyday list also counts in the bigger one
writeFileSync(at('everyday.txt'), everyday.join('\n') + '\n'); writeFileSync(at('international.txt'), wide.join('\n') + '\n');
