export function money(pence: number | null | undefined, opts: { sign?: boolean } = {}) {
  if (pence == null) return '–';
  const neg = pence < 0;
  const abs = Math.abs(pence);
  const s = abs < 100 && abs > 0 && !opts.sign ? `${abs}p` : `£${(abs / 100).toFixed(2)}`;
  return `${neg ? '−' : opts.sign ? '+' : ''}${s}`;
}

export function moneyShort(pence: number) {
  const abs = Math.abs(pence);
  return `${pence < 0 ? '−' : ''}£${abs % 100 === 0 ? abs / 100 : (abs / 100).toFixed(2)}`;
}

const DAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const DAYS_LONG = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

const parse = (iso: string) => new Date(`${iso}T12:00:00Z`);

export function dayName(iso: string, long = false) {
  return (long ? DAYS_LONG : DAYS)[parse(iso).getUTCDay()];
}
export function shortDate(iso: string) {
  const d = parse(iso);
  return `${d.getUTCDate()} ${MONTHS[d.getUTCMonth()]}`;
}
export function dayDate(iso: string) {
  return `${dayName(iso)} ${parse(iso).getUTCDate()}`;
}

export function todayIso() {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/London', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date());
}

export function addDaysIso(iso: string, n: number) {
  const d = parse(iso);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}

export function expiryText(daysLeft: number | null) {
  if (daysLeft == null) return 'No date';
  if (daysLeft < -1) return `${-daysLeft} days past`;
  if (daysLeft === -1) return 'Past date yesterday';
  if (daysLeft === 0) return 'Use today';
  if (daysLeft === 1) return 'Use by tomorrow';
  if (daysLeft <= 6) return `Use within ${daysLeft} days`;
  return `${daysLeft} days left`;
}

export function distance(m: number) {
  return m < 1000 ? `${Math.round(m / 10) * 10} m` : `${(m / 1000).toFixed(1)} km`;
}
export function minutes(s: number) {
  const m = Math.max(1, Math.round(s / 60));
  return m < 60 ? `${m} min` : `${Math.floor(m / 60)} h ${m % 60} min`;
}

export function timeAgo(iso: string) {
  const s = (Date.now() - new Date(iso).getTime()) / 1000;
  if (s < 60) return 'just now';
  if (s < 3600) return `${Math.floor(s / 60)} min ago`;
  if (s < 86400) return `${Math.floor(s / 3600)} h ago`;
  return `${Math.floor(s / 86400)} d ago`;
}
