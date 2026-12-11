'use client';

import { useRouter } from 'next/navigation';
import { useMemo, useState, useTransition } from 'react';
import { dayLimitMs, hrs, weekLimitMs, type TimeRow, type TimeTask } from '@/lib/timeShared';
import { setCell } from './actions';

const hm = (ms: number) => { const m = Math.round(ms / 60000); return `${Math.floor(m / 60)}:${String(m % 60).padStart(2, '0')}`; };
/** "1:30", "1.5" (hours) or "90m" become minutes. Blank is 0. Anything else is null. */
function minutesOf(t: string): number | null {
  const s = t.trim().toLowerCase();
  if (!s) return 0;
  let m = /^(\d+):([0-5]?\d)$/.exec(s);
  if (m) return +m[1] * 60 + +m[2];
  m = /^(\d+)\s*m$/.exec(s);
  if (m) return +m[1];
  return /^\d*\.?\d+$/.test(s) ? Math.round(parseFloat(s) * 60) : null;
}

type Line = { key: string; project: string; taskId: string; taskName: string };
const keyOf = (project: string, taskId: string) => `${project}\u0000${taskId}`;

export default function Timesheet({ rows, weekly, from, now, projects, tasks, onOpenDay }: { rows: TimeRow[]; weekly: number; from: number; now: number; projects: string[]; tasks: TimeTask[]; onOpenDay: (ms: number) => void }) {
  const router = useRouter();
  const [busy, go] = useTransition();
  const [err, setErr] = useState('');
  const [extra, setExtra] = useState<Line[]>([]);
  const [adding, setAdding] = useState(false);
  const [np, setNp] = useState({ project: '', taskId: '' });

  const days = Array.from({ length: 7 }, (_, i) => { const d = new Date(from); d.setDate(d.getDate() + i); return d.getTime(); });
  const end = (() => { const d = new Date(from); d.setDate(d.getDate() + 7); return d.getTime(); })();
  const today = (() => { const d = new Date(now); d.setHours(0, 0, 0, 0); return d.getTime(); })();
  const mine = rows.filter((r) => r.start >= from && r.start < end);

  const lines = useMemo(() => {
    const m = new Map<string, Line>();
    for (const r of mine) if (!m.has(keyOf(r.project, r.taskId))) m.set(keyOf(r.project, r.taskId), { key: keyOf(r.project, r.taskId), project: r.project, taskId: r.taskId, taskName: r.taskName });
    for (const l of extra) if (!m.has(l.key)) m.set(l.key, l);
    return [...m.values()].sort((a, b) => (a.project + a.taskName).localeCompare(b.project + b.taskName));
  }, [mine, extra]);

  const cell = (l: Line, i: number) => mine.filter((r) => r.project === l.project && r.taskId === l.taskId && r.start >= days[i] && r.start < (days[i + 1] ?? end));
  const ms = (list: TimeRow[]) => list.reduce((s, r) => s + ((r.end ?? now) - r.start), 0);
  const dayTotal = (i: number) => ms(mine.filter((r) => r.start >= days[i] && r.start < (days[i + 1] ?? end)));

  const save = (l: Line, i: number, text: string) => {
    const minutes = minutesOf(text);
    if (minutes === null) { setErr('Type time like 1:30, 1.5 or 90m.'); return; }
    if (minutes * 60000 === ms(cell(l, i))) return;
    go(async () => {
      const r = await setCell({ project: l.project, taskId: l.taskId, taskName: l.taskName, from: days[i], to: days[i + 1] ?? end, minutes });
      if ('error' in r) setErr(r.error); else { setErr(''); router.refresh(); }
    });
  };

  const shown = tasks.filter((t) => !np.project || t.project === np.project);
  const addRow = () => {
    const t = tasks.find((x) => x.id === np.taskId);
    const project = t?.project || np.project;
    if (!project && !t) { setErr('Pick a client or a task for the new row.'); return; }
    setExtra((e) => [...e, { key: keyOf(project, t?.id ?? ''), project, taskId: t?.id ?? '', taskName: t?.name ?? '' }]);
    setAdding(false); setNp({ project: '', taskId: '' }); setErr('');
  };

  return (
    <section className="card tm-sheet" aria-label="Timesheet">
      <table>
        <thead>
          <tr>
            <th className="tm-s-what">Client / task</th>
            {days.map((d, i) => (
              <th key={d} className={d === today ? 'tm-s-today' : ''}>
                <span>{new Date(d).toLocaleDateString(undefined, { weekday: 'short' })}</span>
                <small>{new Date(d).toLocaleDateString(undefined, { month: 'short', day: 'numeric' })}</small>
                <b className={dayLimitMs(weekly) && dayTotal(i) > dayLimitMs(weekly) ? 'tm-over-t' : ''} title={dayLimitMs(weekly) && dayTotal(i) > dayLimitMs(weekly) ? `Over the ${hrs(dayLimitMs(weekly))} daily limit` : undefined}>{hm(dayTotal(i))}</b>
              </th>
            ))}
            <th className="tm-s-total"><span>Total</span><b className={weekLimitMs(weekly) && ms(mine) > weekLimitMs(weekly) ? 'tm-over-t' : ''} title={weekLimitMs(weekly) && ms(mine) > weekLimitMs(weekly) ? `Over the ${hrs(weekLimitMs(weekly))} weekly hours` : undefined}>{hm(ms(mine))}</b></th>
          </tr>
        </thead>
        <tbody>
          {lines.map((l) => (
            <tr key={l.key}>
              <td className="tm-s-what"><b>{l.taskName || l.project || 'No client or task'}</b>{l.taskName && <small>{l.project}</small>}</td>
              {days.map((d, i) => {
                const list = cell(l, i);
                const locked = list.length > 1 || list.some((r) => r.end === null);
                const future = d > today;
                return (
                  <td key={d} className={d === today ? 'tm-s-today' : ''}>
                    {locked
                      ? <button type="button" className="tm-s-cell tm-s-open" title="Several logs or a running timer. Open the day to edit." onClick={() => onOpenDay(d)}>{hm(ms(list))}</button>
                      : <input className="tm-s-cell" inputMode="numeric" placeholder="h:mm" aria-label={`${l.taskName || l.project || 'No task'}, ${new Date(d).toLocaleDateString(undefined, { weekday: 'long', month: 'short', day: 'numeric' })}`} disabled={busy || future}
                          defaultValue={list.length ? hm(ms(list)) : ''} key={`${l.key}${d}${ms(list)}`}
                          onBlur={(e) => save(l, i, e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter') e.currentTarget.blur(); }} />}
                  </td>
                );
              })}
              <td className="tm-s-total"><b>{hm(ms(mine.filter((r) => r.project === l.project && r.taskId === l.taskId)))}</b></td>
            </tr>
          ))}
          {!lines.length && <tr><td colSpan={9} className="tm-empty">No time logged this week yet. Add a row to start.</td></tr>}
        </tbody>
      </table>
      {err && <p className="cs-err" role="alert" style={{ margin: '10px 16px 0' }}>{err}</p>}
      <div className="tm-s-foot">
        {adding ? (
          <>
            <select className="input" aria-label="Client" value={np.project} onChange={(e) => setNp({ project: e.target.value, taskId: '' })}>
              <option value="">Select a client…</option>{projects.map((p) => <option key={p}>{p}</option>)}
            </select>
            <select className="input" aria-label="Task" value={np.taskId} onChange={(e) => { const t = tasks.find((x) => x.id === e.target.value); setNp({ project: t?.project || np.project, taskId: e.target.value }); }}>
              <option value="">Select a task…</option>{shown.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}
            </select>
            <button type="button" className="btn btn-primary" onClick={addRow}>Add row</button>
            <button type="button" className="btn-ghost" onClick={() => setAdding(false)}>Cancel</button>
          </>
        ) : <button type="button" className="btn-ghost" onClick={() => setAdding(true)}>+ Add row</button>}
      </div>
    </section>
  );
}
