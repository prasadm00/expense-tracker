import { useCallback, useEffect, useState } from 'react';
import { api } from '../api.js';
import { useAuth } from '../auth.jsx';
import { ErrorMsg, Badge, Empty, Note } from '../components/ui.jsx';

function Categories() {
  const { meta, reloadMeta } = useAuth();
  const [type, setType] = useState('expense');
  const [name, setName] = useState('');
  const [error, setError] = useState(null);
  const custom = meta.customCategories.filter((c) => c.type === type);
  const act = async (fn) => { setError(null); try { await fn(); await reloadMeta(); } catch (e) { setError(e); } };
  const rename = (c) => {
    const next = window.prompt('New name', c.name);
    if (next && next.trim() && next.trim() !== c.name) act(() => api.put(`/categories/${c.id}`, { name: next.trim() }));
  };
  const remove = async (c) => {
    setError(null);
    try {
      await api.del(`/categories/${c.id}`);
      await reloadMeta();
    } catch (e) {
      if (e.status !== 409) { setError(e); return; }
      const others = (c.type === 'income' ? meta.incomeCategories : meta.expenseCategories).filter((x) => x !== c.name);
      const to = window.prompt(`${e.message}\n\nType the exact name of the category to move them to:\n${others.join(', ')}`);
      if (to) act(() => api.del(`/categories/${c.id}?reassignTo=${encodeURIComponent(to.trim())}`));
    }
  };
  return (
    <section className="card form" aria-labelledby="cat-h">
      <h3 id="cat-h">Categories</h3>
      <ErrorMsg error={error} />
      <div className="seg" role="group" aria-label="Category type">
        {['expense', 'income'].map((t) => <button key={t} type="button" aria-pressed={type === t} className={type === t ? 'on' : ''} onClick={() => setType(t)}>{t === 'expense' ? 'Expense' : 'Income'}</button>)}
      </div>
      <form className="row" onSubmit={(e) => { e.preventDefault(); act(async () => { await api.post('/categories', { type, name }); setName(''); }); }}>
        <input value={name} maxLength={40} required placeholder="New category name" aria-label="New category name" onChange={(e) => setName(e.target.value)} />
        <button className="primary">Add</button>
      </form>
      {custom.length === 0 ? <Empty>No custom {type} categories. The built-in ones are always available.</Empty> : (
        <ul className="list">
          {custom.map((c) => (
            <li key={c.id}><span>{c.name}</span>
              <span><button className="icon" onClick={() => rename(c)}>Rename</button><button className="icon" onClick={() => remove(c)}>Remove</button></span></li>
          ))}
        </ul>
      )}
    </section>
  );
}

function Platforms() {
  const [items, setItems] = useState(null);
  const [name, setName] = useState('');
  const [error, setError] = useState(null);
  const load = useCallback(() => { api.get('/platforms').then((r) => setItems(r.items)).catch(setError); }, []);
  useEffect(load, [load]);
  const act = async (fn) => { setError(null); try { await fn(); load(); } catch (e) { setError(e); } };
  const rename = (p) => {
    const next = window.prompt('Platform name', p.name);
    if (next && next.trim() && next.trim() !== p.name) act(() => api.put(`/platforms/${p.id}`, { name: next.trim() }));
  };
  const remove = async (p) => {
    setError(null);
    try {
      if (p.investments === 0) { if (window.confirm(`Remove "${p.name}"?`)) await api.del(`/platforms/${p.id}`); load(); return; }
      const targets = items.filter((x) => x.id !== p.id && !x.archived);
      const hint = targets.length ? `Type the name of another platform to move them to, or "none" to leave them without a platform.\nAvailable: ${targets.map((t) => t.name).join(', ')}\n\nTo keep the history instead, cancel and use Archive.` : 'Type "none" to leave them without a platform, or cancel and use Archive to keep the history.';
      const answer = window.prompt(`"${p.name}" still has ${p.investments} investment(s).\n\n${hint}`);
      if (!answer) return;
      const target = answer.trim().toLowerCase() === 'none' ? 'none' : targets.find((t) => t.name.toLowerCase() === answer.trim().toLowerCase())?.id;
      if (!target) { setError(new Error('No active platform with that name')); return; }
      await api.del(`/platforms/${p.id}?reassignTo=${target}`);
      load();
    } catch (e) { setError(e); }
  };
  return (
    <section className="card form" aria-labelledby="plat-h">
      <h3 id="plat-h">Investment platforms</h3>
      <p className="muted small">Add the apps or brokers where you hold investments, with any name you like. This app does not connect to them. You enter values yourself.</p>
      <ErrorMsg error={error} />
      <form className="row" onSubmit={(e) => { e.preventDefault(); act(async () => { await api.post('/platforms', { name }); setName(''); }); }}>
        <input value={name} maxLength={60} required placeholder="Platform name" aria-label="New platform name" onChange={(e) => setName(e.target.value)} />
        <button className="primary">Add</button>
      </form>
      {!items ? null : items.length === 0 ? <Empty>No platforms yet.</Empty> : (
        <ul className="list">
          {items.map((p) => (
            <li key={p.id}>
              <span>{p.name} {p.archived && <Badge>Archived</Badge>} <span className="muted small">{p.investments} investment(s)</span></span>
              <span className="row wrap">
                <button className="icon" onClick={() => rename(p)}>Rename</button>
                <button className="icon" onClick={() => act(() => api.put(`/platforms/${p.id}`, { archived: !p.archived }))}>{p.archived ? 'Restore' : 'Archive'}</button>
                <button className="icon" onClick={() => remove(p)}>Remove</button>
              </span>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

export default function Settings() {
  const { user, meta, setUser, clear, logout } = useAuth();
  const [profile, setProfile] = useState({ name: user.name, currency: user.currency });
  const [pw, setPw] = useState({ currentPassword: '', newPassword: '' });
  const [delPw, setDelPw] = useState('');
  const [msg, setMsg] = useState({});
  const [err, setErr] = useState({});
  const run = (key, fn) => async (e) => {
    e?.preventDefault();
    setErr((s) => ({ ...s, [key]: null })); setMsg((s) => ({ ...s, [key]: null }));
    try { const text = await fn(); if (text) setMsg((s) => ({ ...s, [key]: text })); } catch (x) { setErr((s) => ({ ...s, [key]: x })); }
  };
  const download = async () => {
    const blob = await api.blob('/auth/export');
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url; a.download = 'my-finance-data.json'; a.click();
    URL.revokeObjectURL(url);
  };
  return (
    <>
      <div className="page-head"><h2>Settings</h2></div>
      <form className="card form" onSubmit={run('profile', async () => {
        const r = await api.put('/auth/profile', profile); setUser(r.user); return 'Saved.';
      })}>
        <h3>Profile</h3>
        <ErrorMsg error={err.profile} />
        <label>User ID<input value={user.username} disabled /></label>
        <label>Name<input value={profile.name} maxLength={60} onChange={(e) => setProfile({ ...profile, name: e.target.value })} /></label>
        <label>Currency<select value={profile.currency} onChange={(e) => setProfile({ ...profile, currency: e.target.value })}>{meta.currencies.map((x) => <option key={x}>{x}</option>)}</select></label>
        <button className="primary">Save</button>{msg.profile && <span className="pos" role="status">{msg.profile}</span>}
      </form>
      <Categories />
      <Platforms />
      <form className="card form" onSubmit={run('pw', async () => {
        await api.put('/auth/password', pw); setPw({ currentPassword: '', newPassword: '' });
        return 'Password changed. Other devices were signed out.';
      })}>
        <h3>Change password</h3>
        <ErrorMsg error={err.pw} />
        <label>Current password<input type="password" autoComplete="current-password" required value={pw.currentPassword} onChange={(e) => setPw({ ...pw, currentPassword: e.target.value })} /></label>
        <label>New password<input type="password" autoComplete="new-password" required minLength={8} maxLength={72} value={pw.newPassword} onChange={(e) => setPw({ ...pw, newPassword: e.target.value })} /></label>
        <button className="primary">Change password</button>{msg.pw && <span className="pos" role="status">{msg.pw}</span>}
      </form>
      <div className="card form">
        <h3>Sessions</h3>
        <ErrorMsg error={err.all} />
        <button className="ghost" onClick={logout}>Log out</button>
        <button className="ghost" onClick={run('all', async () => { await api.post('/auth/logout-all'); clear(); })}>Sign out of all devices</button>
      </div>
      <div className="card form">
        <h3>Your data</h3>
        <p className="muted">Download everything stored for your account as a JSON file. Transactions can also be exported as CSV from the Transactions page.</p>
        <ErrorMsg error={err.dl} />
        <button className="ghost" onClick={run('dl', download)}>⬇ Download my data</button>
      </div>
      <form className="card form danger" onSubmit={run('del', async () => {
        if (!window.confirm('Permanently delete your account and all data? This cannot be undone.')) return;
        await api.del('/auth/account', { password: delPw }); clear();
      })}>
        <h3>Delete account</h3>
        <Note>Removes your account and all records permanently. Download your data first if you want a copy.</Note>
        <ErrorMsg error={err.del} />
        <label>Confirm with password<input type="password" autoComplete="current-password" required value={delPw} onChange={(e) => setDelPw(e.target.value)} /></label>
        <button className="danger-btn">Delete my account</button>
      </form>
    </>
  );
}
