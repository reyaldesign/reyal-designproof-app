'use client';

import { useRouter } from 'next/navigation';
import { useState, useTransition } from 'react';
import { usd, type ExpenseRow, type TimeResult, type TimeTask } from '@/lib/timeShared';
import { deleteExpense, saveExpense } from './actions';
import { Track } from './TimeApp';

const pad = (n: number) => String(n).padStart(2, '0');
export const dayKey = (ms: number) => { const d = new Date(ms); return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`; };

/** The inside of the expense window: row is null for a new expense, day is the date it starts on. */
export function ExpenseForm({ row, day, projects, tasks, onDone }: { row: ExpenseRow | null; day: string; projects: string[]; tasks: TimeTask[]; onDone: () => void }) {
  const router = useRouter();
  const [busy, go] = useTransition();
  const [err, setErr] = useState('');
  const [sure, setSure] = useState(false);
  const [d, setD] = useState({ project: row?.project ?? '', taskId: row?.taskId ?? '', taskName: row?.taskName ?? '', description: row?.description ?? '', amount: row ? (row.cents / 100).toFixed(2) : '', day: row?.day ?? day });
  const run = (fn: () => Promise<TimeResult>) => go(async () => { const r = await fn(); if ('error' in r) setErr(r.error); else { onDone(); router.refresh(); } });
  return (
    <div className="tm-edit">
      <div className="tm-left">
        <span className="tm-label">Track on</span>
        <Track v={d} set={(p) => setD({ ...d, ...p })} projects={projects} tasks={tasks} />
        <textarea className="input" rows={4} aria-label="What was it for?" placeholder="What was it for? Receipt details, vendor…" value={d.description} onChange={(e) => setD({ ...d, description: e.target.value })} />
      </div>
      <div className="tm-right">
        <label>Amount (USD)<input className="input" inputMode="decimal" placeholder="0.00" value={d.amount} onChange={(e) => setD({ ...d, amount: e.target.value })} /></label>
        <label>Date<input className="input" type="date" value={d.day} onChange={(e) => setD({ ...d, day: e.target.value })} /></label>
      </div>
      {err && <p className="cs-err tm-wide" role="alert">{err}</p>}
      <div className="tm-foot tm-wide">
        <button type="button" className="btn btn-primary" disabled={busy} onClick={() => run(() => saveExpense({ id: row?.id, ...d }))}>{busy ? 'Saving…' : 'Save'}</button>
        <button type="button" className="btn-ghost" onClick={onDone}>Dismiss</button>
        <span className="tm-grow" />
        {row && !sure && <button type="button" className="btn-ghost tm-del" onClick={() => setSure(true)}>Delete this expense</button>}
        {row && sure && <><span className="muted">Delete {usd(row.cents)}?</span><button type="button" className="btn-ghost" onClick={() => setSure(false)}>Keep it</button><button type="button" className="btn btn-danger" disabled={busy} onClick={() => run(() => deleteExpense(row.id))}>Delete</button></>}
      </div>
    </div>
  );
}
