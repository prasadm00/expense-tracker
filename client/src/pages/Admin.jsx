import { useCallback, useEffect, useState } from 'react';
import { api } from '../api.js';
import { fmtDate } from '../format.js';
import { ErrorMsg, Loading, Badge, Empty, Note } from '../components/ui.jsx';

const TONE = { active: 'ok', used: '', expired: 'warn', revoked: 'bad' };

export default function Admin() {
  const [invites, setInvites] = useState(null);
  const [users, setUsers] = useState(null);
  const [error, setError] = useState(null);
  const [form, setForm] = useState({ label: '', expiresInDays: 7, maxUses: 1 });
  const [fresh, setFresh] = useState(null);
  const [copied, setCopied] = useState(false);
  const load = useCallback(() => {
    api.get('/admin/invites').then((r) => setInvites(r.items)).catch(setError);
    api.get('/admin/users').then((r) => setUsers(r.items)).catch(setError);
  }, []);
  useEffect(load, [load]);
  const create = async (e) => {
    e.preventDefault(); setError(null); setCopied(false);
    try { const r = await api.post('/admin/invites', form); setFresh(r.code); setForm({ ...form, label: '' }); load(); } catch (err) { setError(err); }
  };
  const act = async (fn) => { setError(null); try { await fn(); load(); } catch (e) { setError(e); } };
  const copy = async () => { try { await navigator.clipboard.writeText(fresh); setCopied(true); } catch { /* user can copy by hand */ } };
  return (
    <>
      <div className="page-head"><h2>Invites and users</h2></div>
      <Note>An invitation code is only for creating an account. New users type it once on the sign-up form and never again to sign in. Codes are shown once, here, and only a hash is stored.</Note>
      <ErrorMsg error={error} />
      <form className="card form" onSubmit={create}>
        <h3>Create an invitation code</h3>
        <label>Label (who is it for?)<input value={form.label} maxLength={60} onChange={(e) => setForm({ ...form, label: e.target.value })} /></label>
        <div className="row wrap">
          <label>Valid for (days)<input type="number" min="1" max="90" value={form.expiresInDays} onChange={(e) => setForm({ ...form, expiresInDays: e.target.value })} /></label>
          <label>Number of uses<input type="number" min="1" max="10" value={form.maxUses} onChange={(e) => setForm({ ...form, maxUses: e.target.value })} /></label>
        </div>
        <button className="primary">Create code</button>
      </form>
      {fresh && (
        <div className="card note-strong" role="status">
          <b>Copy this code now. It will not be shown again.</b>
          <code className="code">{fresh}</code>
          <div className="row"><button className="ghost" onClick={copy}>{copied ? 'Copied' : 'Copy'}</button><button className="ghost" onClick={() => setFresh(null)}>I have saved it</button></div>
        </div>
      )}
      <div className="card">
        <h3>Invitation codes</h3>
        {!invites ? <Loading /> : invites.length === 0 ? <Empty>No codes yet.</Empty> : (
          <ul className="list">
            {invites.map((i) => (
              <li key={i.id}>
                <div><b>…{i.hint}</b> {i.label && `· ${i.label}`} <Badge tone={TONE[i.status]}>{i.status}</Badge>
                  <div className="muted small">Used {i.uses}/{i.maxUses} · expires {fmtDate(i.expiresAt)}</div></div>
                {i.status === 'active' && <button className="ghost" onClick={() => window.confirm('Revoke this code?') && act(() => api.post(`/admin/invites/${i.id}/revoke`))}>Revoke</button>}
              </li>
            ))}
          </ul>
        )}
      </div>
      <div className="card">
        <h3>Users</h3>
        <p className="muted small">You can see account details only, never anyone's financial records.</p>
        {!users ? <Loading /> : (
          <ul className="list">
            {users.map((u) => (
              <li key={u.id}>
                <div><b>{u.username}</b> {u.name && `(${u.name})`} <Badge>{u.role}</Badge> {u.disabled && <Badge tone="bad">Disabled</Badge>}
                  <div className="muted small">Joined {fmtDate(u.createdAt)}</div></div>
                {u.role !== 'owner' && (u.disabled
                  ? <button className="ghost" onClick={() => act(() => api.post(`/admin/users/${u.id}/enable`))}>Enable</button>
                  : <button className="ghost danger-text" onClick={() => window.confirm(`Disable ${u.username}? They will be signed out.`) && act(() => api.post(`/admin/users/${u.id}/disable`))}>Disable</button>)}
              </li>
            ))}
          </ul>
        )}
      </div>
    </>
  );
}
