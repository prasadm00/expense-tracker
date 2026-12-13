import { toPaise, fromPaise } from './money.js';
import { isoDay } from './dates.js';
const day = (d) => (d ? isoDay(new Date(d)) : null);
export function serializeInvestment(i) {
  const cost = toPaise(i.investedAmount) + toPaise(i.fees);
  const gainP = toPaise(i.currentValue) - cost;
  const vals = i.valuations || [];
  const last = vals.length >= 2 ? toPaise(vals[vals.length - 1].value) - toPaise(vals[vals.length - 2].value) : null;
  return {
    id: i._id, name: i.name, type: i.type, platform: i.platform?._id ?? i.platform ?? null, platformName: i.platform?.name ?? null,
    quantity: i.quantity ?? null, purchasePrice: i.purchasePrice ?? null,
    investedAmount: i.investedAmount, fees: i.fees || 0, currentValue: i.currentValue,
    buyDate: day(i.buyDate), valueUpdatedAt: day(i.valueUpdatedAt || i.updatedAt), notes: i.notes,
    gain: fromPaise(gainP), gainPercent: cost > 0 ? Math.round((gainP / cost) * 10000) / 100 : 0,
    lastChange: last === null ? null : { amount: fromPaise(last) },
  };
}
export function investmentTotals(items) {
  const cost = items.reduce((a, i) => a + toPaise(i.investedAmount) + toPaise(i.fees), 0);
  const cur = items.reduce((a, i) => a + toPaise(i.currentValue), 0);
  return {
    invested: fromPaise(cost), current: fromPaise(cur), gain: fromPaise(cur - cost),
    gainPercent: cost > 0 ? Math.round(((cur - cost) / cost) * 10000) / 100 : 0,
  };
}
