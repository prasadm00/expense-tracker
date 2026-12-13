import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { monthLabel, shiftMonth, thisMonth } from '../format.js';

export function Modal({ title, onClose, children }) {
  useEffect(() => {
    const onKey = (e) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);
  return (
    <div className="overlay" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div className="modal" role="dialog" aria-modal="true" aria-label={title}>
        <div className="modal-head"><h3>{title}</h3><button className="icon" aria-label="Close" onClick={onClose}>✕</button></div>
        {children}
      </div>
    </div>
  );
}

export function MonthPicker({ value, onChange }) {
  return (
    <div className="month-picker">
      <button className="icon" aria-label="Previous month" onClick={() => onChange(shiftMonth(value, -1))}>‹</button>
      <input type="month" value={value} max={shiftMonth(thisMonth(), 12)} onChange={(e) => e.target.value && onChange(e.target.value)} aria-label={monthLabel(value)} />
      <button className="icon" aria-label="Next month" onClick={() => onChange(shiftMonth(value, 1))}>›</button>
    </div>
  );
}

export const Stat = ({ title, value, tone, sub }) => (
  <div className="card stat">
    <span className="muted">{title}</span>
    <strong className={tone}>{value}</strong>
    {sub && <small className="muted">{sub}</small>}
  </div>
);

export const Empty = ({ children }) => <div className="empty">{children}</div>;
export const ErrorMsg = ({ error }) => (error ? <div className="alert" role="alert">{error.message || String(error)}</div> : null);

export function Progress({ percent }) {
  const tone = percent >= 100 ? 'over' : percent >= 80 ? 'warn' : '';
  return <div className="progress"><div className={tone} style={{ width: `${Math.min(percent, 100)}%` }} /></div>;
}
export const Badge = ({ tone = '', children }) => <span className={`badge ${tone}`}>{children}</span>;
export const Loading = () => <div className="muted" role="status">Loading…</div>;
export const Note = ({ children }) => <div className="note" role="note">{children}</div>;
export function useNarrow(width = 560) {
  const get = () => (typeof window !== 'undefined' ? window.innerWidth <= width : false);
  const [narrow, setNarrow] = useState(get);
  useEffect(() => {
    const on = () => setNarrow(get());
    window.addEventListener('resize', on);
    return () => window.removeEventListener('resize', on);
  });
  return narrow;
}
// Stat that links to the records behind the number.
export const StatLink = ({ to, ...props }) => <Link to={to} className="stat-link" aria-label={`${props.title}: ${props.value}. Show details`}><Stat {...props} /></Link>;
