import { useCallback, useEffect, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { api, qs } from '../api.js';
import { useAuth } from '../auth.jsx';
import { money, thisMonth, today, label, fmtDate } from '../format.js';
import { Modal, MonthPicker, Empty, ErrorMsg, Loading, Badge } from '../components/ui.jsx';

function TxForm({ initial, onSaved, onClose }) {
  const { meta } = useAuth();
  const [f, setF] = useState(initial || { type: 'expense', amount: '', category: meta.expenseCategories[0], date: today(), note: '', paymentMethod: 'upi' });
  const [error, setError] = useState(null);
  const [busy, setBusy] = useState(false);
  const cats = f.type === 'income' ? meta.incomeCategories : meta.expenseCategories;
  const set = (k) => (e) => setF({ ...f, [k]: e.target.value });
  const setType = (type) => setF({ ...f, type, category: (type === 'income' ? meta.incomeCategories : meta.expenseCategories)[0] });
  const submit = async (e) => {
    e.preventDefault();
    setBusy(true); setError(null);
    try {
      const body = { type: f.type, amount: f.amount, category: f.category, date: f.date, note: f.note, paymentMethod: f.paymentMethod };
      if (initial?.id) await api.put(`/transactions/${initial.id}`, body); else await api.post('/transactions', body);
      onSaved(); // only after the server (and database) confirmed the save
    } catch (err) { setError(err); } finally { setBusy(false); }
  };
  return (
    <Modal title={initial?.id ? 'Edit transaction' : 'Add transaction'} onClose={onClose}>
      <form onSubmit={submit} className="form">
        <ErrorMsg error={error} />
        <div className="seg" role="group" aria-label="Type">
          <button type="button" aria-pressed={f.type === 'expense'} className={f.type === 'expense' ? 'on' : ''} onClick={() => setType('expense')}>Expense</button>
          <button type="button" aria-pressed={f.type === 'income'} className={f.type === 'income' ? 'on' : ''} onClick={() => setType('income')}>Income</button>
        </div>
        <label>Amount<input type="number" inputMode="decimal" step="0.01" min="0.01" required value={f.amount} onChange={set('amount')} autoFocus /></label>
        <label>Category<select value={f.category} onChange={set('category')}>{cats.map((c) => <option key={c}>{c}</option>)}</select></label>
        <label>Date<input type="date" required value={f.date} onChange={set('date')} /></label>
        <label>Account / payment method<select value={f.paymentMethod} onChange={set('paymentMethod')}>{meta.paymentMethods.map((p) => <option key={p} value={p}>{label(p)}</option>)}</select></label>
        <label>Description / note<input value={f.note} maxLength={200} onChange={set('note')} /></label>
        <button className="primary" disabled={busy}>{busy ? 'Saving…' : 'Save'}</button>
      </form>
    </Modal>
  );
}

function ImportModal({ onClose, onDone }) {
  const [csv, setCsv] = useState('');
  const [fileName, setFileName] = useState('');
  const [preview, setPreview] = useState(null);
  const [skipDup, setSkipDup] = useState(true);
  const [result, setResult] = useState(null);
  const [error, setError] = useState(null);
  const [busy, setBusy] = useState(false);
  const pick = async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setError(null); setPreview(null); setResult(null); setFileName(file.name);
    if (file.size > 900_000) { setError(new Error('File is too large. Keep it under 900 KB (about 2000 rows).')); return; }
    const text = await file.text();
    setCsv(text);
    setBusy(true);
    try { setPreview(await api.post('/transactions/import/preview', { csv: text })); } catch (err) { setError(err); } finally { setBusy(false); }
  };
  const commit = async () => {
    setBusy(true); setError(null);
    try { setResult(await api.post('/transactions/import/commit', { csv, skipDuplicates: skipDup })); } catch (err) { setError(err); } finally { setBusy(false); }
  };
  const s = preview?.summary;
  return (
    <Modal title="Import transactions from CSV" onClose={result ? onDone : onClose}>
      <div className="form">
        <p className="muted small">Columns: Date, Type, Category, Amount, Payment Method, Note. Dates as YYYY-MM-DD or DD/MM/YYYY. Nothing is saved until you confirm the preview. Files from this app's CSV export work as they are.</p>
        <ErrorMsg error={error} />
        {!result && <label>CSV file<input type="file" accept=".csv,text/csv" onChange={pick} /></label>}
        {busy && <Loading />}
        {s && !result && (
          <>
            <div role="status"><b>{fileName}</b>: {s.valid} valid, {s.invalid} with errors, {s.duplicates} possible duplicate{s.duplicates === 1 ? '' : 's'} (of {s.total} rows)</div>
            <div className="table-wrap preview">
              <table className="stack">
                <thead><tr><th>Row</th><th>Date</th><th>Type</th><th>Category</th><th className="right">Amount</th><th>Status</th></tr></thead>
                <tbody>
                  {preview.rows.map((r) => (
                    <tr key={r.line}>
                      <td data-label="Row">{r.line}</td><td data-label="Date">{fmtDate(r.date)}</td><td data-label="Type">{r.type}</td><td data-label="Category">{r.category}</td>
                      <td data-label="Amount" className="right">{r.amount}</td>
                      <td data-label="Status">{r.errors.length ? <span className="neg small">{r.errors.join('; ')}</span> : r.duplicate ? <Badge tone="warn">Duplicate</Badge> : <Badge tone="ok">OK</Badge>}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            {s.total > preview.rows.length && <small className="muted">Showing the first {preview.rows.length} rows. All rows are checked when you import.</small>}
            <label className="check"><input type="checkbox" checked={skipDup} onChange={(e) => setSkipDup(e.target.checked)} /> Skip possible duplicates</label>
            <button className="primary" disabled={busy || s.valid === 0} onClick={commit}>Import {skipDup ? s.valid - s.duplicates : s.valid} transaction(s)</button>
          </>
        )}
        {result && (
          <>
            <div className="pos" role="status">Imported {result.imported}. Skipped {result.skippedInvalid} invalid and {result.skippedDuplicates} duplicate rows.</div>
            <button className="primary" onClick={onDone}>Done</button>
          </>
        )}
      </div>
    </Modal>
  );
}

export default function Transactions() {
  const { user, meta } = useAuth();
  const c = user.currency;
  const [sp, setSp] = useSearchParams();
  const [mode, setMode] = useState(sp.get('from') || sp.get('to') ? 'range' : sp.get('all') ? 'all' : 'month');
  const [month, setMonth] = useState(sp.get('month') || thisMonth());
  const [from, setFrom] = useState(sp.get('from') || '');
  const [to, setTo] = useState(sp.get('to') || '');
  const [type, setType] = useState(sp.get('type') || '');
  const [category, setCategory] = useState(sp.get('category') || '');
  const [q, setQ] = useState('');
  const [page, setPage] = useState(1);
  const [data, setData] = useState(null);
  const [error, setError] = useState(null);
  const [editing, setEditing] = useState(sp.get('add') ? {} : null);
  const [importing, setImporting] = useState(false);

  const params = { month: mode === 'month' ? month : '', from: mode === 'range' ? from : '', to: mode === 'range' ? to : '', type, category, q };
  const load = useCallback(() => {
    setError(null);
    api.get(`/transactions${qs({ ...params, page, limit: 20 })}`).then(setData).catch(setError);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [mode, month, from, to, type, category, q, page]);
  useEffect(() => { const t = setTimeout(load, q ? 300 : 0); return () => clearTimeout(t); }, [load, q]);
  useEffect(() => { setPage(1); }, [mode, month, from, to, type, category, q]);
  useEffect(() => { if (sp.get('add')) setSp({}, { replace: true }); }, []); // eslint-disable-line react-hooks/exhaustive-deps

  const remove = async (id) => {
    if (!window.confirm('Delete this transaction?')) return;
    try { await api.del(`/transactions/${id}`); load(); } catch (e) { setError(e); }
  };
  const exportCsv = async () => {
    try {
      const blob = await api.blob(`/transactions/export${qs(params)}`);
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url; a.download = 'transactions.csv'; a.click();
      URL.revokeObjectURL(url);
    } catch (e) { setError(e); }
  };
  const cats = type === 'income' ? meta.incomeCategories : type === 'expense' ? meta.expenseCategories : [...new Set([...meta.expenseCategories, ...meta.incomeCategories])];
  return (
    <>
      <div className="page-head">
        <h2>Transactions</h2>
        <div className="row wrap">
          <button className="ghost" onClick={() => setImporting(true)}>⬆ Import</button>
          <button className="ghost" onClick={exportCsv}>⬇ Export</button>
          <button className="primary" onClick={() => setEditing({})}>+ Add</button>
        </div>
      </div>
      <div className="card filters">
        <label>Period
          <select value={mode} onChange={(e) => setMode(e.target.value)}>
            <option value="month">Month</option><option value="range">Date range</option><option value="all">All time</option>
          </select>
        </label>
        {mode === 'month' && <MonthPicker value={month} onChange={setMonth} />}
        {mode === 'range' && (
          <>
            <label>From<input type="date" value={from} onChange={(e) => setFrom(e.target.value)} /></label>
            <label>To<input type="date" value={to} min={from} onChange={(e) => setTo(e.target.value)} /></label>
          </>
        )}
        <label>Type
          <select value={type} onChange={(e) => { setType(e.target.value); setCategory(''); }}>
            <option value="">All types</option><option value="income">Income</option><option value="expense">Expense</option>
          </select>
        </label>
        <label>Category
          <select value={category} onChange={(e) => setCategory(e.target.value)}>
            <option value="">All categories</option>
            {cats.map((x) => <option key={x}>{x}</option>)}
          </select>
        </label>
        <label>Search<input type="search" placeholder="Search notes or category" value={q} onChange={(e) => setQ(e.target.value)} /></label>
      </div>
      <ErrorMsg error={error} />
      {!data ? <Loading /> : (
        <>
          <div className="grid stats">
            <div className="card stat"><span className="muted">Income</span><strong className="pos">{money(data.totals.income, c)}</strong></div>
            <div className="card stat"><span className="muted">Expenses</span><strong className="neg">{money(data.totals.expense, c)}</strong></div>
            <div className="card stat"><span className="muted">Net</span><strong className={data.totals.income - data.totals.expense >= 0 ? 'pos' : 'neg'}>{money(Math.round((data.totals.income - data.totals.expense) * 100) / 100, c)}</strong></div>
          </div>
          <div className="card table-wrap">
            {data.items.length === 0 ? <Empty>No transactions match. Try another period or filter, or tap + Add.</Empty> : (
              <table className="stack">
                <thead><tr><th>Date</th><th>Category</th><th>Note</th><th>Method</th><th className="right">Amount</th><th /></tr></thead>
                <tbody>
                  {data.items.map((t) => (
                    <tr key={t.id}>
                      <td data-label="Date">{fmtDate(t.date)}</td>
                      <td data-label="Category">{t.category} {t.recurring && <Badge>Recurring</Badge>}</td>
                      <td data-label="Note" className="muted">{t.note || '—'}</td>
                      <td data-label="Method">{label(t.paymentMethod)}</td>
                      <td data-label="Amount" className={`right ${t.type === 'income' ? 'pos' : 'neg'}`}>{t.type === 'income' ? '+' : '−'}{money(t.amount, c)}</td>
                      <td className="actions">
                        <button className="icon" aria-label={`Edit ${t.category} ${fmtDate(t.date)}`} onClick={() => setEditing({ ...t, amount: String(t.amount) })}>✏ <span className="mob-text">Edit</span></button>
                        <button className="icon" aria-label={`Delete ${t.category} ${fmtDate(t.date)}`} onClick={() => remove(t.id)}>🗑 <span className="mob-text">Delete</span></button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </div>
          {data.pages > 1 && (
            <div className="row center">
              <button className="ghost" disabled={page <= 1} onClick={() => setPage(page - 1)}>‹ Prev</button>
              <span className="muted">Page {data.page} of {data.pages}</span>
              <button className="ghost" disabled={page >= data.pages} onClick={() => setPage(page + 1)}>Next ›</button>
            </div>
          )}
        </>
      )}
      {editing && <TxForm initial={editing.id ? editing : null} onClose={() => setEditing(null)} onSaved={() => { setEditing(null); load(); }} />}
      {importing && <ImportModal onClose={() => setImporting(false)} onDone={() => { setImporting(false); load(); }} />}
    </>
  );
}
