'use client';

import { useRouter } from 'next/navigation';
import { useEffect, useState, useTransition } from 'react';
import { csvCell, hrs, periodAt, periodStats, usd, ymd, type DetailRow, type ExpenseRow, type Submission, type TimeResult } from '@/lib/timeShared';
import { approveAll, reviewTimesheet, setPeriodStart } from '../actions';

export type Person = { id: string; name: string; weekly: number };
type Mode = 'period' | 'week';
const f = (ms: number, o: Intl.DateTimeFormatOptions) => new Date(ms).toLocaleDateString(undefined, o);
const short = (ms: number) => f(ms, { month: 'short', day: 'numeric' });
const monday = (ms: number) => { const d = new Date(ms); d.setHours(0, 0, 0, 0); d.setDate(d.getDate() - ((d.getDay() + 6) % 7)); return d.getTime(); };
const LABEL = { SUBMITTED: 'Submitted', APPROVED: 'Approved', RETURNED: 'Returned' } as const;

export default function Approvals({ people, rows, expenses, subs, anchor, admin, meId, sole }: { people: Person[]; rows: DetailRow[]; expenses: ExpenseRow[]; subs: Submission[]; anchor: string; admin: boolean; meId: string; sole: boolean }) {
  const router = useRouter();
  const [busy, go] = useTransition();
  const [ready, setReady] = useState(false); // dates are shown in the browser's own timezone, so they are drawn after the page loads
  const [now, setNow] = useState(() => Date.now());
  const [mode, setMode] = useState<Mode>('period');
  const [offset, setOffset] = useState(0);
  const [open, setOpen] = useState<string | null>(null);
  const [ret, setRet] = useState<{ id: string; note: string } | null>(null);
  const [err, setErr] = useState('');
  const [start, setStart] = useState(anchor);
  useEffect(() => { setReady(true); setNow(Date.now()); }, []);

  const p = periodAt(anchor, now, offset);
  const from = mode === 'period' ? p.from : (() => { const d = new Date(monday(now)); d.setDate(d.getDate() + 7 * offset); return d.getTime(); })();
  const days = mode === 'period' ? 14 : 7;
  const to = (() => { const d = new Date(from); d.setDate(d.getDate() + days); return d.getTime(); })();
  const act = (fn: () => Promise<TimeResult>) => go(async () => { const r = await fn(); if ('error' in r) setErr(r.error); else { setErr(''); setRet(null); router.refresh(); } });

  const line = people.map((u) => {
    const mine = rows.filter((r) => r.userId === u.id && r.start >= from && r.start < to);
    const st = periodStats(mine.map((r) => ({ start: r.start, ms: (r.end ?? now) - r.start })), from, days, u.weekly);
    const cents = expenses.filter((x) => x.userId === u.id && x.day >= ymd(from) && x.day <= ymd(to - 1)).reduce((s, x) => s + x.cents, 0);
    return { u, mine, st, cents, sub: subs.find((s) => s.userId === u.id && s.periodStart === p.key) };
  });
  const waiting = mode === 'period' ? line.filter((l) => l.sub?.status === 'SUBMITTED' && (sole || l.u.id !== meId)).length : 0;
  const label = mode === 'period' ? `${short(from)} – ${short(to - 864e5)}` : `${short(from)} – ${short(to - 864e5)}, ${new Date(from).getFullYear()}`;

  const csv = csvCell;
  const download = () => {
    const rowsOut = [['Person', 'Weekly hours', 'Hours', 'Overtime hours', 'Days over', 'Expenses', 'Status', 'Overtime reasons'], ...line.map(({ u, st, cents, sub }) => [u.name, String(u.weekly || ''), (st.total / 3_600_000).toFixed(2), (st.overWeeks.reduce((s, x) => s + x, 0) / 3_600_000).toFixed(2), String(st.overDays.filter(Boolean).length), (cents / 100).toFixed(2), mode === 'period' ? (sub ? LABEL[sub.status] : 'Not submitted') : '', mode === 'period' && sub ? Object.values(sub.reasons).join(' | ') : ''])];
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob(['\ufeff' + rowsOut.map((l) => l.map(csv).join(',')).join('\n')], { type: 'text/csv;charset=utf-8' }));
    a.download = `approvals-${ymd(from)}-to-${ymd(to - 864e5)}.csv`;
    a.click();
    URL.revokeObjectURL(a.href);
  };

  return (
    <div className="page tm-page">
      <div className="page-head">
        <div>
          <h1 className="h1">Approvals</h1>
          <p className="muted" style={{ marginTop: 8 }}>Review submitted timesheets. Pay periods are two weeks, Monday to Sunday.</p>
        </div>
        <div className="head-actions"><button className="btn" onClick={download}>Download CSV</button>{mode === 'period' && <><button className="btn btn-primary" disabled={!waiting || busy} onClick={() => act(() => approveAll(p.key))}>Approve all submitted ({waiting})</button></>}</div>
      </div>

      {ready && <>
        <div className="tm-filters">
          <span className="tm-seg" role="group" aria-label="Range"><button type="button" aria-pressed={mode === 'period'} onClick={() => { setMode('period'); setOffset(0); }}>Pay period</button><button type="button" aria-pressed={mode === 'week'} onClick={() => { setMode('week'); setOffset(0); }}>Week</button></span>
          <span className="tm-range-nav">
            <button type="button" className="btn-ghost" onClick={() => setOffset((o) => o - 1)} aria-label="Previous">‹</button>
            <b>{label}</b>
            <button type="button" className="btn-ghost" onClick={() => setOffset((o) => o + 1)} disabled={offset >= 0} aria-label="Next">›</button>
            {offset !== 0 && <button type="button" className="btn-ghost" onClick={() => setOffset(0)}>Today</button>}
          </span>
          {admin && (
            <span className="tm-range-nav" title="Every pay period is 14 days from this Monday">
              <span className="muted">Periods start from</span>
              <input className="input" type="date" aria-label="First Monday of a pay period" value={start} onChange={(e) => setStart(e.target.value)} />
              {start !== anchor && <button type="button" className="btn-ghost" disabled={busy} onClick={() => act(() => setPeriodStart(start))}>Save</button>}
            </span>
          )}
        </div>
        {err && <p className="cs-err" role="alert">{err}</p>}

        <section className="card tm-detail">
          <table>
            <thead><tr><th>Person</th><th className="tm-d-num">Hours</th><th className="tm-d-num">Expenses</th><th>Flags</th><th>{mode === 'period' ? 'Status' : ''}</th><th /></tr></thead>
            <tbody>
              {line.map(({ u, mine, st, cents, sub }) => {
                const over = st.overWeeks.reduce((s, x) => s + x, 0), daysOver = st.overDays.filter(Boolean).length;
                return [
                  <tr key={u.id} className="ap-row" onClick={() => setOpen(open === u.id ? null : u.id)}>
                    <td><b>{u.name}</b> <small className="muted">{u.weekly ? `${u.weekly} h/week` : 'no limit set'}</small></td>
                    <td className="tm-d-num">{hrs(st.total)}</td>
                    <td className="tm-d-num">{cents ? usd(cents) : ''}</td>
                    <td>{over > 0 && <span className="tm-over">Overtime +{hrs(over)}</span>}{daysOver > 0 && <span className="tm-over">{daysOver} day{daysOver === 1 ? '' : 's'} over</span>}</td>
                    <td>{mode === 'period' && <span className={`ap-chip ${sub ? sub.status : 'NONE'}`}>{sub ? LABEL[sub.status] : mine.length ? 'Not submitted' : 'No time'}</span>}</td>
                    <td className="ap-act" onClick={(e) => e.stopPropagation()}>
                      {mode === 'period' && sub?.status === 'SUBMITTED' && <>{sole || u.id !== meId ? <button type="button" className="btn btn-primary" disabled={busy} onClick={() => act(() => reviewTimesheet({ userId: u.id, periodStart: p.key, decision: 'APPROVE' }))}>Approve</button> : <span className="muted">Needs another reviewer</span>}<button type="button" className="btn-ghost" onClick={() => setRet({ id: u.id, note: '' })}>Return</button></>}
                      {mode === 'period' && sub?.status === 'APPROVED' && <button type="button" className="btn-ghost" onClick={() => setRet({ id: u.id, note: '' })}>Reopen</button>}
                    </td>
                  </tr>,
                  ret?.id === u.id && (
                    <tr key={`${u.id}r`}><td colSpan={6} className="ap-ret">
                      <input className="input" autoFocus aria-label={`Note for ${u.name}`} placeholder={`What should ${u.name} fix?`} value={ret.note} onChange={(e) => setRet({ id: u.id, note: e.target.value })} />
                      <button type="button" className="btn btn-primary" disabled={busy} onClick={() => act(() => reviewTimesheet({ userId: u.id, periodStart: p.key, decision: 'RETURN', note: ret.note }))}>Return timesheet</button>
                      <button type="button" className="btn-ghost" onClick={() => setRet(null)}>Cancel</button>
                    </td></tr>
                  ),
                  open === u.id && (
                    <tr key={`${u.id}d`}><td colSpan={6} className="ap-days">
                      {st.overWeeks.map((o, w) => o > 0 && mode === 'period' ? <div key={`w${w}`} className="ap-day"><span className="ap-d">Week of {short(st.edges[w * 7])}</span><span className="tm-over">+{hrs(o)} over</span><span className="ap-why">{sub ? sub.reasons[`w${ymd(st.edges[w * 7])}`] || 'No reason given' : 'Not submitted yet'}</span></div> : null)}
                      {st.perDay.map((ms, i) => {
                        const d = st.edges[i], logs = mine.filter((r) => r.start >= d && r.start < st.edges[i + 1]);
                        if (!ms && !logs.length) return null;
                        return (
                          <div key={d} className="ap-day">
                            <span className="ap-d">{f(d, { weekday: 'short', month: 'short', day: 'numeric' })}</span>
                            <b className={st.overDays[i] ? 'tm-over-t' : ''}>{hrs(ms)}</b>
                            {st.overDays[i] > 0 && <span className="tm-over">+{hrs(st.overDays[i])} over</span>}
                            {st.overDays[i] > 0 && mode === 'period' && <span className="ap-why">{sub ? sub.reasons[ymd(d)] || 'No reason given' : 'Not submitted yet'}</span>}
                            <span className="muted">{logs.map((r) => `${r.taskName || r.project || 'No task'} ${hrs((r.end ?? now) - r.start)}`).join(' · ')}</span>
                          </div>
                        );
                      })}
                      {!mine.length && <span className="muted">Nothing logged in this range.</span>}
                    </td></tr>
                  ),
                ];
              })}
              {!people.length && <tr><td colSpan={6} className="tm-empty">No active people yet.</td></tr>}
            </tbody>
          </table>
        </section>
      </>}
    </div>
  );
}
