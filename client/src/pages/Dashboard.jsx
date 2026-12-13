import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { ResponsiveContainer, BarChart, Bar, XAxis, YAxis, Tooltip, Legend, CartesianGrid, PieChart, Pie, Cell } from 'recharts';
import { api } from '../api.js';
import { useAuth } from '../auth.jsx';
import { money, compact, thisMonth, shortMonth, fmtDate, COLORS, monthLong } from '../format.js';
import { MonthPicker, StatLink, Empty, ErrorMsg, Progress, Loading, useNarrow, Badge } from '../components/ui.jsx';

const change = (pct) => {
  if (pct === null || pct === undefined) return 'No data last month';
  return pct === 0 ? 'Same as last month' : `${Math.abs(pct)}% ${pct > 0 ? 'up' : 'down'} vs last month`;
};

export default function Dashboard() {
  const { user } = useAuth();
  const c = user.currency;
  const narrow = useNarrow();
  const [month, setMonth] = useState(thisMonth());
  const [data, setData] = useState(null);
  const [error, setError] = useState(null);

  useEffect(() => {
    setError(null);
    setData(null);
    api.get(`/dashboard?month=${month}`).then(setData).catch(setError);
  }, [month]);

  const head = <div className="page-head"><h2>Dashboard</h2><MonthPicker value={month} onChange={setMonth} /></div>;
  if (error) return <>{head}<ErrorMsg error={error} /></>;
  if (!data) return <>{head}<Loading /></>;

  const tx = `/transactions?month=${month}`;
  const nw = data.netWorth;
  const hasAnything = data.income || data.expense || data.lent.outstanding || data.investments.totals.current || nw.netWorth;
  const inv = data.investments;
  return (
    <>
      {head}
      {!hasAnything && <div className="card empty">Nothing recorded for {monthLong(month)} yet. Tap ＋ to add your first transaction.</div>}
      <div className="grid stats">
        <StatLink to={`${tx}&type=income`} title="Income" value={money(data.income, c)} tone="pos" sub={change(data.previous.incomeChange)} />
        <StatLink to={`${tx}&type=expense`} title="Expenses" value={money(data.expense, c)} tone="neg" sub={change(data.previous.expenseChange)} />
        <StatLink to={tx} title="Savings" value={money(data.savings, c)} tone={data.savings >= 0 ? 'pos' : 'neg'} sub={`${data.savingsRate}% of income`} />
        <StatLink to={`/budgets?month=${month}`} title="Budget remaining" value={data.budgetRemaining === null ? 'Not set' : money(data.budgetRemaining, c)}
          tone={data.budgetRemaining !== null && data.budgetRemaining < 0 ? 'neg' : ''} sub={data.budgetRemaining === null ? 'Set a budget to track this' : 'Across your budgets'} />
      </div>

      <div className="grid stats">
        <StatLink to="/networth" title="Estimated net worth" value={money(nw.netWorth, c)} sub={`Assets ${money(nw.assets.total, c)} · Liabilities ${money(nw.liabilities.total, c)}`} />
        <StatLink to="/lent" title="Lent to others" value={money(data.lent.outstanding, c)}
          sub={data.lent.overdue ? `${data.lent.overdue} overdue` : data.lent.dueSoon ? `${data.lent.dueSoon} due in 30 days` : 'Outstanding balance'} />
        <StatLink to="/investments" title="Investments (your values)" value={money(inv.totals.current, c)} tone="" sub={`Gain/loss ${money(inv.totals.gain, c)} (${inv.totals.gainPercent}%)`} />
      </div>
      <p className="muted small">Net worth uses the values you entered. Money you lend counts once, as an asset, and is not an expense. <Link to="/networth">See what is included</Link></p>

      <div className="grid two">
        <div className="card">
          <h3>Last 6 months</h3>
          <div className="chart">
            <ResponsiveContainer>
              <BarChart data={data.trend.map((t) => ({ ...t, name: shortMonth(t.month) }))}>
                <CartesianGrid strokeDasharray="3 3" stroke="var(--border)" />
                <XAxis dataKey="name" stroke="var(--muted)" />
                <YAxis stroke="var(--muted)" tickFormatter={(v) => compact(v, c)} width={narrow ? 48 : 70} />
                <Tooltip formatter={(v) => money(v, c)} contentStyle={{ background: 'var(--card)', border: '1px solid var(--border)' }} />
                <Legend />
                <Bar dataKey="income" fill="#22c55e" radius={[4, 4, 0, 0]} />
                <Bar dataKey="expense" fill="#ef4444" radius={[4, 4, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>
        <div className="card">
          <h3>Spending by category</h3>
          {data.expenseByCategory.length === 0 ? <Empty>No expenses this month.</Empty> : (
            <>
              <div className="chart small-chart">
                <ResponsiveContainer>
                  <PieChart>
                    <Pie data={data.expenseByCategory} dataKey="total" nameKey="category" innerRadius={narrow ? 40 : 55} outerRadius={narrow ? 70 : 90} paddingAngle={2}>
                      {data.expenseByCategory.map((_, i) => <Cell key={i} fill={COLORS[i % COLORS.length]} />)}
                    </Pie>
                    <Tooltip formatter={(v) => money(v, c)} contentStyle={{ background: 'var(--card)', border: '1px solid var(--border)' }} />
                  </PieChart>
                </ResponsiveContainer>
              </div>
              <ul className="list">
                {data.expenseByCategory.map((e, i) => (
                  <li key={e.category}>
                    <Link to={`${tx}&type=expense&category=${encodeURIComponent(e.category)}`}><span className="dot" style={{ background: COLORS[i % COLORS.length] }} />{e.category}</Link>
                    <span>{money(e.total, c)}</span>
                  </li>
                ))}
              </ul>
            </>
          )}
        </div>
      </div>

      <div className="grid two">
        <div className="card">
          <div className="row between"><h3>Budgets</h3><Link to={`/budgets?month=${month}`}>Manage</Link></div>
          {data.budgets.length === 0 ? <Empty>No budgets yet. Set limits to track them here.</Empty> :
            data.budgets.map((b) => (
              <div key={b.id} className="budget-row">
                <div className="row between"><Link to={`${tx}&type=expense${b.category === '*' ? '' : `&category=${encodeURIComponent(b.category)}`}`}>{b.category === '*' ? 'All expenses' : b.category}</Link><span className="muted">{money(b.spent, c)} / {money(b.available, c)}</span></div>
                <Progress percent={b.percent} />
              </div>
            ))}
        </div>
        <div className="card">
          <div className="row between"><h3>Repayments due</h3><Link to="/lent">Lent money</Link></div>
          {data.lent.upcoming.length === 0 ? <Empty>No expected repayments.</Empty> : (
            <ul className="list">
              {data.lent.upcoming.map((l) => (
                <li key={l.id}>
                  <div><b>{l.person}</b><div className="muted small">Due {fmtDate(l.expectedDate)}</div></div>
                  <span>{money(l.outstanding, c)} {l.status === 'overdue' && <Badge tone="bad">Overdue</Badge>}</span>
                </li>
              ))}
            </ul>
          )}
        </div>
      </div>

      <div className="grid two">
        <div className="card">
          <div className="row between"><h3>Recent valuation changes</h3><Link to="/investments">Investments</Link></div>
          {inv.recentChanges.length === 0 ? <Empty>No valuation updates yet. Values are entered by you.</Empty> : (
            <ul className="list">
              {inv.recentChanges.map((i) => (
                <li key={i.id}>
                  <div><b>{i.name}</b><div className="muted small">{i.platform || 'No platform'} · updated {fmtDate(i.date)}</div></div>
                  <span className={i.change >= 0 ? 'pos' : 'neg'}>{i.change >= 0 ? '+' : '−'}{money(Math.abs(i.change), c)}</span>
                </li>
              ))}
            </ul>
          )}
        </div>
        <div className="card">
          <div className="row between"><h3>Recent transactions</h3><Link to="/transactions">View all</Link></div>
          {data.recent.length === 0 ? <Empty>Nothing yet. Add your first transaction.</Empty> : (
            <ul className="list">
              {data.recent.map((t) => (
                <li key={t.id}>
                  <div><b>{t.category}</b><div className="muted small">{fmtDate(t.date)}{t.note ? ` · ${t.note}` : ''}</div></div>
                  <span className={t.type === 'income' ? 'pos' : 'neg'}>{t.type === 'income' ? '+' : '−'}{money(t.amount, c)}</span>
                </li>
              ))}
            </ul>
          )}
        </div>
      </div>
    </>
  );
}
