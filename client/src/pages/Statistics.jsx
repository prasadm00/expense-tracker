import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { ResponsiveContainer, ComposedChart, Bar, Line, XAxis, YAxis, Tooltip, Legend, CartesianGrid, BarChart } from 'recharts';
import { api } from '../api.js';
import { useAuth } from '../auth.jsx';
import { money, compact, thisMonth, shortMonth, monthLong, fmtDate, label, COLORS } from '../format.js';
import { Stat, Empty, ErrorMsg, Loading, Note, useNarrow, MonthPicker } from '../components/ui.jsx';

const PERIODS = [[3, '3 months'], [6, '6 months'], [12, '12 months'], [24, '24 months']];
const tip = { background: 'var(--card)', border: '1px solid var(--border)' };

function Delta({ pct, upIsBad = true }) {
  if (pct === null || pct === undefined) return <span className="muted small">no earlier data</span>;
  if (pct === 0) return <span className="muted small">no change</span>;
  const bad = upIsBad ? pct > 0 : pct < 0;
  return <span className={`small ${bad ? 'neg' : 'pos'}`}>{pct > 0 ? '▲' : '▼'} {Math.abs(pct)}%</span>;
}

export default function Statistics() {
  const { user } = useAuth();
  const c = user.currency;
  const narrow = useNarrow();
  const [month, setMonth] = useState(thisMonth());
  const [months, setMonths] = useState(6);
  const [s, setS] = useState(null);
  const [error, setError] = useState(null);

  useEffect(() => {
    setS(null); setError(null);
    api.get(`/stats?month=${month}&months=${months}`).then(setS).catch(setError);
  }, [month, months]);

  const head = (
    <div className="page-head">
      <h2>Statistics</h2>
      <div className="row wrap">
        <select value={months} onChange={(e) => setMonths(Number(e.target.value))} aria-label="Period length" className="inline-select">
          {PERIODS.map(([n, t]) => <option key={n} value={n}>Last {t}</option>)}
        </select>
        <MonthPicker value={month} onChange={setMonth} />
      </div>
    </div>
  );
  if (error) return <>{head}<ErrorMsg error={error} /></>;
  if (!s) return <>{head}<Loading /></>;

  const t = s.totals; const a = s.averages; const h = s.highlights;
  const empty = t.transactions === 0;
  const range = `${monthLong(s.range.from)} to ${monthLong(s.range.to)}`;
  const lastDay = new Date(Date.UTC(+s.range.to.slice(0, 4), +s.range.to.slice(5, 7), 0)).getUTCDate();
  const link = (extra) => `/transactions?from=${s.range.from}-01&to=${s.range.to}-${lastDay}${extra}`;
  return (
    <>
      {head}
      <p className="muted small">{range}. Compared with the {s.range.months} months before. Figures come only from the records you entered.</p>
      {empty && <div className="card empty">No transactions in this period. Add some, or choose another period.</div>}

      {s.insights.length > 0 && (
        <Note><b>Highlights</b><ul className="plain">{s.insights.map((i) => <li key={i}>{i}</li>)}</ul></Note>
      )}

      <div className="grid stats">
        <Stat title="Income" value={money(t.income, c)} tone="pos" sub={<Delta pct={t.incomeChange} upIsBad={false} />} />
        <Stat title="Expenses" value={money(t.expense, c)} tone="neg" sub={<Delta pct={t.expenseChange} />} />
        <Stat title="Savings" value={money(t.savings, c)} tone={t.savings >= 0 ? 'pos' : 'neg'} sub={`${t.savingsRate}% of income`} />
        <Stat title="Transactions" value={String(t.transactions)} sub={`Average expense ${money(a.averageExpense, c)}`} />
      </div>
      <div className="grid stats">
        <Stat title="Average per month: income" value={money(a.monthlyIncome, c)} />
        <Stat title="Average per month: expenses" value={money(a.monthlyExpense, c)} />
        <Stat title="Average per month: savings" value={money(a.monthlySavings, c)} tone={a.monthlySavings >= 0 ? 'pos' : 'neg'} />
        <Stat title="Average daily spend" value={money(a.dailySpend, c)} />
      </div>

      <div className="card">
        <h3>Income, expenses and savings by month</h3>
        <div className="chart">
          <ResponsiveContainer>
            <ComposedChart data={s.monthly.map((m) => ({ ...m, name: shortMonth(m.month) }))}>
              <CartesianGrid strokeDasharray="3 3" stroke="var(--border)" />
              <XAxis dataKey="name" stroke="var(--muted)" interval={narrow && s.monthly.length > 6 ? 1 : 0} />
              <YAxis stroke="var(--muted)" tickFormatter={(v) => compact(v, c)} width={narrow ? 48 : 70} />
              <Tooltip formatter={(v) => money(v, c)} contentStyle={tip} />
              <Legend />
              <Bar dataKey="income" fill="#22c55e" radius={[4, 4, 0, 0]} />
              <Bar dataKey="expense" fill="#ef4444" radius={[4, 4, 0, 0]} />
              <Line dataKey="savings" stroke="#6366f1" strokeWidth={2} dot={false} />
            </ComposedChart>
          </ResponsiveContainer>
        </div>
      </div>

      <div className="grid stats">
        <Stat title="Best savings month" value={h.bestSavingsMonth ? monthLong(h.bestSavingsMonth.month) : '—'} sub={h.bestSavingsMonth ? money(h.bestSavingsMonth.savings, c) : 'No data'} />
        <Stat title="Highest spending month" value={h.highestSpendMonth ? monthLong(h.highestSpendMonth.month) : '—'} sub={h.highestSpendMonth ? money(h.highestSpendMonth.expense, c) : 'No data'} />
        <Stat title="Highest spending day" value={h.highestSpendDay ? fmtDate(h.highestSpendDay.date) : '—'} sub={h.highestSpendDay ? money(h.highestSpendDay.total, c) : 'No data'} />
        <Stat title="Months spent more than earned" value={String(h.monthsOverspent)} tone={h.monthsOverspent ? 'neg' : 'pos'} />
      </div>

      <div className="grid two">
        <div className="card">
          <h3>Where the money went</h3>
          {s.expenseCategories.length === 0 ? <Empty>No expenses in this period.</Empty> : (
            <ul className="list">
              {s.expenseCategories.map((e, i) => (
                <li key={e.category} className="stack-li">
                  <div className="row between wrap">
                    <Link to={link(`&type=expense&category=${encodeURIComponent(e.category)}`)}><span className="dot" style={{ background: COLORS[i % COLORS.length] }} />{e.category}</Link>
                    <span>{money(e.total, c)} <span className="muted small">({e.share}%)</span></span>
                  </div>
                  <div className="progress"><div style={{ width: `${e.share}%`, background: COLORS[i % COLORS.length] }} /></div>
                  <div className="small muted">{e.count} transaction(s) · <Delta pct={e.change} /> vs previous</div>
                </li>
              ))}
            </ul>
          )}
        </div>
        <div className="card">
          <h3>Income sources</h3>
          {s.incomeCategories.length === 0 ? <Empty>No income in this period.</Empty> : (
            <ul className="list">
              {s.incomeCategories.map((e) => (
                <li key={e.category}><Link to={link(`&type=income&category=${encodeURIComponent(e.category)}`)}>{e.category}</Link><span>{money(e.total, c)} <span className="muted small">({e.share}%)</span></span></li>
              ))}
            </ul>
          )}
          <h3 className="gap-top">Biggest changes vs previous period</h3>
          {s.movers.length === 0 ? <Empty>Nothing to compare yet.</Empty> : (
            <ul className="list">
              {s.movers.map((m) => (
                <li key={m.category}><span>{m.category}</span><span className={m.diff > 0 ? 'neg' : 'pos'}>{m.diff > 0 ? '+' : '−'}{money(Math.abs(m.diff), c)} {m.change !== null && <span className="small">({m.change > 0 ? '+' : ''}{m.change}%)</span>}</span></li>
              ))}
            </ul>
          )}
        </div>
      </div>

      <div className="grid two">
        <div className="card">
          <h3>Spending by day of week</h3>
          <div className="chart small-chart">
            <ResponsiveContainer>
              <BarChart data={s.byWeekday}>
                <CartesianGrid strokeDasharray="3 3" stroke="var(--border)" />
                <XAxis dataKey="day" stroke="var(--muted)" />
                <YAxis stroke="var(--muted)" tickFormatter={(v) => compact(v, c)} width={narrow ? 48 : 70} />
                <Tooltip formatter={(v) => money(v, c)} contentStyle={tip} />
                <Bar dataKey="total" name="Spent" fill="#6366f1" radius={[4, 4, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>
        <div className="card">
          <h3>Payment methods</h3>
          {s.byMethod.length === 0 ? <Empty>No expenses in this period.</Empty> : (
            <ul className="list">
              {s.byMethod.map((m) => <li key={m.method}><span>{label(m.method)} <span className="muted small">({m.count})</span></span><span>{money(m.total, c)} <span className="muted small">({m.share}%)</span></span></li>)}
            </ul>
          )}
        </div>
      </div>

      <div className="grid two">
        <div className="card">
          <h3>Largest expenses</h3>
          {s.topExpenses.length === 0 ? <Empty>No expenses in this period.</Empty> : (
            <ul className="list">
              {s.topExpenses.map((e) => <li key={e.id}><div><b>{e.category}</b><div className="muted small">{fmtDate(e.date)}{e.note ? ` · ${e.note}` : ''}</div></div><span className="neg">{money(e.amount, c)}</span></li>)}
            </ul>
          )}
        </div>
        <div className="card">
          <div className="row between"><h3>Fixed commitments</h3><Link to="/recurring">Manage</Link></div>
          {s.commitments.activeRules === 0 ? <Empty>No recurring rules set.</Empty> : (
            <ul className="list">
              <li><span>Recurring expenses per month</span><span className="neg">{money(s.commitments.monthlyExpense, c)}</span></li>
              <li><span>Recurring income per month</span><span className="pos">{money(s.commitments.monthlyIncome, c)}</span></li>
              <li><span>Share of your average monthly spending</span><span>{s.commitments.shareOfAvgExpense === null ? '—' : `${s.commitments.shareOfAvgExpense}%`}</span></li>
            </ul>
          )}
        </div>
      </div>

      <div className="grid stats">
        <Link to="/networth" className="stat-link"><Stat title="Estimated net worth" value={money(s.netWorth.netWorth, c)} sub={`Assets ${money(s.netWorth.assets, c)} · Liabilities ${money(s.netWorth.liabilities, c)}`} /></Link>
        <Link to="/lent" className="stat-link"><Stat title="Lent, outstanding" value={money(s.lent.outstanding, c)} tone={s.lent.overdue ? 'neg' : ''} sub={`${s.lent.overdue} overdue · ${s.lent.dueSoon} due in 30 days`} /></Link>
        <Link to="/investments" className="stat-link"><Stat title="Investments (your values)" value={money(s.investments.totals.current, c)} tone={s.investments.totals.gain >= 0 ? 'pos' : 'neg'} sub={`${money(s.investments.totals.gain, c)} (${s.investments.totals.gainPercent}%)`} /></Link>
      </div>
      {(s.investments.best || s.investments.worst) && (
        <div className="card">
          <h3>Investment performance (values you entered)</h3>
          <ul className="list">
            {s.investments.best && <li><span>Best: {s.investments.best.name}</span><span className={s.investments.best.gain >= 0 ? 'pos' : 'neg'}>{money(s.investments.best.gain, c)} ({s.investments.best.gainPercent}%)</span></li>}
            {s.investments.worst && <li><span>Weakest: {s.investments.worst.name}</span><span className={s.investments.worst.gain >= 0 ? 'pos' : 'neg'}>{money(s.investments.worst.gain, c)} ({s.investments.worst.gainPercent}%)</span></li>}
          </ul>
          <small className="muted">Not live market prices and not investment advice.</small>
        </div>
      )}
    </>
  );
}
