'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import { usd, type DetailRow, type ExpenseRow, type TimeTask } from '@/lib/timeShared';
import { emailReport } from '../actions';
import { ExpenseForm } from '../Expense';
import { EditLog } from '../TimeApp';

const WEEK_START = 6; // Saturday, the same week as the timesheet
const dayStart = (ms: number) => { const d = new Date(ms); d.setHours(0, 0, 0, 0); return d.getTime(); };
const weekStart = (ms: number) => { const d = new Date(dayStart(ms)); d.setDate(d.getDate() - ((d.getDay() - WEEK_START + 7) % 7)); return d.getTime(); };
const add = (ms: number, days: number) => { const d = new Date(ms); d.setDate(d.getDate() + days); return d.getTime(); };
const monthStart = (ms: number, n = 0) => { const d = new Date(ms); return new Date(d.getFullYear(), d.getMonth() + n, 1).getTime(); };
const pad = (n: number) => String(n).padStart(2, '0');
const dateVal = (ms: number) => { const d = new Date(ms); return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`; };
const timeVal = (ms: number) => { const d = new Date(ms); return `${pad(d.getHours())}:${pad(d.getMinutes())}`; };
const fmt = (ms: number, o: Intl.DateTimeFormatOptions) => new Date(ms).toLocaleDateString(undefined, o);
const hours = (ms: number) => (ms / 3_600_000).toFixed(2);

type Preset = 'day' | 'week' | 'month' | 'custom';
type Group = 'weeks' | 'days' | 'none';
type Kind = 'all' | 'time' | 'expense';
const csv = (v: string) => `"${v.replace(/"/g, '""')}"`;
const esc = (t: string) => t.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

// A time log and an expense share one list, newest first.
type Item = { id: string; kind: 'time' | 'expense'; start: number; end: number | null; userId: string; userName: string; project: string; taskName: string; note: string; tags: string[]; cents: number; time?: DetailRow; expense?: ExpenseRow };

export default function Detailed({ rows, expenses, meId, meEmail, admin, projects, tasks }: { rows: DetailRow[]; expenses: ExpenseRow[]; meId: string; meEmail: string; admin: boolean; projects: string[]; tasks: TimeTask[]; hint: string }) {
  const [ready, setReady] = useState(false); // dates are shown in the browser's own timezone, so they are drawn after the page loads
  const [now, setNow] = useState(() => Date.now());
  const [preset, setPreset] = useState<Preset>('week');
  const [offset, setOffset] = useState(0);
  const [custom, setCustom] = useState({ from: '', to: '' });
  const [client, setClient] = useState('');
  const [who, setWho] = useState('');
  const [tag, setTag] = useState('');
  const [kind, setKind] = useState<Kind>('all');
  const [q, setQ] = useState('');
  const [group, setGroup] = useState<Group>('weeks');
  const [size, setSize] = useState(20);
  const [page, setPage] = useState(0);
  const [editing, setEditing] = useState<DetailRow | 'new' | null>(null);
  const [spend, setSpend] = useState<ExpenseRow | 'new' | null>(null);
  const dlg = useRef<HTMLDialogElement>(null);
  const xdlg = useRef<HTMLDialogElement>(null);
  const [menu, setMenu] = useState(false);
  const [mail, setMail] = useState<{ to: string; msg: string; busy: boolean } | null>(null);

  useEffect(() => { setReady(true); setNow(Date.now()); }, []);
  useEffect(() => { const d = dlg.current; if (!d) return; if (editing && !d.open) d.showModal(); if (!editing && d.open) d.close(); }, [editing]);
  useEffect(() => { const d = xdlg.current; if (!d) return; if (spend && !d.open) d.showModal(); if (!spend && d.open) d.close(); }, [spend]);
  useEffect(() => setPage(0), [preset, offset, custom, client, who, tag, kind, q, group, size]);

  // The range on screen, from (included) to (excluded).
  const { from, to, label } = useMemo(() => {
    const today = dayStart(now);
    let f: number, t: number;
    if (preset === 'day') { f = add(today, offset); t = add(f, 1); }
    else if (preset === 'week') { f = add(weekStart(now), 7 * offset); t = add(f, 7); }
    else if (preset === 'month') { f = monthStart(now, offset); t = monthStart(now, offset + 1); }
    else {
      f = custom.from ? dayStart(new Date(`${custom.from}T00:00`).getTime()) : add(today, -30);
      t = custom.to ? add(new Date(`${custom.to}T00:00`).getTime(), 1) : add(today, 1);
    }
    const last = t - 1;
    const text = preset === 'day' ? fmt(f, { weekday: 'short', month: 'short', day: 'numeric', year: 'numeric' })
      : preset === 'month' ? fmt(f, { month: 'long', year: 'numeric' })
      : `${fmt(f, { month: 'short', day: 'numeric' })} – ${fmt(last, { month: 'short', day: 'numeric', year: 'numeric' })}`;
    return { from: f, to: t, label: text };
  }, [preset, offset, custom, now]);

  const items = useMemo<Item[]>(() => [
    ...rows.map((r): Item => ({ id: r.id, kind: 'time', start: r.start, end: r.end, userId: r.userId, userName: r.userName, project: r.project, taskName: r.taskName, note: r.note, tags: r.tags, cents: 0, time: r })),
    ...expenses.map((x): Item => ({ id: x.id, kind: 'expense', start: new Date(`${x.day}T12:00`).getTime(), end: null, userId: x.userId, userName: x.userName, project: x.project, taskName: x.taskName, note: x.description, tags: [], cents: x.cents, expense: x })),
  ].sort((a, b) => b.start - a.start), [rows, expenses]);

  const clients = useMemo(() => [...new Set([...projects, ...items.map((r) => r.project).filter(Boolean)])].sort((a, b) => a.localeCompare(b)), [projects, items]);
  const people = useMemo(() => [...new Map(items.map((r) => [r.userId, r.userName])).entries()].sort((a, b) => a[1].localeCompare(b[1])), [items]);
  const tagList = useMemo(() => [...new Set(rows.flatMap((r) => r.tags))].sort(), [rows]);

  const needle = q.trim().toLowerCase();
  const shown = useMemo(() => items.filter((r) => r.start >= from && r.start < to
    && (kind === 'all' || r.kind === kind) && (!client || r.project === client) && (!who || r.userId === who) && (!tag || r.tags.includes(tag))
    && (!needle || `${r.taskName} ${r.note} ${r.project}`.toLowerCase().includes(needle))), [items, from, to, kind, client, who, tag, needle]);
  const len = (r: Item) => (r.kind === 'time' ? (r.end ?? now) - r.start : 0);
  const total = shown.reduce((s, r) => s + len(r), 0);
  const spent = shown.reduce((s, r) => s + r.cents, 0);
  const pages = Math.max(1, Math.ceil(shown.length / size));
  const slice = shown.slice(page * size, page * size + size);

  const groups = useMemo(() => {
    const key = (r: Item) => (group === 'weeks' ? weekStart(r.start) : group === 'days' ? dayStart(r.start) : 0);
    const m = new Map<number, Item[]>();
    for (const r of slice) m.set(key(r), [...(m.get(key(r)) ?? []), r]);
    return [...m.entries()];
  }, [slice, group]);
  const groupName = (k: number) => (group === 'weeks' ? `Week of ${fmt(k, { month: 'short', day: 'numeric' })} – ${fmt(add(k, 6), { month: 'short', day: 'numeric' })}` : fmt(k, { weekday: 'long', month: 'short', day: 'numeric', year: 'numeric' }));

  const csvText = () => {
    const head = ['Date', ...(admin ? ['User'] : []), 'Type', 'Client', 'Task', 'Note', 'Tags', 'Start', 'End', 'Hours', 'Amount'];
    return [head.map(csv).join(','), ...shown.map((r) => [dateVal(r.start), ...(admin ? [r.userName] : []), r.kind === 'time' ? 'Time' : 'Expense', r.project, r.taskName, r.note, r.tags.join('; '), r.kind === 'time' ? timeVal(r.start) : '', r.end ? timeVal(r.end) : '', r.kind === 'time' ? hours(len(r)) : '', r.kind === 'expense' ? (r.cents / 100).toFixed(2) : ''].map((v) => csv(String(v))).join(','))].join('\n');
  };
  // The report opens in its own tab and the print box appears, so it can be saved as a PDF.
  const printPdf = () => {
    const w = window.open('', '_blank');
    if (!w) return;
    const body = shown.map((r) => `<tr><td>${esc(fmt(r.start, { month: 'short', day: 'numeric', year: 'numeric' }))}</td>${admin ? `<td>${esc(r.userName)}</td>` : ''}<td>${esc(r.project)}</td><td>${esc(r.taskName)}</td><td>${r.kind === 'expense' ? '<b>Expense</b> ' : ''}${esc(r.note)}</td><td>${r.kind === 'time' ? `${timeVal(r.start)} - ${r.end ? timeVal(r.end) : 'now'}` : ''}</td><td class="n">${r.kind === 'time' ? hours(len(r)) : ''}</td><td class="n">${r.kind === 'expense' ? usd(r.cents) : ''}</td></tr>`).join('');
    w.document.write(`<!doctype html><title>Time report ${esc(label)}</title><style>body{font:13px system-ui,sans-serif;margin:32px;color:#111}h1{font-size:20px;margin:0 0 4px}p{margin:0 0 16px;color:#555}table{width:100%;border-collapse:collapse}th,td{padding:6px 8px;border-bottom:1px solid #ddd;text-align:left;vertical-align:top}th{font-size:11px;text-transform:uppercase;color:#555}.n{text-align:right;white-space:nowrap}</style><h1>Time report</h1><p>${esc(label)} &middot; ${hours(total)} hours &middot; ${usd(spent)} expenses &middot; ${shown.length} logs</p><table><thead><tr><th>Date</th>${admin ? '<th>User</th>' : ''}<th>Client</th><th>Task</th><th>Note</th><th>Time</th><th class="n">Hours</th><th class="n">Amount</th></tr></thead><tbody>${body}</tbody></table>`);
    w.document.close();
    w.focus();
    w.print();
  };
  const download = () => {
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob(['﻿' + csvText()], { type: 'text/csv;charset=utf-8' })); // the mark makes Excel read accents right
    a.download = `time-${dateVal(from)}-to-${dateVal(to - 1)}.csv`;
    a.click();
    URL.revokeObjectURL(a.href);
  };
  const send = async () => {
    if (!mail) return;
    setMail({ ...mail, busy: true, msg: '' });
    const r = await emailReport({ to: mail.to, title: `Time report ${label}`, csv: csvText() });
    setMail({ ...mail, busy: false, msg: 'ok' in r ? 'Sent.' : r.error });
  };

  const cols = admin ? 10 : 9;
  return (
    <div className="page tm-page">
      <div className="page-head">
        <div>
          <h1 className="h1">Detailed</h1>
          <p className="muted" style={{ marginTop: 8 }}>{admin ? 'Every time log and expense from the whole team.' : 'All of your time logs and expenses.'}</p>
        </div>
        <div className="head-actions tm-dl">
          <button className="btn" onClick={() => setEditing('new')}>+ Add time log</button>
          <button className="btn" onClick={() => setSpend('new')}>+ Add expense</button>
          <button className="btn btn-primary" onClick={() => setMenu((m) => !m)} aria-expanded={menu} disabled={!shown.length}>Download ▾</button>
          {menu && (
            <div className="tm-menu" role="menu" onMouseLeave={() => setMenu(false)}>
              <button role="menuitem" onClick={() => { setMenu(false); printPdf(); }}>PDF report</button>
              <button role="menuitem" onClick={() => { setMenu(false); download(); }}>Excel / CSV export</button>
              <button role="menuitem" onClick={() => { setMenu(false); setMail({ to: meEmail, msg: '', busy: false }); }}>Send by email…</button>
            </div>
          )}
        </div>
      </div>

      {!ready ? null : <>
        <div className="tm-filters">
          <select className="input" aria-label="Range" value={preset} onChange={(e) => { setPreset(e.target.value as Preset); setOffset(0); }}>
            <option value="day">Day</option><option value="week">Week</option><option value="month">Month</option><option value="custom">Custom range</option>
          </select>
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
          <select className="input" aria-label="Group by" value={group} onChange={(e) => setGroup(e.target.value as Group)}>
            <option value="weeks">View: Weeks</option><option value="days">View: Days</option><option value="none">View: No grouping</option>
          </select>
        </div>
        <div className="tm-filters">
          <span className="tm-label">Filters</span>
          <select className="input" aria-label="Log type" value={kind} onChange={(e) => setKind(e.target.value as Kind)}><option value="all">All logs</option><option value="time">Time only</option><option value="expense">Expenses only</option></select>
          <select className="input" aria-label="Client" value={client} onChange={(e) => setClient(e.target.value)}><option value="">All clients</option>{clients.map((c) => <option key={c}>{c}</option>)}</select>
          {admin && <select className="input" aria-label="User" value={who} onChange={(e) => setWho(e.target.value)}><option value="">Everyone</option>{people.map(([id, n]) => <option key={id} value={id}>{n}</option>)}</select>}
          <select className="input" aria-label="Tag" value={tag} onChange={(e) => setTag(e.target.value)}><option value="">All tags</option>{tagList.map((t) => <option key={t}>{t}</option>)}</select>
          <input className="input" type="search" aria-label="Search task or note" placeholder="Search task or note" value={q} onChange={(e) => setQ(e.target.value)} />
        </div>
        <p className="tm-totals"><span className="tm-label">Totals</span> <b>{hours(total)} hours</b> <b>{usd(spent)}</b> <span className="muted">· {shown.length} log{shown.length === 1 ? '' : 's'}</span></p>

        <section className="card tm-detail">
          <table>
            <thead><tr>
              <th>Date</th>{admin && <th>User</th>}<th>Client</th><th>Task</th><th>Note</th><th>Tags</th><th>Time</th><th className="tm-d-num">Hours</th><th className="tm-d-num">Amount</th><th />
            </tr></thead>
            <tbody>
              {groups.map(([k, list]) => (
                <GroupRows key={k} name={group === 'none' ? '' : groupName(k)} sum={list.reduce((s, r) => s + len(r), 0)} money={list.reduce((s, r) => s + r.cents, 0)} cols={cols}>
                  {list.map((r) => (
                    <tr key={`${r.kind}${r.id}`}>
                      <td className="tm-d-date">{fmt(r.start, { weekday: 'short', month: 'short', day: 'numeric', year: 'numeric' })}</td>
                      {admin && <td>{r.userName}</td>}
                      <td>{r.project || <span className="muted">No client</span>}</td>
                      <td>{r.taskName || <span className="muted">No task</span>}</td>
                      <td className="tm-d-note">{r.kind === 'expense' && <i className="tm-pill">Expense</i>}{r.note}</td>
                      <td><span className="tm-tags">{r.tags.map((t) => <i key={t}>{t}</i>)}</span></td>
                      <td className="tm-d-time">{r.kind === 'time' ? `${timeVal(r.start)} – ${r.end ? timeVal(r.end) : 'now'}` : ''}</td>
                      <td className="tm-d-num">{r.kind === 'time' ? `${hours(len(r))} H` : ''}</td>
                      <td className="tm-d-num">{r.kind === 'expense' ? usd(r.cents) : ''}</td>
                      <td>{r.userId === meId && <button type="button" className="btn-ghost" onClick={() => (r.time ? setEditing(r.time) : setSpend(r.expense!))} aria-label={`Edit ${r.kind} from ${fmt(r.start, { month: 'short', day: 'numeric' })}`}>Edit</button>}</td>
                    </tr>
                  ))}
                </GroupRows>
              ))}
              {!shown.length && <tr><td colSpan={cols} className="tm-empty">No time logs or expenses match these filters.</td></tr>}
            </tbody>
          </table>
        </section>

        <div className="tm-pager">
          <span className="tm-seg" role="group" aria-label="Rows per page">{[20, 50, 100].map((n) => <button key={n} type="button" aria-pressed={size === n} onClick={() => setSize(n)}>{n}</button>)}</span>
          <span className="tm-grow" />
          <span className="muted">Page {page + 1} of {pages} ({shown.length} item{shown.length === 1 ? '' : 's'})</span>
          <button type="button" className="btn-ghost" disabled={page === 0} onClick={() => setPage(page - 1)} aria-label="Previous page">‹</button>
          <button type="button" className="btn-ghost" disabled={page >= pages - 1} onClick={() => setPage(page + 1)} aria-label="Next page">›</button>
        </div>
      </>}

      {mail && (
        <div className="tm-mail card" role="dialog" aria-label="Send by email">
          <b>Send this report by email</b>
          <input className="input" type="email" aria-label="Send to" value={mail.to} onChange={(e) => setMail({ ...mail, to: e.target.value, msg: '' })} />
          <span className="muted">Goes to you or any reyaldesign.com address, as a CSV file.</span>
          {mail.msg && <span className={mail.msg === 'Sent.' ? 'tm-ok' : 'cs-err'} role="status">{mail.msg}</span>}
          <span className="tm-foot"><button className="btn btn-primary" disabled={mail.busy || !mail.to} onClick={send}>{mail.busy ? 'Sending…' : 'Send'}</button><button className="btn-ghost" onClick={() => setMail(null)}>Close</button></span>
        </div>
      )}

      <dialog ref={dlg} className="dlg tm-dlg" onClose={() => setEditing(null)} onClick={(e) => { if (e.target === dlg.current) setEditing(null); }}>
        <h2>{editing === 'new' ? 'Add time log' : 'Edit time log'}</h2>
        {editing && <EditLog key={editing === 'new' ? 'new' : editing.id} row={editing === 'new' ? null : editing} now={now} projects={projects} tasks={tasks} tagList={tagList} onDone={() => setEditing(null)} />}
      </dialog>
      <dialog ref={xdlg} className="dlg tm-dlg" onClose={() => setSpend(null)} onClick={(e) => { if (e.target === xdlg.current) setSpend(null); }}>
        <h2>{spend === 'new' ? 'Add expense' : 'Edit expense'}</h2>
        {spend && <ExpenseForm key={spend === 'new' ? 'new' : spend.id} row={spend === 'new' ? null : spend} day={dateVal(now)} projects={projects} tasks={tasks} onDone={() => setSpend(null)} />}
      </dialog>
    </div>
  );
}

function GroupRows({ name, sum, money, cols, children }: { name: string; sum: number; money: number; cols: number; children: React.ReactNode }) {
  return (
    <>
      {name && <tr className="tm-d-group"><td colSpan={cols - 3}>{name}</td><td className="tm-d-num">{hours(sum)} H</td><td className="tm-d-num">{money ? usd(money) : ''}</td><td /></tr>}
      {children}
    </>
  );
}
