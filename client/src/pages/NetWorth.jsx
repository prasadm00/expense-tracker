import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { api } from '../api.js';
import { useAuth } from '../auth.jsx';
import { money, label, fmtDate } from '../format.js';
import { Modal, Stat, Empty, ErrorMsg, Loading, Note } from '../components/ui.jsx';

function ItemForm({ initial, categories, onSaved, onClose }) {
  const [f, setF] = useState(initial || { kind: 'asset', category: 'cash', name: '', value: '', notes: '' });
  const [error, setError] = useState(null);
  const set = (k) => (e) => setF({ ...f, [k]: e.target.value });
  const setKind = (kind) => setF({ ...f, kind, category: categories[kind][0] });
  const submit = async (e) => {
    e.preventDefault();
    try {
      const body = { kind: f.kind, category: f.category, name: f.name, value: f.value, notes: f.notes };
      if (initial?.id) await api.put(`/networth/items/${initial.id}`, body); else await api.post('/networth/items', body);
      onSaved();
    } catch (err) { setError(err); }
  };
  return (
    <Modal title={initial?.id ? 'Update item' : 'Add asset or liability'} onClose={onClose}>
      <form className="form" onSubmit={submit}>
        <ErrorMsg error={error} />
        <div className="seg" role="group" aria-label="Kind">
          <button type="button" className={f.kind === 'asset' ? 'on' : ''} aria-pressed={f.kind === 'asset'} onClick={() => setKind('asset')} disabled={!!initial?.id}>Asset</button>
          <button type="button" className={f.kind === 'liability' ? 'on' : ''} aria-pressed={f.kind === 'liability'} onClick={() => setKind('liability')} disabled={!!initial?.id}>Liability</button>
        </div>
        <label>Category<select value={f.category} onChange={set('category')}>{categories[f.kind].map((c) => <option key={c} value={c}>{label(c)}</option>)}</select></label>
        <label>Name<input required maxLength={80} value={f.name} onChange={set('name')} placeholder="e.g. HDFC savings, SBI credit card" autoFocus /></label>
        <label>{f.kind === 'asset' ? 'Current value' : 'Amount owed'}<input type="number" inputMode="decimal" step="0.01" min="0" required value={f.value} onChange={set('value')} /></label>
        <label>Notes<input maxLength={300} value={f.notes} onChange={set('notes')} /></label>
        <button className="primary">Save</button>
      </form>
    </Modal>
  );
}

export default function NetWorth() {
  const { user } = useAuth();
  const c = user.currency;
  const [data, setData] = useState(null);
  const [error, setError] = useState(null);
  const [editing, setEditing] = useState(null);
  const load = useCallback(() => { api.get('/networth').then(setData).catch(setError); }, []);
  useEffect(load, [load]);
  const remove = async (id) => {
    if (!window.confirm('Delete this item?')) return;
    try { await api.del(`/networth/items/${id}`); load(); } catch (e) { setError(e); }
  };
  if (!data) return <>{error ? <ErrorMsg error={error} /> : <Loading />}</>;
  const rows = (kind) => data.items.filter((i) => i.kind === kind);
  const list = (kind, title) => (
    <div className="card">
      <h3>{title}</h3>
      {rows(kind).length === 0 ? <Empty>None added.</Empty> : (
        <ul className="list">
          {rows(kind).map((i) => (
            <li key={i.id}>
              <div><b>{i.name}</b><div className="muted small">{label(i.category)} · updated {fmtDate(i.updatedAt)}</div></div>
              <span className="row"><span className={kind === 'asset' ? 'pos' : 'neg'}>{money(i.value, c)}</span>
                <button className="icon" aria-label={`Update ${i.name}`} onClick={() => setEditing({ ...i, value: String(i.value) })}>✏</button>
                <button className="icon" aria-label={`Delete ${i.name}`} onClick={() => remove(i.id)}>🗑</button></span>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
  return (
    <>
      <div className="page-head"><h2>Net worth</h2><button className="primary" onClick={() => setEditing({})}>+ Add</button></div>
      <ErrorMsg error={error} />
      <div className="grid stats">
        <Stat title="Estimated net worth" value={money(data.netWorth, c)} tone={data.netWorth >= 0 ? 'pos' : 'neg'} />
        <Stat title="Assets" value={money(data.assets.total, c)} />
        <Stat title="Liabilities" value={money(data.liabilities.total, c)} tone="neg" />
      </div>
      <div className="card">
        <h3>What is included</h3>
        <ul className="list">
          <li><span>Assets you added</span><span>{money(data.assets.manual, c)}</span></li>
          <li><span><Link to="/investments">Investments</Link> (values you entered)</span><span>{money(data.assets.investments, c)}</span></li>
          <li><span><Link to="/lent">Money lent</Link> (outstanding balance)</span><span>{money(data.assets.lent, c)}</span></li>
          <li><span>Liabilities you added</span><span>− {money(data.liabilities.manual, c)}</span></li>
        </ul>
        <Note>
          {data.excluded.map((e) => <div key={e}>Not included: {e}.</div>)}
          Lent money is not an expense and is counted only here, once. This is an estimate based on figures you entered.
        </Note>
      </div>
      <div className="grid two">{list('asset', 'Other assets')}{list('liability', 'Liabilities')}</div>
      {editing && <ItemForm initial={editing.id ? editing : null} categories={data.categories} onClose={() => setEditing(null)} onSaved={() => { setEditing(null); load(); }} />}
    </>
  );
}
