import { useCallback, useEffect, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { api } from '../api.js';
import { useAuth } from '../auth.jsx';
import { money, thisMonth, monthLong } from '../format.js';
import { MonthPicker, Empty, ErrorMsg, Progress, Loading, Note } from '../components/ui.jsx';

export default function Budgets() {
  const { user, meta } = useAuth();
  const c = user.currency;
  const [sp] = useSearchParams();
  const [month, setMonth] = useState(sp.get('month') || thisMonth());
  const [items, setItems] = useState(null);
  const [category, setCategory] = useState('*');
  const [limit, setLimit] = useState('');
  const [carryOver, setCarryOver] = useState(false);
  const [error, setError] = useState(null);
  const load = useCallback(() => { api.get(`/budgets?month=${month}`).then((r) => setItems(r.items)).catch(setError); }, [month]);
  useEffect(() => { setItems(null); load(); }, [load]);
  const save = async (e) => {
    e.preventDefault(); setError(null);
    try { await api.put('/budgets', { category, limit, month, carryOver }); setLimit(''); load(); } catch (err) { setError(err); }
  };
  const remove = async (b) => {
    if (!window.confirm(`Stop the ${b.category === '*' ? 'overall' : b.category} budget from ${monthLong(month)} onwards? Earlier months keep it.`)) return;
    try { await api.del(`/budgets/${b.id}?month=${month}`); load(); } catch (e) { setError(e); }
  };
  const label = (cat) => (cat === '*' ? 'All expenses (overall budget)' : cat);
  return (
    <>
      <div className="page-head"><h2>Budgets</h2><MonthPicker value={month} onChange={setMonth} /></div>
      <Note>Budgets are saved per month. Setting a limit applies from {monthLong(month)} onwards. Earlier months keep the limit they had, so past reports do not change.</Note>
      <ErrorMsg error={error} />
      <form className="card form" onSubmit={save}>
        <h3>Set budget from {monthLong(month)}</h3>
        <div className="row wrap">
          <label>Category
            <select value={category} onChange={(e) => setCategory(e.target.value)}>
              <option value="*">All expenses (overall)</option>
              {meta.expenseCategories.map((x) => <option key={x}>{x}</option>)}
            </select>
          </label>
          <label>Monthly limit<input type="number" inputMode="decimal" min="1" step="0.01" required value={limit} onChange={(e) => setLimit(e.target.value)} /></label>
        </div>
        <label className="check"><input type="checkbox" checked={carryOver} onChange={(e) => setCarryOver(e.target.checked)} /> Carry unused amount over to the next month</label>
        <button className="primary">Save budget</button>
        <small className="muted">If this category already has a budget for this month, it is updated.</small>
      </form>
      <div className="card">
        {!items ? <Loading /> : items.length === 0 ? <Empty>No budgets for {monthLong(month)}. Add one above.</Empty> : items.map((b) => (
          <div key={b.id} className="budget-row">
            <div className="row between wrap">
              <b>{label(b.category)}</b>
              <span className="row">
                <span className={b.percent >= 100 ? 'neg' : 'muted'}>{money(b.spent, c)} of {money(b.available, c)} ({b.percent}%)</span>
                <button className="icon" aria-label={`Stop ${label(b.category)} budget`} onClick={() => remove(b)}>🗑</button>
              </span>
            </div>
            <Progress percent={b.percent} />
            <small className="muted">
              Limit {money(b.limit, c)}{b.carried > 0 ? ` + ${money(b.carried, c)} carried over` : ''}{b.carryOver ? ' · carry-over on' : ''}
              {b.since ? ` · set from ${monthLong(b.since)}` : ''} · {b.remaining >= 0 ? `${money(b.remaining, c)} left` : <span className="neg">over by {money(-b.remaining, c)}</span>}
            </small>
          </div>
        ))}
      </div>
    </>
  );
}
