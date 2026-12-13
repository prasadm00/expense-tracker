import { useCallback, useEffect, useState } from 'react';
import { api } from '../api.js';
import { useAuth } from '../auth.jsx';
import { money, today, fmtDate, label } from '../format.js';
import { Modal, Stat, Empty, ErrorMsg, Loading, Badge, Note, Progress } from '../components/ui.jsx';

const TONE = { active: '', partially_repaid: 'warn', overdue: 'bad', repaid: 'ok' };
const TABS = [['open', 'Open'], ['overdue', 'Overdue'], ['partially_repaid', 'Partly repaid'], ['repaid', 'Repaid'], ['archived', 'Archived']];

function LoanForm({ initial, onSaved, onClose }) {
  const [f, setF] = useState(initial || { person: '', contact: '', principal: '', dateLent: today(), reason: '', notes: '', expectedDate: '', interestRate: '', interestAmount: '' });
  const [error, setError] = useState(null);
  const [busy, setBusy] = useState(false);
  const set = (k) => (e) => setF({ ...f, [k]: e.target.value });
  const submit = async (e) => {
    e.preventDefault(); setBusy(true); setError(null);
    try {
      const body = { person: f.person, contact: f.contact, principal: f.principal, dateLent: f.dateLent, reason: f.reason, notes: f.notes, expectedDate: f.expectedDate, interestRate: f.interestRate, interestAmount: f.interestAmount };
      if (initial?.id) await api.put(`/loans/${initial.id}`, body); else await api.post('/loans', body);
      onSaved();
    } catch (err) { setError(err); } finally { setBusy(false); }
  };
  return (
    <Modal title={initial?.id ? 'Edit loan' : 'Lend money'} onClose={onClose}>
      <form className="form" onSubmit={submit}>
        <ErrorMsg error={error} />
        <label>Person's name<input required maxLength={80} value={f.person} onChange={set('person')} autoFocus /></label>
        <label>Contact (optional)<input maxLength={120} value={f.contact} onChange={set('contact')} placeholder="Phone or email" /></label>
        <label>Amount lent<input type="number" inputMode="decimal" step="0.01" min="0.01" required value={f.principal} onChange={set('principal')} /></label>
        <label>Date lent<input type="date" required value={f.dateLent} onChange={set('dateLent')} /></label>
        <label>Expected repayment date (optional)<input type="date" min={f.dateLent} value={f.expectedDate} onChange={set('expectedDate')} /></label>
        <label>Reason<input maxLength={200} value={f.reason} onChange={set('reason')} /></label>
        <label>Interest amount (optional)<input type="number" inputMode="decimal" step="0.01" min="0" value={f.interestAmount} onChange={set('interestAmount')} /></label>
        <label>Or interest rate % per year (optional)<input type="number" inputMode="decimal" step="0.01" min="0" value={f.interestRate} onChange={set('interestRate')} /></label>
        <small className="muted">With a rate and an expected date, simple interest up to that date is added to the amount due. An interest amount you type overrides the rate.</small>
        <label>Notes<input maxLength={500} value={f.notes} onChange={set('notes')} /></label>
        <button className="primary" disabled={busy}>{busy ? 'Saving…' : 'Save'}</button>
      </form>
    </Modal>
  );
}

function RepayForm({ loan, onSaved, onClose }) {
  const { user } = useAuth();
  const [f, setF] = useState({ amount: '', date: today(), note: '' });
  const [error, setError] = useState(null);
  const [busy, setBusy] = useState(false);
  const set = (k) => (e) => setF({ ...f, [k]: e.target.value });
  const submit = async (e) => {
    e.preventDefault(); setBusy(true); setError(null);
    try { await api.post(`/loans/${loan.id}/repayments`, f); onSaved(); } catch (err) { setError(err); } finally { setBusy(false); }
  };
  return (
    <Modal title={`Repayment from ${loan.person}`} onClose={onClose}>
      <form className="form" onSubmit={submit}>
        <ErrorMsg error={error} />
        <div className="muted">Outstanding: <b>{money(loan.outstanding, user.currency)}</b></div>
        <label>Amount received<input type="number" inputMode="decimal" step="0.01" min="0.01" max={loan.outstanding} required value={f.amount} onChange={set('amount')} autoFocus /></label>
        <label>Date<input type="date" required min={loan.dateLent} value={f.date} onChange={set('date')} /></label>
        <label>Note<input maxLength={200} value={f.note} onChange={set('note')} /></label>
        <button className="primary" disabled={busy}>{busy ? 'Saving…' : 'Record repayment'}</button>
      </form>
    </Modal>
  );
}

export default function Lent() {
  const { user } = useAuth();
  const c = user.currency;
  const [tab, setTab] = useState('open');
  const [data, setData] = useState(null);
  const [error, setError] = useState(null);
  const [editing, setEditing] = useState(null);
  const [repaying, setRepaying] = useState(null);
  const [openId, setOpenId] = useState(null);

  const load = useCallback(() => {
    const q = tab === 'archived' ? '?archived=true' : tab === 'open' ? '' : `?status=${tab}`;
    api.get(`/loans${q}`).then(setData).catch(setError);
  }, [tab]);
  useEffect(() => { setData(null); load(); }, [load]);

  const act = async (fn) => { setError(null); try { await fn(); load(); } catch (e) { setError(e); } };
  const t = data?.totals;
  const items = data && (tab === 'open' ? data.items.filter((l) => l.status !== 'repaid') : data.items);
  return (
    <>
      <div className="page-head"><h2>Lent money</h2><button className="primary" onClick={() => setEditing({})}>+ Lend</button></div>
      <Note>Money you lend is not recorded as an expense. It counts once, as an asset, using the outstanding balance, in your net worth. Repayments reduce that balance and are not income.</Note>
      <ErrorMsg error={error} />
      {t && (
        <div className="grid stats">
          <Stat title="Outstanding" value={money(t.outstanding, c)} sub={`${money(t.lent, c)} lent in total`} />
          <Stat title="Repaid so far" value={money(t.repaid, c)} tone="pos" />
          <Stat title="Overdue" value={String(t.overdue)} tone={t.overdue ? 'neg' : ''} sub={`${t.dueSoon} due within 30 days`} />
        </div>
      )}
      <div className="tabs" role="tablist">
        {TABS.map(([k, text]) => <button key={k} role="tab" aria-selected={tab === k} className={tab === k ? 'on' : ''} onClick={() => setTab(k)}>{text}</button>)}
      </div>
      {!data ? <Loading /> : items.length === 0 ? <div className="card"><Empty>{tab === 'open' ? 'No open loans. Tap + Lend to record one.' : 'Nothing here.'}</Empty></div> : items.map((l) => (
        <div key={l.id} className="card loan">
          <div className="row between wrap">
            <div><b>{l.person}</b> <Badge tone={TONE[l.status]}>{label(l.status)}</Badge>{l.archived && <Badge>Archived</Badge>}
              <div className="muted small">{l.reason || 'No reason noted'}{l.contact ? ` · ${l.contact}` : ''}</div></div>
            <div className="right"><strong>{money(l.outstanding, c)}</strong><div className="muted small">outstanding of {money(l.totalDue, c)}</div></div>
          </div>
          <Progress percent={l.totalDue ? Math.round((l.repaid / l.totalDue) * 100) : 0} />
          <div className="muted small">
            Lent {fmtDate(l.dateLent)}{l.expectedDate ? ` · due ${fmtDate(l.expectedDate)}${l.outstanding > 0 && l.daysToDue !== null ? (l.daysToDue < 0 ? ` (${-l.daysToDue} days late)` : ` (in ${l.daysToDue} days)`) : ''}` : ''}
            {l.interestAmount > 0 ? ` · includes ${money(l.interestAmount, c)} interest` : ''}
          </div>
          <div className="row wrap actions-row">
            {l.outstanding > 0 && <button className="ghost" onClick={() => setRepaying(l)}>+ Repayment</button>}
            {l.outstanding > 0 && <button className="ghost" onClick={() => window.confirm(`Record ${money(l.outstanding, c)} as received from ${l.person} today?`) && act(() => api.post(`/loans/${l.id}/mark-repaid`))}>Mark repaid</button>}
            <button className="ghost" onClick={() => setEditing({ ...l, principal: String(l.principal), expectedDate: l.expectedDate || '', interestRate: l.interestRate ?? '', interestAmount: l.interestAmount ? String(l.interestAmount) : '' })}>Edit</button>
            <button className="ghost" onClick={() => act(() => api.post(`/loans/${l.id}/archive`, { archived: !l.archived }))}>{l.archived ? 'Unarchive' : 'Archive'}</button>
            <button className="ghost" onClick={() => setOpenId(openId === l.id ? null : l.id)} aria-expanded={openId === l.id}>History ({l.repayments.length})</button>
            <button className="ghost danger-text" onClick={() => window.confirm(`Delete the loan to ${l.person} and its repayments permanently?`) && act(() => api.del(`/loans/${l.id}`))}>Delete</button>
          </div>
          {openId === l.id && (
            <ul className="list">
              {l.repayments.length === 0 ? <li className="muted">No repayments yet.</li> : l.repayments.map((r) => (
                <li key={r.id}>
                  <div>{fmtDate(r.date)}<div className="muted small">{r.note}</div></div>
                  <span><span className="pos">{money(r.amount, c)}</span>
                    <button className="icon" aria-label={`Remove repayment of ${money(r.amount, c)}`} onClick={() => window.confirm('Remove this repayment?') && act(() => api.del(`/loans/${l.id}/repayments/${r.id}`))}>🗑</button></span>
                </li>
              ))}
            </ul>
          )}
        </div>
      ))}
      {editing && <LoanForm initial={editing.id ? editing : null} onClose={() => setEditing(null)} onSaved={() => { setEditing(null); load(); }} />}
      {repaying && <RepayForm loan={repaying} onClose={() => setRepaying(null)} onSaved={() => { setRepaying(null); load(); }} />}
    </>
  );
}
