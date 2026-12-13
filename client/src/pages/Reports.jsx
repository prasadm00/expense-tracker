import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { ResponsiveContainer, BarChart, Bar, XAxis, YAxis, Tooltip, Legend, CartesianGrid } from 'recharts';
import { api } from '../api.js';
import { useAuth } from '../auth.jsx';
import { money, compact, shortMonth, monthLong } from '../format.js';
import { Stat, Empty, ErrorMsg, Loading, useNarrow } from '../components/ui.jsx';

export default function Reports() {
  const { user } = useAuth();
  const c = user.currency;
  const narrow = useNarrow();
  const [year, setYear] = useState(new Date().getFullYear());
  const [data, setData] = useState(null);
  const [error, setError] = useState(null);
  useEffect(() => { setData(null); setError(null); api.get(`/reports?year=${year}`).then(setData).catch(setError); }, [year]);
  return (
    <>
      <div className="page-head">
        <h2>Reports</h2>
        <div className="month-picker">
          <button className="icon" aria-label="Previous year" onClick={() => setYear(year - 1)}>‹</button>
          <strong>{year}</strong>
          <button className="icon" aria-label="Next year" onClick={() => setYear(year + 1)} disabled={year >= new Date().getFullYear() + 1}>›</button>
        </div>
      </div>
      <ErrorMsg error={error} />
      {!data ? <Loading /> : (
        <>
          <div className="grid stats">
            <Stat title="Income" value={money(data.totals.income, c)} tone="pos" />
            <Stat title="Expenses" value={money(data.totals.expense, c)} tone="neg" />
            <Stat title="Savings" value={money(data.totals.savings, c)} tone={data.totals.savings >= 0 ? 'pos' : 'neg'} sub={`${data.totals.savingsRate}% of income`} />
          </div>
          <div className="card">
            <h3>Month by month</h3>
            <div className="chart">
              <ResponsiveContainer>
                <BarChart data={data.months.map((m) => ({ ...m, name: shortMonth(m.month) }))}>
                  <CartesianGrid strokeDasharray="3 3" stroke="var(--border)" />
                  <XAxis dataKey="name" stroke="var(--muted)" interval={narrow ? 1 : 0} />
                  <YAxis stroke="var(--muted)" tickFormatter={(v) => compact(v, c)} width={narrow ? 48 : 70} />
                  <Tooltip formatter={(v) => money(v, c)} contentStyle={{ background: 'var(--card)', border: '1px solid var(--border)' }} />
                  <Legend />
                  <Bar dataKey="income" fill="#22c55e" radius={[4, 4, 0, 0]} />
                  <Bar dataKey="expense" fill="#ef4444" radius={[4, 4, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          </div>
          <div className="card table-wrap">
            <table className="stack">
              <thead><tr><th>Month</th><th className="right">Income</th><th className="right">Expenses</th><th className="right">Savings</th></tr></thead>
              <tbody>
                {data.months.map((m) => (
                  <tr key={m.month}>
                    <td data-label="Month"><Link to={`/transactions?month=${m.month}`}>{monthLong(m.month)}</Link></td>
                    <td data-label="Income" className="right pos">{money(m.income, c)}</td>
                    <td data-label="Expenses" className="right neg">{money(m.expense, c)}</td>
                    <td data-label="Savings" className={`right ${m.savings >= 0 ? 'pos' : 'neg'}`}>{money(m.savings, c)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <div className="grid two">
            {[['Expenses by category', data.expenseByCategory, 'expense'], ['Income by category', data.incomeByCategory, 'income']].map(([title, rows, type]) => (
              <div className="card" key={title}>
                <h3>{title}</h3>
                {rows.length === 0 ? <Empty>No records in {year}.</Empty> : (
                  <ul className="list">
                    {rows.map((r) => (
                      <li key={r.category}>
                        <Link to={`/transactions?from=${year}-01-01&to=${year}-12-31&type=${type}&category=${encodeURIComponent(r.category)}`}>{r.category} <span className="muted small">({r.count})</span></Link>
                        <span>{money(r.total, c)}</span>
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            ))}
          </div>
        </>
      )}
    </>
  );
}
