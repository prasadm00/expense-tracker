import { Routes, Route, Navigate, NavLink, Outlet, Link, useNavigate } from 'react-router-dom';
import { useEffect, useState, lazy, Suspense } from 'react';
import { useAuth } from './auth.jsx';
import Login from './pages/Login.jsx';
import Transactions from './pages/Transactions.jsx';
import Budgets from './pages/Budgets.jsx';
import Settings from './pages/Settings.jsx';
const Dashboard = lazy(() => import('./pages/Dashboard.jsx'));
const Investments = lazy(() => import('./pages/Investments.jsx'));
const Lent = lazy(() => import('./pages/Lent.jsx'));
const NetWorth = lazy(() => import('./pages/NetWorth.jsx'));
const Statistics = lazy(() => import('./pages/Statistics.jsx'));
const Reports = lazy(() => import('./pages/Reports.jsx'));
const Recurring = lazy(() => import('./pages/Recurring.jsx'));
const Admin = lazy(() => import('./pages/Admin.jsx'));

// Four main places stay in the bottom bar on phones. Everything else lives under "More".
const MAIN = [['/', 'Home', '📊'], ['/transactions', 'Transactions', '💸'], ['/lent', 'Lent', '🤝'], ['/investments', 'Invest', '📈']];
const MORE = [['/statistics', 'Statistics', '📉'], ['/budgets', 'Budgets', '🎯'], ['/reports', 'Reports', '🗓'], ['/networth', 'Net worth', '🏦'], ['/recurring', 'Recurring', '🔁'], ['/settings', 'Settings', '⚙']];

function More() {
  const { user, logout } = useAuth();
  const links = user.role === 'owner' ? [...MORE, ['/admin', 'Invites & users', '🔑']] : MORE;
  return (
    <>
      <div className="page-head"><h2>More</h2></div>
      <div className="card more-list">
        {links.map(([to, text, icon]) => <Link key={to} to={to}><span aria-hidden>{icon}</span> {text}</Link>)}
      </div>
      <button className="ghost wide" onClick={logout}>Log out</button>
    </>
  );
}

function Layout() {
  const { user, logout } = useAuth();
  const navigate = useNavigate();
  const [dark, setDark] = useState(() => localStorage.getItem('theme') === 'dark');
  useEffect(() => {
    document.documentElement.dataset.theme = dark ? 'dark' : 'light';
    localStorage.setItem('theme', dark ? 'dark' : 'light'); // only a display preference is kept in the browser
  }, [dark]);
  const side = user.role === 'owner' ? [...MAIN, ...MORE, ['/admin', 'Invites & users', '🔑']] : [...MAIN, ...MORE];
  const item = ([to, text, icon]) => <NavLink key={to} to={to} end={to === '/'}><span aria-hidden>{icon}</span><span className="nav-text">{text}</span></NavLink>;
  return (
    <div className="shell">
      <aside className="sidebar">
        <div className="brand">💰 Expense Tracker</div>
        <nav aria-label="Main">
          <span className="desk-only nav-group">{side.map(item)}</span>
          <span className="mob-only nav-group">{MAIN.map(item)}<NavLink to="/more"><span aria-hidden>☰</span><span className="nav-text">More</span></NavLink></span>
        </nav>
        <div className="side-foot">
          <div className="muted">Signed in as <b>{user.name || user.username}</b></div>
          <div className="row">
            <button className="ghost" onClick={() => setDark(!dark)}>{dark ? '☀ Light' : '🌙 Dark'}</button>
            <button className="ghost" onClick={logout}>Log out</button>
          </div>
        </div>
      </aside>
      <main className="content"><Suspense fallback={<div className="muted">Loading…</div>}><Outlet /></Suspense></main>
      <button className="fab" aria-label="Add transaction" onClick={() => navigate('/transactions?add=1')}>＋</button>
    </div>
  );
}

export default function App() {
  const { user, loading } = useAuth();
  if (loading) return <div className="splash">Loading… (a sleeping server can take up to a minute to wake up)</div>;
  if (!user) return <Routes><Route path="*" element={<Login />} /></Routes>;
  return (
    <Routes>
      <Route element={<Layout />}>
        <Route index element={<Dashboard />} />
        <Route path="transactions" element={<Transactions />} />
        <Route path="lent" element={<Lent />} />
        <Route path="investments" element={<Investments />} />
        <Route path="budgets" element={<Budgets />} />
        <Route path="statistics" element={<Statistics />} />
        <Route path="reports" element={<Reports />} />
        <Route path="networth" element={<NetWorth />} />
        <Route path="recurring" element={<Recurring />} />
        <Route path="settings" element={<Settings />} />
        <Route path="more" element={<More />} />
        {user.role === 'owner' && <Route path="admin" element={<Admin />} />}
        <Route path="*" element={<Navigate to="/" replace />} />
      </Route>
    </Routes>
  );
}
