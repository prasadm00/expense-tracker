export function monthRange(month) {
  const [y, m] = month.split('-').map(Number);
  return { start: new Date(Date.UTC(y, m - 1, 1)), end: new Date(Date.UTC(y, m, 1)), y, m };
}
export const currentMonth = () => new Date().toISOString().slice(0, 7);
export const todayStr = () => new Date().toISOString().slice(0, 10);
export const isoDay = (d) => d.toISOString().slice(0, 10);
export const escapeRegex = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
export const shiftMonth = (ym, delta) => {
  const [y, m] = ym.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1 + delta, 1)).toISOString().slice(0, 7);
};
export const daysBetween = (a, b) => Math.round((b.getTime() - a.getTime()) / 86400000);
// Date of the k-th occurrence after `start`, clamping day-of-month (31 Jan + 1 month = 28/29 Feb).
export function occurrence(start, frequency, k) {
  if (frequency === 'weekly') return new Date(start.getTime() + k * 7 * 86400000);
  const months = frequency === 'yearly' ? k * 12 : k;
  const y = start.getUTCFullYear();
  const m = start.getUTCMonth() + months;
  const last = new Date(Date.UTC(y, m + 1, 0)).getUTCDate();
  return new Date(Date.UTC(y, m, Math.min(start.getUTCDate(), last)));
}
