import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { ResponsiveContainer, PieChart, Pie, Cell, Tooltip } from 'recharts';
import { api } from '../api.js';
import { useAuth } from '../auth.jsx';
import { money, today, label, fmtDate, COLORS } from '../format.js';
import { Modal, Stat, Empty, ErrorMsg, Loading, Note, useNarrow } from '../components/ui.jsx';

function InvForm({ initial, platforms, onSaved, onClose }) {
  const { meta } = useAuth();
  const [f, setF] = useState(initial || { name: '', type: meta.investmentTypes[0], platform: '', quantity: '', purchasePrice: '', investedAmount: '', fees: '', currentValue: '', buyDate: today(), notes: '' });
  const [error, setError] = useState(null);
  const [busy, setBusy] = useState(false);
  const set = (k) => (e) => setF({ ...f, [k]: e.target.value });
  const usable = platforms.filter((p) => !p.archived || p.id === initial?.platform);
  const submit = async (e) => {
    e.preventDefault();
    setBusy(true); setError(null);
    try {
      const body = { name: f.name, type: f.type, platform: f.platform, quantity: f.quantity, purchasePrice: f.purchasePrice, investedAmount: f.investedAmount, fees: f.fees, currentValue: f.currentValue, buyDate: f.buyDate, notes: f.notes };
      if (initial?.id) await api.put(`/investments/${initial.id}`, body); else await api.post('/investments', body);
      onSaved();
    } catch (err) { setError(err); } finally { setBusy(false); }
  };
  return (
    <Modal title={initial?.id ? 'Edit investment' : 'Add investment'} onClose={onClose}>
      <form onSubmit={submit} className="form">
        <ErrorMsg error={error} />
        <label>Name or symbol<input required maxLength={100} value={f.name} onChange={set('name')} placeholder="e.g. Nifty 50 Index Fund" autoFocus /></label>
        <label>Platform
          <select value={f.platform || ''} onChange={set('platform')}>
            <option value="">No platform</option>
            {usable.map((p) => <option key={p.id} value={p.id}>{p.name}{p.archived ? ' (archived)' : ''}</option>)}
          </select>
        </label>
        {platforms.length === 0 && <small className="muted">No platforms yet. Add yours in <Link to="/settings">Settings</Link>.</small>}
        <label>Type<select value={f.type} onChange={set('type')}>{meta.investmentTypes.map((t) => <option key={t} value={t}>{label(t)}</option>)}</select></label>
        <label>Quantity / units (optional)<input type="number" inputMode="decimal" step="any" min="0" value={f.quantity ?? ''} onChange={set('quantity')} /></label>
        <label>Purchase price per unit (optional)<input type="number" inputMode="decimal" step="0.01" min="0" value={f.purchasePrice ?? ''} onChange={set('purchasePrice')} /></label>
        <label>Total amount invested<input type="number" inputMode="decimal" step="0.01" min="0" required value={f.investedAmount} onChange={set('investedAmount')} /></label>
        <label>Fees and charges (optional)<input type="number" inputMode="decimal" step="0.01" min="0" value={f.fees ?? ''} onChange={set('fees')} /></label>
        <label>Current value (you enter this)<input type="number" inputMode="decimal" step="0.01" min="0" required value={f.currentValue} onChange={set('currentValue')} /></label>
        <label>Purchase date<input type="date" required value={f.buyDate} onChange={set('buyDate')} /></label>
        <label>Notes<input maxLength={300} value={f.notes} onChange={set('notes')} /></label>
        <button className="primary" disabled={busy}>{busy ? 'Saving…' : 'Save'}</button>
      </form>
    </Modal>
  );
}

function ValueForm({ item, onSaved, onClose }) {
  const [v, setV] = useState(String(item.currentValue));
  const [error, setError] = useState(null);
  const submit = async (e) => {
    e.preventDefault();
    try { await api.post(`/investments/${item.id}/value`, { currentValue: v }); onSaved(); } catch (err) { setError(err); }
  };
  return (
    <Modal title={`Update value: ${item.name}`} onClose={onClose}>
      <form className="form" onSubmit={submit}>
        <ErrorMsg error={error} />
        <small className="muted">Last updated {fmtDate(item.valueUpdatedAt)}. Enter the value you see in your own statement or app.</small>
        <label>Current value<input type="number" inputMode="decimal" step="0.01" min="0" required value={v} onChange={(e) => setV(e.target.value)} autoFocus /></label>
        <button className="primary">Save value</button>
      </form>
    </Modal>
  );
}

export default function Investments() {
  const { user } = useAuth();
  const c = user.currency;
  const narrow = useNarrow();
  const [data, setData] = useState(null);
  const [platforms, setPlatforms] = useState([]);
  const [error, setError] = useState(null);
  const [editing, setEditing] = useState(null);
  const [valuing, setValuing] = useState(null);
  const [view, setView] = useState('type');
  const load = useCallback(() => {
    api.get('/investments').then(setData).catch(setError);
    api.get('/platforms').then((r) => setPlatforms(r.items)).catch(() => {});
  }, []);
  useEffect(load, [load]);
  const remove = async (id) => {
    if (!window.confirm('Delete this investment?')) return;
    try { await api.del(`/investments/${id}`); load(); } catch (e) { setError(e); }
  };
  if (!data) return <>{error ? <ErrorMsg error={error} /> : <Loading />}</>;
  const t = data.totals;
  const slices = view === 'type' ? data.allocation.map((a) => ({ name: label(a.type), value: a.current })) : data.byPlatform.map((g) => ({ name: g.label, value: g.current }));
  return (
    <>
      <div className="page-head"><h2>Investments</h2><button className="primary" onClick={() => setEditing({})}>+ Add</button></div>
      <Note>{data.disclaimer} Gain or loss is current value minus amount invested plus fees. This is a record of your own figures, not advice.</Note>
      <ErrorMsg error={error} />
      <div className="grid stats">
        <Stat title="Invested (incl. fees)" value={money(t.invested, c)} />
        <Stat title="Current value (entered by you)" value={money(t.current, c)} />
        <Stat title="Gain / loss" value={money(t.gain, c)} tone={t.gain >= 0 ? 'pos' : 'neg'} sub={`${t.gainPercent}%`} />
      </div>
      <div className="grid two">
        <div className="card">
          <div className="row between"><h3>Allocation</h3>
            <select value={view} onChange={(e) => setView(e.target.value)} aria-label="Group allocation by" className="inline-select"><option value="type">By type</option><option value="platform">By platform</option></select>
          </div>
          {slices.length === 0 ? <Empty>No investments yet.</Empty> : (
            <>
              <div className="chart small-chart">
                <ResponsiveContainer>
                  <PieChart>
                    <Pie data={slices} dataKey="value" nameKey="name" innerRadius={narrow ? 40 : 55} outerRadius={narrow ? 70 : 90} paddingAngle={2}>
                      {slices.map((_, i) => <Cell key={i} fill={COLORS[i % COLORS.length]} />)}
                    </Pie>
                    <Tooltip formatter={(v) => money(v, c)} contentStyle={{ background: 'var(--card)', border: '1px solid var(--border)' }} />
                  </PieChart>
                </ResponsiveContainer>
              </div>
              <ul className="list">{slices.map((s, i) => <li key={s.name}><span><span className="dot" style={{ background: COLORS[i % COLORS.length] }} />{s.name}</span><span>{money(s.value, c)}</span></li>)}</ul>
            </>
          )}
        </div>
        <div className="card table-wrap">
          <h3>Holdings</h3>
          {data.items.length === 0 ? <Empty>Add stocks, mutual funds, FDs, gold, crypto and more. Nothing here is fetched from a broker.</Empty> : (
            <table className="stack">
              <thead><tr><th>Name</th><th className="right">Invested</th><th className="right">Current</th><th className="right">Gain</th><th /></tr></thead>
              <tbody>
                {data.items.map((i) => (
                  <tr key={i.id}>
                    <td data-label="Name"><b>{i.name}</b><div className="muted small">{i.platformName || 'No platform'} · {label(i.type)} · bought {fmtDate(i.buyDate)}{i.quantity != null ? ` · ${i.quantity} units` : ''}</div>
                      <div className="muted small">Value entered {fmtDate(i.valueUpdatedAt)}</div></td>
                    <td data-label="Invested" className="right">{money(i.investedAmount + i.fees, c)}{i.fees > 0 && <div className="muted small">incl. {money(i.fees, c)} fees</div>}</td>
                    <td data-label="Current" className="right">{money(i.currentValue, c)}</td>
                    <td data-label="Gain" className={`right ${i.gain >= 0 ? 'pos' : 'neg'}`}>{money(i.gain, c)}<div className="small">{i.gainPercent}%</div></td>
                    <td className="actions">
                      <button className="icon" aria-label={`Update value of ${i.name}`} onClick={() => setValuing(i)}>↻ <span className="mob-text">Update value</span></button>
                      <button className="icon" aria-label={`Edit ${i.name}`} onClick={() => setEditing({ ...i, quantity: i.quantity ?? '', purchasePrice: i.purchasePrice ?? '', fees: i.fees ? String(i.fees) : '', platform: i.platform || '', investedAmount: String(i.investedAmount), currentValue: String(i.currentValue) })}>✏ <span className="mob-text">Edit</span></button>
                      <button className="icon" aria-label={`Delete ${i.name}`} onClick={() => remove(i.id)}>🗑 <span className="mob-text">Delete</span></button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>
      </div>
      {editing && <InvForm initial={editing.id ? editing : null} platforms={platforms} onClose={() => setEditing(null)} onSaved={() => { setEditing(null); load(); }} />}
      {valuing && <ValueForm item={valuing} onClose={() => setValuing(null)} onSaved={() => { setValuing(null); load(); }} />}
    </>
  );
}
