'use client';

import { useEffect, useMemo, useState } from 'react';
import { csvCell, dayLimitMs, usd, type DetailRow, type ExpenseRow } from '@/lib/timeShared';

const WEEK_START = 1; // Monday, the same week as the timesheet
const dayStart = (ms: number) => { const d = new Date(ms); d.setHours(0, 0, 0, 0); return d.getTime(); };
const weekStart = (ms: number) => { const d = new Date(dayStart(ms)); d.setDate(d.getDate() - ((d.getDay() - WEEK_START + 7) % 7)); return d.getTime(); };
const add = (ms: number, days: number) => { const d = new Date(ms); d.setDate(d.getDate() + days); return d.getTime(); };
const monthStart = (ms: number, n = 0) => { const d = new Date(ms); return new Date(d.getFullYear(), d.getMonth() + n, 1).getTime(); };
const pad = (n: number) => String(n).padStart(2, '0');
const dateVal = (ms: number) => { const d = new Date(ms); return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`; };
const fmt = (ms: number, o: Intl.DateTimeFormatOptions) => new Date(ms).toLocaleDateString(undefined, o);
const h = (ms: number) => (ms / 3_600_000).toFixed(2);
const csv = csvCell;
const COLORS = ['#c8102e', '#ffd308', '#4ac0a0', '#3b9ba0', '#7c8cf8', '#f59e42', '#a78bfa', '#94a3b8'];
const NO_CLIENT = 'No client', NO_TASK = '- no task -';

type Preset = 'week' | 'month' | 'custom';
type Tab = 'dashboard' | 'timesheet';
type Slice = { name: string; ms: number };

/** Biggest eight, the rest folded into Other. */
function top(m: Map<string, number>): Slice[] {
  const all = [...m.entries()].map(([name, ms]) => ({ name, ms })).filter((s) => s.ms > 0).sort((a, b) => b.ms - a.ms);
  const rest = all.slice(7).reduce((s, x) => s + x.ms, 0);
  return all.length > 8 ? [...all.slice(0, 7), { name: 'Other', ms: rest }] : all;
}

function Donut({ title, data }: { title: string; data: Slice[] }) {
  const sum = data.reduce((s, x) => s + x.ms, 0);
  let off = 0;
  return (
    <div className="rp-donut">
      <h3>{title}</h3>
      {!sum ? <p className="muted">No hours in this range.</p> : (
        <div className="rp-donut-body">
          <svg viewBox="0 0 42 42" role="img" aria-label={`${title} distribution`}>
            {data.map((s, i) => { const p = (s.ms / sum) * 100; const el = <circle key={s.name} cx="21" cy="21" r="15.915" fill="none" stroke={COLORS[i % 8]} strokeWidth="6" strokeDasharray={`${p} ${100 - p}`} strokeDashoffset={25 - off} />; off += p; return el; })}
          </svg>
          <ul>{data.map((s, i) => <li key={s.name}><i style={{ background: COLORS[i % 8] }} />{s.name} <span className="muted">{h(s.ms)} H ({Math.round((s.ms / sum) * 100)}%)</span></li>)}</ul>
        </div>
      )}
    </div>
  );
}

export default function Reports({ rows, expenses, admin, projects, limits }: { rows: DetailRow[]; expenses: ExpenseRow[]; admin: boolean; projects: string[]; limits: Record<string, number> }) {
  const [ready, setReady] = useState(false); // dates are shown in the browser's own timezone, so they are drawn after the page loads
  const [now, setNow] = useState(() => Date.now());
  const [tab, setTab] = useState<Tab>('dashboard');
  const [preset, setPreset] = useState<Preset>('month');
  const [offset, setOffset] = useState(0);
  const [custom, setCustom] = useState({ from: '', to: '' });
  const [client, setClient] = useState('');
  const [who, setWho] = useState('');
  useEffect(() => { setReady(true); setNow(Date.now()); }, []);

  const { from, to, prevFrom, label } = useMemo(() => {
    const today = dayStart(now);
    let f: number, t: number, p: number;
    if (preset === 'week') { f = add(weekStart(now), 7 * offset); t = add(f, 7); p = add(f, -7); }
    else if (preset === 'month') { f = monthStart(now, offset); t = monthStart(now, offset + 1); p = monthStart(now, offset - 1); }
    else {
      f = custom.from ? dayStart(new Date(`${custom.from}T00:00`).getTime()) : add(today, -30);
      t = custom.to ? add(new Date(`${custom.to}T00:00`).getTime(), 1) : add(today, 1);
      p = f - (t - f);
    }
    const text = preset === 'month' ? fmt(f, { month: 'long', year: 'numeric' }) : `${fmt(f, { month: 'short', day: 'numeric' })} – ${fmt(t - 1, { month: 'short', day: 'numeric', year: 'numeric' })}`;
    return { from: f, to: t, prevFrom: p, label: text };
  }, [preset, offset, custom, now]);

  const clients = useMemo(() => [...new Set([...projects, ...rows.map((r) => r.project).filter(Boolean)])].sort((a, b) => a.localeCompare(b)), [projects, rows]);
  const people = useMemo(() => [...new Map(rows.map((r) => [r.userId, r.userName])).entries()].sort((a, b) => a[1].localeCompare(b[1])), [rows]);
  const len = (r: DetailRow) => (r.end ?? now) - r.start;
  const keep = (r: { project: string; userId: string }) => (!client || r.project === client) && (!who || r.userId === who);
  const inRange = (a: number, b: number) => rows.filter((r) => r.start >= a && r.start < b && keep(r));
  const cur = useMemo(() => inRange(from, to), [rows, from, to, client, who, now]); // eslint-disable-line react-hooks/exhaustive-deps
  const total = cur.reduce((s, r) => s + len(r), 0);
  const before = inRange(prevFrom, from).reduce((s, r) => s + len(r), 0);
  const change = before ? ((total - before) / before) * 100 : null;
  const spent = expenses.filter((x) => { const t = new Date(`${x.day}T12:00`).getTime(); return t >= from && t < to && keep(x); }).reduce((s, x) => s + x.cents, 0);

  // client -> task -> ms
  const tree = useMemo(() => {
    const m = new Map<string, Map<string, number>>();
    for (const r of cur) {
      const c = r.project || NO_CLIENT, t = r.taskName || NO_TASK;
      const tasks = m.get(c) ?? new Map<string, number>();
      tasks.set(t, (tasks.get(t) ?? 0) + len(r));
      m.set(c, tasks);
    }
    return [...m.entries()].map(([c, t]) => ({ c, t: [...t.entries()].sort((a, b) => b[1] - a[1]), ms: [...t.values()].reduce((s, x) => s + x, 0) })).sort((a, b) => b.ms - a.ms);
  }, [cur]); // eslint-disable-line react-hooks/exhaustive-deps
  const byTask = useMemo(() => { const m = new Map<string, number>(); tree.forEach((c) => c.t.forEach(([t, ms]) => m.set(t, (m.get(t) ?? 0) + ms))); return m; }, [tree]);

  // Timesheet: one column per day in the range
  const days = useMemo(() => { const out: number[] = []; for (let d = from; d < to && out.length < 62; d = add(d, 1)) out.push(d); return out; }, [from, to]);
  const sheet = useMemo(() => {
    const m = new Map<string, Map<string, Map<string, number[]>>>(); // user -> client -> task -> per day
    for (const r of cur) {
      const idx = days.findIndex((d) => d === dayStart(r.start));
      if (idx < 0) continue;
      const u = m.get(admin ? r.userId : 'me') ?? new Map(); const c = u.get(r.project || NO_CLIENT) ?? new Map();
      const cells = c.get(r.taskName || NO_TASK) ?? days.map(() => 0);
      cells[idx] += len(r); c.set(r.taskName || NO_TASK, cells); u.set(r.project || NO_CLIENT, c); m.set(admin ? r.userId : 'me', u);
    }
    return m;
  }, [cur, days, admin]); // eslint-disable-line react-hooks/exhaustive-deps
  const nameOf = new Map(rows.map((r) => [r.userId, r.userName]));
  const dayCap = (u: string) => dayLimitMs(u === 'me' ? Object.values(limits)[0] ?? 0 : limits[u] ?? 0);
  const sum = (cells: number[]) => cells.reduce((s, x) => s + x, 0);
  const addCells = (a: number[], b: number[]) => a.map((x, i) => x + b[i]);
  const zero = () => days.map(() => 0);

  const download = () => {
    const lines = tab === 'dashboard'
      ? [['Client', 'Task', 'Hours'], ...tree.flatMap((c) => [[c.c, '', h(c.ms)], ...c.t.map(([t, ms]) => [c.c, t, h(ms)])])]
      : [['User', 'Client', 'Task', 'Total', ...days.map((d) => dateVal(d))], ...[...sheet].flatMap(([u, cs]) => [...cs].flatMap(([c, ts]) => [...ts].map(([t, cells]) => [u === 'me' ? '' : nameOf.get(u) ?? '', c, t, h(sum(cells)), ...cells.map(h)])))];
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob(['﻿' + lines.map((l) => l.map(csv).join(',')).join('\n')], { type: 'text/csv;charset=utf-8' }));
    a.download = `${tab}-${dateVal(from)}-to-${dateVal(to - 1)}.csv`;
    a.click();
    URL.revokeObjectURL(a.href);
  };

  return (
    <div className="page tm-page">
      <div className="page-head">
        <div>
          <h1 className="h1">Reports</h1>
          <p className="muted" style={{ marginTop: 8 }}>{admin ? 'Hours across the whole team.' : 'Your hours.'}</p>
        </div>
        <div className="head-actions"><button className="btn btn-primary" onClick={download} disabled={!cur.length}>Download CSV</button></div>
      </div>

      {!ready ? null : <>
        <div className="tm-filters">
          <span className="tm-seg" role="group" aria-label="Report"><button type="button" aria-pressed={tab === 'dashboard'} onClick={() => setTab('dashboard')}>Dashboard</button><button type="button" aria-pressed={tab === 'timesheet'} onClick={() => setTab('timesheet')}>Timesheet</button></span>
          <select className="input" aria-label="Range" value={preset} onChange={(e) => { setPreset(e.target.value as Preset); setOffset(0); }}><option value="week">Week</option><option value="month">Month</option><option value="custom">Custom range</option></select>
          {preset === 'custom' ? (
            <>
              <input className="input" type="date" aria-label="From" value={custom.from} max={dateVal(now)} onChange={(e) => setCustom({ ...custom, from: e.target.value })} />
              <input className="input" type="date" aria-label="To" value={custom.to} max={dateVal(now)} onChange={(e) => setCustom({ ...custom, to: e.target.value })} />
            </>
          ) : (
            <span className="tm-range-nav">
              <button type="button" className="btn-ghost" onClick={() => setOffset((o) => o - 1)} aria-label="Previous">‹</button>
              <b>{label}</b>
              <button type="button" className="btn-ghost" onClick={() => setOffset((o) => o + 1)} disabled={offset >= 0} aria-label="Next">›</button>
              {offset !== 0 && <button type="button" className="btn-ghost" onClick={() => setOffset(0)}>Today</button>}
            </span>
          )}
        </div>
        <div className="tm-filters">
          <span className="tm-label">Filters</span>
          <select className="input" aria-label="Client" value={client} onChange={(e) => setClient(e.target.value)}><option value="">All clients</option>{clients.map((c) => <option key={c}>{c}</option>)}</select>
          {admin && <select className="input" aria-label="User" value={who} onChange={(e) => setWho(e.target.value)}><option value="">Everyone</option>{people.map(([id, n]) => <option key={id} value={id}>{n}</option>)}</select>}
        </div>

        {tab === 'dashboard' ? <>
          <div className="rp-stats">
            <div><span className="tm-label">Total hours</span><b>{h(total)}</b>{change !== null && <em className={change >= 0 ? 'up' : 'down'}>{change >= 0 ? '▲' : '▼'} {Math.abs(change).toFixed(1)}% vs last period</em>}</div>
            <div><span className="tm-label">Expenses</span><b>{usd(spent)}</b></div>
          </div>
          <div className="rp-donuts"><Donut title="Client" data={top(new Map(tree.map((c) => [c.c, c.ms])))} /><Donut title="Task" data={top(byTask)} /></div>
          <section className="card tm-detail">
            <table>
              <thead><tr><th>Client / task</th><th className="tm-d-num">Total hours</th></tr></thead>
              <tbody>
                {tree.map((c) => (
                  <ClientRows key={c.c} name={c.c} ms={c.ms}>{c.t.map(([t, ms]) => <tr key={t}><td className="rp-task">{t}</td><td className="tm-d-num">{h(ms)} H</td></tr>)}</ClientRows>
                ))}
                {!tree.length && <tr><td colSpan={2} className="tm-empty">No time logged in this range.</td></tr>}
                {!!tree.length && <tr className="tm-d-group"><td>Total</td><td className="tm-d-num">{h(total)} H</td></tr>}
              </tbody>
            </table>
          </section>
        </> : (
          <section className="card tm-detail">
            <table className="rp-sheet">
              <thead><tr><th>&nbsp;</th><th className="tm-d-num">Total</th>{days.map((d) => <th key={d} className="tm-d-num">{fmt(d, { weekday: 'short' })}<br />{fmt(d, { month: 'short', day: 'numeric' })}</th>)}</tr></thead>
              <tbody>
                {[...sheet].map(([u, cs]) => {
                  const uc = [...cs.values()].flatMap((ts) => [...ts.values()]).reduce(addCells, zero());
                  return (
                    <SheetUser key={u} name={u === 'me' ? '' : nameOf.get(u) ?? ''} cells={uc} h={h} cap={dayCap(u)}>
                      {[...cs].map(([c, ts]) => {
                        const cc = [...ts.values()].reduce(addCells, zero());
                        return (
                          <SheetGroup key={c} name={c} cells={cc} h={h}>
                            {[...ts].map(([t, cells]) => <tr key={t}><td className="rp-task rp-task2">{t}</td><td className="tm-d-num">{h(sum(cells))}</td>{cells.map((x, i) => <td key={i} className="tm-d-num">{x ? h(x) : <span className="muted">0</span>}</td>)}</tr>)}
                          </SheetGroup>
                        );
                      })}
                    </SheetUser>
                  );
                })}
                {!sheet.size && <tr><td colSpan={days.length + 2} className="tm-empty">No time logged in this range.</td></tr>}
                {!!sheet.size && <tr className="tm-d-group"><td>Grand total</td><td className="tm-d-num">{h(total)}</td>{days.map((d, i) => <td key={d} className="tm-d-num">{h([...sheet.values()].flatMap((cs) => [...cs.values()].flatMap((ts) => [...ts.values()])).reduce((s, c) => s + c[i], 0))}</td>)}</tr>}
              </tbody>
            </table>
          </section>
        )}
      </>}
    </div>
  );
}

function ClientRows({ name, ms, children }: { name: string; ms: number; children: React.ReactNode }) {
  return <><tr className="tm-d-group"><td>{name}</td><td className="tm-d-num">{h(ms)} H</td></tr>{children}</>;
}
function SheetUser({ name, cells, h, cap, children }: { name: string; cells: number[]; h: (n: number) => string; cap: number; children: React.ReactNode }) {
  const s = cells.reduce((a, x) => a + x, 0);
  return <>{name && <tr className="tm-d-group"><td>{name} total</td><td className="tm-d-num">{h(s)}</td>{cells.map((x, i) => <td key={i} className={`tm-d-num ${cap && x > cap ? 'tm-over-t' : ''}`} title={cap && x > cap ? 'Over the daily limit' : undefined}>{x ? h(x) : <span className="muted">0</span>}</td>)}</tr>}{children}</>;
}
function SheetGroup({ name, cells, h, children }: { name: string; cells: number[]; h: (n: number) => string; children: React.ReactNode }) {
  const s = cells.reduce((a, x) => a + x, 0);
  return <><tr className="rp-client"><td>{name}</td><td className="tm-d-num">{h(s)}</td>{cells.map((x, i) => <td key={i} className="tm-d-num">{x ? h(x) : <span className="muted">0</span>}</td>)}</tr>{children}</>;
}
