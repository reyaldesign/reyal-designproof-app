'use client';

import { useRouter } from 'next/navigation';
import { useEffect, useMemo, useRef, useState, useTransition } from 'react';
import { clock, hrs, usd, dayLimitMs, weekLimitMs, type Submission, type ExpenseRow, type TimeResult, type TimeRow, type TimeTask } from '@/lib/timeShared';
import { ExpenseForm, dayKey } from './Expense';
import PayBanner from './Submit';
import Timesheet from './Timesheet';
import { deleteEntry, saveEntry, startTimer, stopTimer } from './actions';

const pad = (n: number) => String(n).padStart(2, '0');
const dateVal = (ms: number) => { const d = new Date(ms); return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`; };
const timeVal = (ms: number) => { const d = new Date(ms); return `${pad(d.getHours())}:${pad(d.getMinutes())}`; };
const at = (date: string, time: string) => new Date(`${date}T${time}`).getTime();
const WEEK_START = 1; // Monday: the timesheet week runs Monday to Sunday
const weekStart = (ms: number) => { const d = new Date(ms); d.setHours(0, 0, 0, 0); d.setDate(d.getDate() - ((d.getDay() - WEEK_START + 7) % 7)); return d.getTime(); };
const dayStart = (ms: number) => { const d = new Date(ms); d.setHours(0, 0, 0, 0); return d.getTime(); };
const short = (ms: number) => new Date(ms).toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
const dayName = (ms: number) => new Date(ms).toLocaleDateString(undefined, { weekday: 'long', month: 'short', day: 'numeric' });
const hm = (ms: number) => { const m = Math.round(ms / 60000); return `${Math.floor(m / 60)}:${pad(m % 60)}`; };
const dur = (r: TimeRow, now: number) => (r.end ?? now) - r.start;

type Pick = { project: string; taskId: string; taskName: string };

// Client and task pickers, shared by the timer bar and the edit window.
export function Track({ v, set, projects, tasks, disabled }: { v: Pick; set: (p: Pick) => void; projects: string[]; tasks: TimeTask[]; disabled?: boolean }) {
  const shown = v.project ? tasks.filter((t) => t.project === v.project) : tasks;
  return (
    <>
      <select className="input" aria-label="Client" value={v.project} disabled={disabled} onChange={(e) => {
        const project = e.target.value;
        const keep = tasks.find((t) => t.id === v.taskId)?.project === project;
        set({ project, taskId: keep ? v.taskId : '', taskName: keep ? v.taskName : '' });
      }}>
        <option value="">Select a client…</option>
        {v.project && !projects.includes(v.project) && <option value={v.project}>{v.project}</option>}
        {projects.map((p) => <option key={p} value={p}>{p}</option>)}
      </select>
      <select className="input" aria-label="Task" value={v.taskId} disabled={disabled} onChange={(e) => {
        const t = tasks.find((x) => x.id === e.target.value);
        set({ project: t?.project || v.project, taskId: t?.id ?? '', taskName: t?.name ?? '' });
      }}>
        <option value="">Select a task…</option>
        {v.taskId && !shown.some((t) => t.id === v.taskId) && <option value={v.taskId}>{v.taskName}</option>}
        {shown.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}
      </select>
    </>
  );
}

type Draft = Pick & { note: string; tags: string; date: string; start: string; end: string };

export function EditLog({ row, day, now, projects, tasks, tagList, onDone }: { row: TimeRow | null; day?: number; now: number; projects: string[]; tasks: TimeTask[]; tagList: string[]; onDone: () => void }) {
  const router = useRouter();
  const [busy, go] = useTransition();
  const [err, setErr] = useState('');
  const [sure, setSure] = useState(false);
  const [d, setD] = useState<Draft>(() => row
    ? { project: row.project, taskId: row.taskId, taskName: row.taskName, note: row.note, tags: row.tags.join(', '), date: dateVal(row.start), start: timeVal(row.start), end: row.end ? timeVal(row.end) : '' }
    : { project: '', taskId: '', taskName: '', note: '', tags: '', ...(day === undefined || day === dayStart(Date.now()) ? { date: dateVal(Date.now()), start: timeVal(Date.now() - 3_600_000), end: timeVal(Date.now()) } : { date: dateVal(day), start: '09:00', end: '10:00' }) }); // a past day opens on that day
  const running = !!row && row.end === null;
  // The pickers only know minutes, so a time that was not touched keeps its seconds.
  const s = row && d.date === dateVal(row.start) && d.start === timeVal(row.start) ? row.start : at(d.date, d.start);
  const e0 = !d.end ? null : row?.end && d.date === dateVal(row.start) && d.end === timeVal(row.end) ? row.end : at(d.date, d.end);
  const nextDay = e0 !== null && Number.isFinite(s) && Number.isFinite(e0) && e0 <= s; // night shift: an end before the start means the next day
  const e = nextDay ? e0! + 86_400_000 : e0;
  const length = e !== null && Number.isFinite(s) && Number.isFinite(e) ? e - s : running && Number.isFinite(s) ? now - s : null;
  const run = (fn: () => Promise<TimeResult>) => go(async () => { const r = await fn(); if ('error' in r) setErr(r.error); else { onDone(); router.refresh(); } });
  const body = (end: number | null) => ({ id: row?.id, project: d.project, taskId: d.taskId, taskName: d.taskName, note: d.note, tags: d.tags, start: s, end });

  return (
    <div className="tm-edit">
      <div className="tm-left">
        <span className="tm-label">Track on</span>
        <Track v={d} set={(p) => setD({ ...d, ...p })} projects={projects} tasks={tasks} />
        <textarea className="input" rows={5} aria-label="Description" placeholder="Add a description…" value={d.note} onChange={(x) => setD({ ...d, note: x.target.value })} />
        <input className="input" list="tm-tags" aria-label="Tags" placeholder="Add a tag… (separate several with commas)" value={d.tags} onChange={(x) => setD({ ...d, tags: x.target.value })} />
        <datalist id="tm-tags">{tagList.map((t) => <option key={t} value={t} />)}</datalist>
      </div>
      <div className="tm-right">
        <span className="tm-label">Duration</span>
        <div className="tm-dur" aria-live="off">{length === null ? '--:--:--' : clock(length)}</div>
        <label>Date<input className="input" type="date" value={d.date} onChange={(x) => setD({ ...d, date: x.target.value })} /></label>
        <label>Start<input className="input" type="time" value={d.start} onChange={(x) => setD({ ...d, start: x.target.value })} /></label>
        <label>End<input className="input" type="time" value={d.end} placeholder={running ? 'Running' : ''} onChange={(x) => setD({ ...d, end: x.target.value })} />{nextDay && <small className="muted">Ends the next day</small>}</label>
        {running && <button type="button" className="tm-stop" disabled={busy} onClick={() => run(() => saveEntry(body(Date.now())))}><i aria-hidden="true" />Stop</button>}
      </div>
      {err && <p className="cs-err tm-wide" role="alert">{err}</p>}
      <div className="tm-foot tm-wide">
        <button type="button" className="btn btn-primary" disabled={busy} onClick={() => run(() => saveEntry(body(running && !d.end ? null : e)))}>{busy ? 'Saving…' : 'Save'}</button>
        <button type="button" className="btn-ghost" onClick={onDone}>Dismiss</button>
        <span className="tm-grow" />
        {row && !sure && <button type="button" className="btn-ghost tm-del" onClick={() => setSure(true)}>Delete this log</button>}
        {row && sure && <><span className="muted">Delete this log?</span><button type="button" className="btn-ghost" onClick={() => setSure(false)}>Keep it</button><button type="button" className="btn btn-danger" disabled={busy} onClick={() => run(() => deleteEntry(row.id))}>Delete</button></>}
      </div>
    </div>
  );
}

export default function TimeApp({ rows, expenses, anchor, weekly, subs, projects, tasks, hint }: { rows: TimeRow[]; expenses: ExpenseRow[]; anchor: string; weekly: number; subs: Submission[]; projects: string[]; tasks: TimeTask[]; hint: string }) {
  const router = useRouter();
  const [busy, go] = useTransition();
  const running = rows.find((r) => r.end === null) ?? null;
  const [now, setNow] = useState(() => Date.now());
  const [day, setDay] = useState(() => dayStart(Date.now())); // the day on screen; the timesheet shows the week that contains it
  const [view, setView] = useState<'day' | 'sheet'>('day');
  const [pick, setPick] = useState<Pick>({ project: '', taskId: '', taskName: '' });
  const [note, setNote] = useState('');
  const [editing, setEditing] = useState<TimeRow | 'new' | null>(null);
  const [err, setErr] = useState('');
  const [ready, setReady] = useState(false); // dates and times are shown in the browser's own timezone, so they are drawn after the page loads
  const dlg = useRef<HTMLDialogElement>(null);
  const jump = useRef<HTMLInputElement>(null);
  const [spend, setSpend] = useState<ExpenseRow | 'new' | null>(null);
  const xdlg = useRef<HTMLDialogElement>(null);

  useEffect(() => setReady(true), []);
  useEffect(() => { setNow(Date.now()); if (!running) return; const t = setInterval(() => setNow(Date.now()), 1000); return () => clearInterval(t); }, [running]);
  useEffect(() => { const d = xdlg.current; if (!d) return; if (spend && !d.open) d.showModal(); if (!spend && d.open) d.close(); }, [spend]);
  useEffect(() => { const d = dlg.current; if (!d) return; if (editing && !d.open) d.showModal(); if (!editing && d.open) d.close(); }, [editing]);

  const from = view === 'day' ? day : weekStart(day);
  const to = new Date(from); to.setDate(to.getDate() + (view === 'day' ? 1 : 7));
  const inRange = rows.filter((r) => r.start >= from && r.start < to.getTime());
  const days = useMemo(() => {
    const m = new Map<string, TimeRow[]>();
    for (const r of [...inRange].sort((a, b) => b.start - a.start)) m.set(dateVal(r.start), [...(m.get(dateVal(r.start)) ?? []), r]);
    return [...m.entries()];
  }, [inRange]);
  const total = inRange.reduce((s, r) => s + dur(r, now), 0);
  const limit = view === 'day' ? dayLimitMs(weekly) : weekLimitMs(weekly);
  const overBy = limit && total > limit ? total - limit : 0;
  const tagList = useMemo(() => [...new Set(rows.flatMap((r) => r.tags))].sort(), [rows]);
  const current = from === (view === 'day' ? dayStart(now) : weekStart(now)); // looking at today, or this week
  const label = view === 'day'
    ? `${new Date(day).toLocaleDateString(undefined, { weekday: 'short', month: 'short', day: 'numeric' })}${current ? ' (Today)' : ''}`
    : `${short(from)} → ${short(to.getTime() - 864e5)} ${new Date(from).getFullYear()}`;
  const shift = (n: number) => setDay((d) => { const x = new Date(d); x.setDate(x.getDate() + (view === 'day' ? 1 : 7) * n); return x.getTime(); });
  const act = (fn: () => Promise<TimeResult>) => go(async () => { const r = await fn(); if ('error' in r) setErr(r.error); else { setErr(''); router.refresh(); } });

  return (
    <div className="page tm-page">
      <div className="page-head">
        <div>
          <h1 className="h1">Time</h1>
          <p className="muted" style={{ marginTop: 8 }}>Start the timer when you begin, or add time you already spent.</p>
        </div>
        <div className="head-actions"><button className="btn" onClick={() => setSpend('new')}>+ Add expense</button><button className="btn btn-primary" onClick={() => setEditing('new')}>+ Add time</button></div>
      </div>

      <section className="card tm-bar" aria-label="Timer">
        {running ? (
          <>
            <div className="tm-now">
              <b>{running.taskName || running.project || 'No client or task'}</b>
              <span>{[running.taskName ? running.project : '', running.note].filter(Boolean).join(' · ') || 'Timer running'}</span>
            </div>
            <div className="tm-clock" role="timer">{ready ? clock(now - running.start) : '0:00:00'}</div>
            <button type="button" className="btn-ghost" onClick={() => setEditing(running)}>Edit</button>
            <button type="button" className="tm-stop" disabled={busy} onClick={() => act(() => stopTimer(running.id))}><i aria-hidden="true" />Stop</button>
          </>
        ) : (
          <>
            <div className="tm-pick"><Track v={pick} set={setPick} projects={projects} tasks={tasks} /></div>
            <input className="input tm-note" aria-label="What are you working on?" placeholder="What are you working on?" value={note} onChange={(e) => setNote(e.target.value)} />
            <button type="button" className="tm-start" disabled={busy} onClick={() => act(async () => { const r = await startTimer({ ...pick, note }); if ('ok' in r) { setNote(''); } return r; })}>Start</button>
          </>
        )}
      </section>
      {ready && <><PayBanner rows={rows} expenses={expenses} anchor={anchor} weekly={weekly} subs={subs} now={now} offset={-1} /><PayBanner rows={rows} expenses={expenses} anchor={anchor} weekly={weekly} subs={subs} now={now} offset={0} /></>}
      {(hint || err) && <p className={err ? 'cs-err' : 'muted'} role={err ? 'alert' : undefined} style={{ margin: '10px 2px 0' }}>{err || hint}</p>}

      {ready && <><div className="tm-week">
        <button type="button" className="btn-ghost" onClick={() => shift(-1)} aria-label={view === 'day' ? 'Previous day' : 'Previous week'}>‹</button>
        <button type="button" className="tm-date" onClick={() => jump.current?.showPicker?.()} aria-label={`${label}. Pick a date`}>{label}</button>
        <input ref={jump} className="tm-jump" type="date" tabIndex={-1} aria-hidden="true" max={dateVal(now)} value={dateVal(day)} onChange={(e) => { if (e.target.value) setDay(dayStart(at(e.target.value, '00:00'))); }} />
        <button type="button" className="btn-ghost" onClick={() => shift(1)} disabled={current} aria-label={view === 'day' ? 'Next day' : 'Next week'}>›</button>
        {!current && <button type="button" className="btn-ghost" onClick={() => setDay(dayStart(now))}>Today</button>}
        <span className="tm-grow" />
        <span className="muted">{view === 'day' ? 'Day' : 'Week'} total</span> <b className="tm-total">{hm(total)}</b>{overBy > 0 && <span className="tm-over" title={`Limit is ${hrs(limit)}`}>+{hrs(overBy)} over</span>}
        <span className="tm-seg" role="group" aria-label="View">
          <button type="button" aria-pressed={view === 'sheet'} onClick={() => setView('sheet')}>Timesheet</button>
          <button type="button" aria-pressed={view === 'day'} onClick={() => setView('day')}>Day</button>
        </span>
      </div>

      {view === 'sheet' ? <Timesheet rows={rows} weekly={weekly} from={from} now={now} projects={projects} tasks={tasks} onOpenDay={(d) => { setDay(d); setView('day'); }} /> : days.length ? days.map(([k, list]) => (
        <section key={k} className="card tm-day">
          <header><b>{dayName(list[0].start)}</b><span>{hm(list.reduce((s, r) => s + dur(r, now), 0))}</span></header>
          {list.map((r) => (
            <button key={r.id} type="button" className="tm-row" onClick={() => setEditing(r)}>
              <span className="tm-what">
                <b>{r.taskName || r.project || 'No client or task'}</b>
                <small>{[r.taskName ? r.project : '', r.note].filter(Boolean).join(' · ')}</small>
              </span>
              <span className="tm-tags">{r.tags.map((t) => <i key={t}>{t}</i>)}</span>
              <span className="tm-range">{timeVal(r.start)} – {r.end ? timeVal(r.end) : 'now'}</span>
              <span className="tm-len">{r.end ? hm(dur(r, now)) : <em>{clock(dur(r, now))}</em>}</span>
            </button>
          ))}
        </section>
      )) : <p className="tm-empty">No time logged {current ? 'today' : 'on this day'} yet.</p>}</>}

      {ready && view === 'day' && (() => {
        const list = expenses.filter((x) => x.day === dayKey(day));
        return list.length ? (
          <section className="card tm-day" aria-label="Expenses">
            <header><b>Expenses ({list.length})</b><span>{usd(list.reduce((s, x) => s + x.cents, 0))}</span></header>
            {list.map((x) => (
              <button key={x.id} type="button" className="tm-row tm-exp" onClick={() => setSpend(x)}>
                <span className="tm-what"><b>{x.description}</b><small>{[x.taskName, x.project].filter(Boolean).join(' · ') || 'No client or task'}</small></span>
                <span className="tm-tags" /><span className="tm-range" />
                <span className="tm-len">{usd(x.cents)}</span>
              </button>
            ))}
          </section>
        ) : null;
      })()}

      <dialog ref={xdlg} className="dlg tm-dlg" onClose={() => setSpend(null)} onClick={(e) => { if (e.target === xdlg.current) setSpend(null); }}>
        <h2>{spend === 'new' ? 'Add expense' : 'Edit expense'}</h2>
        {spend && <ExpenseForm key={spend === 'new' ? 'new' : spend.id} row={spend === 'new' ? null : spend} day={dayKey(day)} projects={projects} tasks={tasks} onDone={() => setSpend(null)} />}
      </dialog>

      <dialog ref={dlg} className="dlg tm-dlg" onClose={() => setEditing(null)} onClick={(e) => { if (e.target === dlg.current) setEditing(null); }}>
        <h2>{editing === 'new' ? 'Add time' : 'Edit time log'}</h2>
        {editing && <EditLog key={editing === 'new' ? `new${day}` : editing.id} row={editing === 'new' ? null : editing} day={view === 'day' ? day : undefined} now={now} projects={projects} tasks={tasks} tagList={tagList} onDone={() => setEditing(null)} />}
      </dialog>
    </div>
  );
}
