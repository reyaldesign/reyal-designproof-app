'use client';

import { useRouter } from 'next/navigation';
import { useState, useTransition } from 'react';
import { hrs, periodAt, periodStats, ymd, type ExpenseRow, type Submission, type TimeRow } from '@/lib/timeShared';
import { submitTimesheet } from './actions';

const short = (ms: number) => new Date(ms).toLocaleDateString(undefined, { month: 'short', day: 'numeric' });

/** The pay period card on the Time page: hours, overtime flags, and the Submit button. offset -1 is the period before this one. */
export default function PayBanner({ rows, expenses, anchor, weekly, subs, now, offset }: { rows: TimeRow[]; expenses: ExpenseRow[]; anchor: string; weekly: number; subs: Submission[]; now: number; offset: 0 | -1 }) {
  const router = useRouter();
  const [busy, go] = useTransition();
  const [sure, setSure] = useState(false);
  const [err, setErr] = useState('');
  const [why, setWhy] = useState<Record<string, string>>({}); // typed reasons, keyed by day or week; a returned timesheet starts from its saved ones
  const p = periodAt(anchor, now, offset);
  const sub = subs.find((s) => s.periodStart === p.key);
  const inP = rows.filter((r) => r.start >= p.from && r.start < p.to);
  const st = periodStats(inP.map((r) => ({ start: r.start, ms: (r.end ?? now) - r.start })), p.from, 14, weekly);
  const spent = expenses.filter((x) => x.day >= p.key && x.day <= ymd(p.to - 1)).length;
  const locked = sub?.status === 'SUBMITTED' || sub?.status === 'APPROVED';
  if (offset === -1 && (locked || (!inP.length && !spent))) return null; // the last period only shows when it still needs sending
  const canSubmit = offset === -1 || now >= p.to - 3 * 864e5; // from the last Friday, so days that have not happened are not locked
  const daysOver = st.overDays.filter(Boolean).length;
  const dayName = (ms: number) => new Date(ms).toLocaleDateString(undefined, { weekday: 'short', month: 'short', day: 'numeric' });
  // Each flagged day and week needs a reason before the timesheet can go in.
  const flags = [
    ...st.overWeeks.map((o, w) => (o ? { key: `w${ymd(st.edges[w * 7])}`, label: `Week of ${short(st.edges[w * 7])}`, over: o } : null)),
    ...st.overDays.map((o, i) => (o ? { key: ymd(st.edges[i]), label: dayName(st.edges[i]), over: o } : null)),
  ].filter((x): x is { key: string; label: string; over: number } => !!x);
  const reason = (k: string) => why[k] ?? sub?.reasons[k] ?? '';
  const missing = flags.some((x) => !reason(x.key).trim());
  const submit = () => go(async () => { const r = await submitTimesheet({ periodStart: p.key, from: p.from, to: p.to, flagged: flags.map((x) => x.key), reasons: Object.fromEntries(flags.map((x) => [x.key, reason(x.key)])) }); if ('error' in r) setErr(r.error); else { setErr(''); setSure(false); router.refresh(); } });

  return (
    <section className={`card tm-pay ${sub?.status === 'RETURNED' ? 'is-returned' : ''}`} aria-label={offset ? 'Previous pay period' : 'Pay period'}>
      <div className="tm-pay-main">
        <span className="tm-label">{offset ? 'Previous pay period, not sent yet' : 'Pay period'}</span>
        <b>{short(p.from)} – {short(p.to - 864e5)}</b>
        <span className="tm-pay-hours">{hrs(st.total)}</span>
        {weekly > 0 && <span className="muted">of {weekly * 2} h</span>}
        {st.overWeeks.some(Boolean) && <span className="tm-over">Overtime +{(st.overWeeks.reduce((s, x) => s + x, 0) / 3_600_000).toFixed(2)} h</span>}
        {daysOver > 0 && <span className="tm-over">{daysOver} day{daysOver === 1 ? '' : 's'} over {(weekly / 5).toFixed(2)} h</span>}
      </div>
      {sure && !locked && flags.length > 0 && (
        <div className="tm-why">
          <b>Explain the overtime</b>
          {flags.map((x) => (
            <label key={x.key}><span>{x.label} <em className="tm-over">+{hrs(x.over)}</em></span><input className="input" maxLength={500} placeholder="Why was this needed?" value={reason(x.key)} onChange={(e) => setWhy({ ...why, [x.key]: e.target.value })} /></label>
          ))}
        </div>
      )}
      <div className="tm-pay-side">
        {sub?.status === 'APPROVED' && <span className="tm-ok">Approved{sub.reviewer ? ` by ${sub.reviewer}` : ''}. Locked.</span>}
        {sub?.status === 'SUBMITTED' && <span className="muted">Submitted. Locked until a reviewer approves it.</span>}
        {!locked && !sure && !canSubmit && <span className="muted">You can submit from {new Date(p.to - 3 * 864e5).toLocaleDateString(undefined, { weekday: 'short', month: 'short', day: 'numeric' })}.</span>}
        {!locked && !sure && canSubmit && <button type="button" className="btn btn-primary" onClick={() => setSure(true)}>{sub?.status === 'RETURNED' ? 'Resubmit timesheet' : 'Submit timesheet'}</button>}
        {!locked && sure && <><span className="muted">This locks every log and expense in the period.</span><button type="button" className="btn btn-primary" disabled={busy || missing} onClick={submit}>{busy ? 'Submitting…' : 'Yes, submit'}</button><button type="button" className="btn-ghost" onClick={() => setSure(false)}>Cancel</button></>}
      </div>
      {locked && flags.length > 0 && <p className="tm-pay-note"><b>Overtime reasons:</b> {flags.map((x) => `${x.label}: ${sub?.reasons[x.key] ?? 'none given'}`).join(' · ')}</p>}
      {sub?.status === 'RETURNED' && <p className="tm-pay-note"><b>Returned{sub.reviewer ? ` by ${sub.reviewer}` : ''}:</b> {sub.note}</p>}
      {err && <p className="cs-err tm-pay-note" role="alert">{err}</p>}
    </section>
  );
}
