// Money is stored as a Number with at most 2 decimals, but every sum or difference is done in
// integer paise so floating-point error cannot accumulate.
export const toPaise = (n) => Math.round((Number(n) || 0) * 100);
export const fromPaise = (p) => Math.round(p) / 100;
export const sumPaise = (list, pick = (x) => x) => list.reduce((a, x) => a + toPaise(pick(x)), 0);
export const r2 = (n) => fromPaise(toPaise(n));
