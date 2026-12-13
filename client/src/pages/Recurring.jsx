import { useCallback, useEffect, useState } from 'react';
import { api } from '../api.js';
import { useAuth } from '../auth.jsx';
import { money, today, label, fmtDate } from '../format.js';
import { Modal, Empty, ErrorMsg, Loading, Badge, Note } from '../components/ui.jsx';

function RuleForm({ initial, onSaved, onClose }) {
  const { meta } = useAuth();
  const [f, setF] = useState(initial || { type: 'expense', amount: '', category: meta.expenseCategories[0], paymentMethod: 'upi', note: '', frequency: 'monthly', startDate: today(), endDate: '' });
  const [error, setError] = useState(null);
  const set = (k) => (e) => setF({ ...f, [k]: e.target.value });
  const cats = f.type === 'income' ? meta.incomeCategories : meta.expenseCategories;
  const submit = async (e) => {
    e.preventDefault();
    try {
      const body = { type: f.type, amount: f.amount, category: f.category, paymentMethod: f.paymentMethod, note: f.note, frequency: f.frequency, startDate: f.startDate, endDate: f.endDate, active: f.active ?? true };
      if (initial?.id) await api.put(`/recurring/${initial.id}`, body); else await api.post('/recurring', body);
      onSaved();
    } catch (err) { setError(err); }
  };
  return (
    <Modal title={initial?.id ? 'Edit recurring transaction' : 'New recurring transaction'} onClose={onClose}>
      <form className="form" onSubmit={submit}>
        <ErrorMsg error={error} />
        <div className="seg" role="group" aria-label="Type">
          {['expense', 'income'].map((t) => (
            <button key={t} type="button" aria-pressed={f.type === t} className={f.type === t ? 'on' : ''} onClick={() => setF({ ...f, type: t, category: (t === 'income' ? meta.incomeCategories : meta.expenseCategories)[0] })}>{label(t)}</button>
          ))}
        </div>
        <label>Amount<input type="number" inputMode="decimal" step="0.01" min="0.01" required value={f.amount} onChange={set('amount')} autoFocus /></label>
        <label>Category<select value={f.category} onChange={set('category')}>{cats.map((x) => <option key={x}>{x}</option>)}</select></label>
        <label>Repeats<select value={f.frequency} onChange={set('frequency')}>{meta.frequencies.map((x) => <option key={x} value={x}>{label(x)}</option>)}</select></label>
        <label>First date<input type="date" required value={f.startDate} onChange={set('startDate')} /></label>
        <label>End date (optional)<input type="date" min={f.startDate} value={f.endDate} onChange={set('endDate')} /></label>
        <label>Account / payment method<select value={f.paymentMethod} onChange={set('paymentMethod')}>{meta.paymentMethods.map((p) => <option key={p} value={p}>{label(p)}</option>)}</select></label>
        <label>Note<input maxLength={200} value={f.note} onChange={set('note')} /></label>
        <button className="primary">Save</button>
      </form>
    </Modal>
  );
}

export default function Recurring() {
  const { user } = useAuth();
  const c = user.currency;
  const [items, setItems] = useState(null);
  const [error, setError] = useState(null);
  const [editing, setEditing] = useState(null);
  const load = useCallback(() => { api.get('/recurring').then((r) => setItems(r.items)).catch(setError); }, []);
  useEffect(load, [load]);
  const toggle = async (r) => {
    try {
      const { type, amount, category, paymentMethod, note, frequency, startDate, endDate } = r;
      await api.put(`/recurring/${r.id}`, { type, amount, category, paymentMethod, note, frequency, startDate, endDate: endDate || '', active: !r.active });
      load();
    } catch (e) { setError(e); }
  };
  const remove = async (r) => {
    if (!window.confirm('Delete this rule? Transactions it already created stay.')) return;
    try { await api.del(`/recurring/${r.id}`); load(); } catch (e) { setError(e); }
  };
  return (
    <>
      <div className="page-head"><h2>Recurring</h2><button className="primary" onClick={() => setEditing({})}>+ Add</button></div>
      <Note>Due transactions are created automatically when you open the app. Each rule creates one transaction per date, so opening the app many times never adds duplicates. Dates in the past are filled in from the first date.</Note>
      <ErrorMsg error={error} />
      <div className="card">
        {!items ? <Loading /> : items.length === 0 ? <Empty>No recurring transactions. Add rent, salary, subscriptions or EMIs.</Empty> : (
          <ul className="list">
            {items.map((r) => (
              <li key={r.id}>
                <div>
                  <b>{r.category}</b> {!r.active && <Badge>Paused</Badge>}
                  <div className="muted small">{label(r.frequency)} from {fmtDate(r.startDate)}{r.endDate ? ` to ${fmtDate(r.endDate)}` : ''}{r.active ? ` · next ${fmtDate(r.nextDate)}` : ''}{r.note ? ` · ${r.note}` : ''}</div>
                </div>
                <span className="row wrap">
                  <span className={r.type === 'income' ? 'pos' : 'neg'}>{r.type === 'income' ? '+' : '−'}{money(r.amount, c)}</span>
                  <button className="icon" onClick={() => toggle(r)}>{r.active ? 'Pause' : 'Resume'}</button>
                  <button className="icon" aria-label={`Edit ${r.category} rule`} onClick={() => setEditing({ ...r, amount: String(r.amount), endDate: r.endDate || '' })}>✏</button>
                  <button className="icon" aria-label={`Delete ${r.category} rule`} onClick={() => remove(r)}>🗑</button>
                </span>
              </li>
            ))}
          </ul>
        )}
      </div>
      {editing && <RuleForm initial={editing.id ? editing : null} onClose={() => setEditing(null)} onSaved={() => { setEditing(null); load(); }} />}
    </>
  );
}
