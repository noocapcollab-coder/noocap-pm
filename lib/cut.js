// NOOCAP's cut per creator, with an optional start date (Creator Cut, column "Cut From"). Brad joined at 25% from his
// January 2027 board month, starting with Bluehost (Harsh, Dec 31), so his older deals must stay at no cut.
// Everything that works out a cut goes through here; a creator with no start date is charged on every deal, as before.
const MONTHS = ['january', 'february', 'march', 'april', 'may', 'june', 'july', 'august', 'september', 'october', 'november', 'december'];
const day = (d) => (d ? String(d).slice(0, 10) : '');

// "JANUARY 2027" -> "2027-01". A label with no year or two months ("JULY - AUGUST") says nothing certain -> ''
export function monthOfLabel(label) {
  const m = String(label || '').trim().toLowerCase().match(/^([a-z]+)[\s,'-]+(20\d{2})$/);
  const i = m ? MONTHS.findIndex((x) => x === m[1] || x.slice(0, 3) === m[1]) : -1;
  return i < 0 ? '' : `${m[2]}-${String(i + 1).padStart(2, '0')}`;
}

// Does the cut apply to this deal? The board month decides, then the first real date given. No date at all means it
// can't be told apart from an old deal, so it counts only once it has a month or a date (Harsh, Dec 31: "just Brad's new
// brand deals, which is Bluehost").
export function cutApplies(from, { label = '', dates = [] } = {}) {
  const start = day(from);
  if (!start) return true;
  const month = monthOfLabel(label);
  if (month) return month >= start.slice(0, 7);
  const d = dates.map(day).find(Boolean);
  return !!d && d >= start;
}

// A flattened Creator Cut row -> { pct, from }
export const cutRule = (f = {}) => ({ pct: Number(f['Cut Percent'] || 0), from: day(f['Cut From']) });
export const cutPctFor = (rule, when) => (rule && rule.pct > 0 && cutApplies(rule.from, when) ? rule.pct : 0);
