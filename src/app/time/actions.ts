'use server';

import { revalidatePath } from 'next/cache';
import { requireTool } from '@/lib/access';
import { db } from '@/lib/db';
import { sendFile } from '@/lib/mail';
import { getAnchor, lockDay, lockMsg, soleReviewer } from './lock';
import { MAX_ENTRY_MS, PERIOD_DAYS, centsOf, periodStats, splitTags, type ExpenseInput, type TimeInput, type TimeResult } from '@/lib/timeShared';

const fields = (i: TimeInput) => ({
  project: String(i.project ?? '').trim().slice(0, 120),
  taskId: String(i.taskId ?? '').trim().slice(0, 40),
  taskName: String(i.taskName ?? '').trim().slice(0, 200),
  note: String(i.note ?? '').trim().slice(0, 2000),
  tags: splitTags(String(i.tags ?? '')).join(','),
});
const done = (): TimeResult => { revalidatePath('/time'); return { ok: true }; };

/** Start a timer now. A timer that is already running is stopped first, so there is only ever one. */
export async function startTimer(i: TimeInput): Promise<TimeResult> {
  const me = await requireTool('TIME');
  const now = new Date();
  const locked = await lockMsg(me.id, now.getTime());
  if (locked) return { error: locked };
  await db.$transaction([
    db.timeEntry.updateMany({ where: { userId: me.id, endedAt: null }, data: { endedAt: now } }),
    db.timeEntry.create({ data: { userId: me.id, startedAt: now, ...fields(i) } }),
  ]);
  return done();
}

export async function stopTimer(id: string): Promise<TimeResult> {
  const me = await requireTool('TIME');
  await db.timeEntry.updateMany({ where: { id, userId: me.id, endedAt: null }, data: { endedAt: new Date() } });
  return done();
}

/** Add or edit one entry. end is null for a timer that is still running. */
export async function saveEntry(i: TimeInput): Promise<TimeResult> {
  const me = await requireTool('TIME');
  const start = Number(i.start);
  const end = i.end == null ? null : Number(i.end);
  if (!Number.isFinite(start)) return { error: 'Pick a start date and time.' };
  if (end !== null && !Number.isFinite(end)) return { error: 'Pick an end time.' };
  if (end !== null && end <= start) return { error: 'The end time must be after the start time.' };
  if (end !== null && end - start > MAX_ENTRY_MS) return { error: 'One entry can be 24 hours at most.' };
  if (start > Date.now() + 60_000 || (end !== null && end > Date.now() + 60_000)) return { error: 'Time cannot be in the future.' };
  const old = i.id ? await db.timeEntry.findFirst({ where: { id: i.id, userId: me.id } }) : null;
  const locked = await lockMsg(me.id, start, ...(old ? [old.startedAt.getTime()] : []));
  if (locked) return { error: locked };
  const data = { startedAt: new Date(start), endedAt: end === null ? null : new Date(end), ...fields(i) };
  if (end === null) {
    const other = await db.timeEntry.findFirst({ where: { userId: me.id, endedAt: null, ...(i.id ? { NOT: { id: i.id } } : {}) } });
    if (other) return { error: 'Another timer is running. Stop it first, or give this entry an end time.' };
  }
  if (i.id) {
    const r = await db.timeEntry.updateMany({ where: { id: i.id, userId: me.id }, data });
    if (!r.count) return { error: 'That entry no longer exists.' };
  } else {
    await db.timeEntry.create({ data: { userId: me.id, ...data } });
  }
  return done();
}

export async function deleteEntry(id: string): Promise<TimeResult> {
  const me = await requireTool('TIME');
  const e = await db.timeEntry.findFirst({ where: { id, userId: me.id } });
  const locked = e && (await lockMsg(me.id, e.startedAt.getTime()));
  if (locked) return { error: locked };
  await db.timeEntry.deleteMany({ where: { id, userId: me.id } });
  return done();
}

/** Set the total for one client/task on one day from the timesheet grid. from and to are that day's local midnights. */
export async function setCell(i: { project: string; taskId: string; taskName: string; from: number; to: number; minutes: number }): Promise<TimeResult> {
  const me = await requireTool('TIME');
  const { from, to, minutes } = i;
  if (![from, to, minutes].every(Number.isFinite) || to - from < 23 * 3_600_000 || to - from > 25 * 3_600_000) return { error: 'Pick a day.' };
  if (!Number.isInteger(minutes) || minutes < 0 || minutes > 1440) return { error: 'Enter a time between 0:00 and 24:00.' };
  const locked = await lockMsg(me.id, from + 12 * 3_600_000);
  if (locked) return { error: locked };
  const f = fields(i);
  const mine = await db.timeEntry.findMany({ where: { userId: me.id, project: f.project, taskId: f.taskId, startedAt: { gte: new Date(from), lt: new Date(to) } } });
  const ms = minutes * 60_000;
  const latest = Date.now() + 60_000;
  if (mine.length > 1) return { error: 'That day has several logs for this task. Open the day to edit them.' };
  if (mine.length === 1) {
    const e = mine[0];
    if (!e.endedAt) return { error: 'The timer for this task is running. Stop it first.' };
    if (minutes === 0) await db.timeEntry.delete({ where: { id: e.id } });
    else {
      if (e.startedAt.getTime() + ms > latest) return { error: 'Time cannot be in the future.' };
      await db.timeEntry.update({ where: { id: e.id }, data: { endedAt: new Date(e.startedAt.getTime() + ms) } });
    }
    return done();
  }
  if (minutes === 0) return { ok: true };
  let start = from + 9 * 3_600_000; // new time is logged from 9:00, or earlier today if that would end in the future
  if (start + ms > latest) start = Math.max(from, Date.now() - ms);
  if (start + ms > latest || start + ms > to + 3_600_000) return { error: 'Time cannot be in the future.' };
  await db.timeEntry.create({ data: { userId: me.id, startedAt: new Date(start), endedAt: new Date(start + ms), ...f } });
  return done();
}

/** Email a report the person is looking at, as a CSV file. Only to themselves or a reyaldesign.com address. */
export async function emailReport(i: { to: string; title: string; csv: string }): Promise<TimeResult> {
  const me = await requireTool('TIME');
  const to = String(i.to ?? '').trim().toLowerCase();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(to) || (to !== me.email.toLowerCase() && !to.endsWith('@reyaldesign.com'))) return { error: 'Send it to yourself or to a reyaldesign.com address.' };
  const csv = String(i.csv ?? '');
  if (!csv || csv.length > 2_000_000) return { error: 'This report is empty or too large to email. Narrow the dates and try again.' };
  const title = String(i.title ?? 'Time report').slice(0, 120);
  const err = await sendFile(to, title, `${me.name} sent you this time report from Reyal Design Studio. It is attached as a CSV file that opens in Excel.`, { name: 'time-report.csv', content: csv });
  return err ? { error: err } : { ok: true };
}

/** Add or edit one expense. day is the local day, YYYY-MM-DD; amount is dollars as typed. */
export async function saveExpense(i: ExpenseInput): Promise<TimeResult> {
  const me = await requireTool('TIME');
  const day = String(i.day ?? '');
  if (!/^\d{4}-\d{2}-\d{2}$/.test(day)) return { error: 'Pick a date.' };
  const cents = centsOf(String(i.amount ?? ''));
  if (cents === null || cents <= 0) return { error: 'Enter an amount above zero, like 12.50.' };
  const description = String(i.description ?? '').trim().slice(0, 500);
  if (!description) return { error: 'Describe what it was for.' };
  const f = fields({ project: i.project, taskId: i.taskId, taskName: i.taskName });
  const old = i.id ? await db.timeExpense.findFirst({ where: { id: i.id, userId: me.id } }) : null;
  const locked = await lockDay(me.id, day, ...(old ? [old.day] : []));
  if (locked) return { error: locked };
  const data = { day, project: f.project, taskId: f.taskId, taskName: f.taskName, description, amountCents: cents };
  if (i.id) {
    const r = await db.timeExpense.updateMany({ where: { id: i.id, userId: me.id }, data });
    if (!r.count) return { error: 'That expense no longer exists.' };
  } else {
    await db.timeExpense.create({ data: { userId: me.id, ...data } });
  }
  return done();
}

export async function deleteExpense(id: string): Promise<TimeResult> {
  const me = await requireTool('TIME');
  const x = await db.timeExpense.findFirst({ where: { id, userId: me.id } });
  const locked = x && (await lockDay(me.id, x.day));
  if (locked) return { error: locked };
  await db.timeExpense.deleteMany({ where: { id, userId: me.id } });
  return done();
}

const DAY_MS = 864e5;
const ymdOk = (v: string) => /^\d{4}-\d{2}-\d{2}$/.test(v);

/** Submit one pay period. This locks its logs and expenses until a reviewer approves it or sends it back. */
export async function submitTimesheet(i: { periodStart: string; from: number; to: number; flagged?: string[]; reasons?: Record<string, string> }): Promise<TimeResult> {
  const me = await requireTool('TIME');
  const { from, to } = i;
  if (!ymdOk(String(i.periodStart)) || ![from, to].every(Number.isFinite) || to - from < (PERIOD_DAYS - 1) * DAY_MS || to - from > (PERIOD_DAYS + 1) * DAY_MS) return { error: 'Pick a pay period.' };
  // The period has to line up with the pay period start an admin set, so reviewers always see it.
  const apart = (Date.parse(`${i.periodStart}T00:00:00Z`) - Date.parse(`${await getAnchor()}T00:00:00Z`)) / DAY_MS;
  if (!Number.isInteger(apart) || apart % PERIOD_DAYS !== 0 || Math.abs(from - Date.parse(`${i.periodStart}T00:00:00Z`)) > 15 * 3_600_000) return { error: 'That is not a pay period.' };
  if (Date.now() < to - 3 * DAY_MS - 12 * 3_600_000) return { error: 'You can submit from the last Friday of the pay period.' }; // an early submit would lock days that have not happened
  const mine = { userId: me.id, startedAt: { gte: new Date(from), lt: new Date(to) } };
  if (await db.timeEntry.findFirst({ where: { ...mine, endedAt: null } })) return { error: 'A timer is still running in this pay period. Stop it first.' };
  const days = [from, to - DAY_MS].map((t) => new Date(t).toISOString().slice(0, 10));
  const [logs, spent] = await Promise.all([db.timeEntry.count({ where: mine }), db.timeExpense.count({ where: { userId: me.id, day: { gte: days[0], lte: days[1] } } })]);
  if (!logs && !spent) return { error: 'There is nothing logged in this pay period yet.' };
  // Every flagged day or week needs a reason. The page says which ones are flagged.
  const reasons: Record<string, string> = {};
  const weekly = (await db.user.findUnique({ where: { id: me.id }, select: { weeklyHours: true } }))?.weeklyHours ?? 0;
  const entries = await db.timeEntry.findMany({ where: mine, select: { startedAt: true, endedAt: true } });
  const st = periodStats(entries.map((e) => ({ start: e.startedAt.getTime(), ms: (e.endedAt?.getTime() ?? 0) - e.startedAt.getTime() })), from, PERIOD_DAYS, weekly);
  const dayKey = (n: number) => new Date(Date.parse(`${i.periodStart}T00:00:00Z`) + n * DAY_MS).toISOString().slice(0, 10);
  const must = new Set(i.flagged ?? []); // what the page marked over, plus anything clearly over that it missed
  st.overDays.forEach((o, n) => { if (o > 15 * 60_000) must.add(dayKey(n)); });
  st.overWeeks.forEach((o, w) => { if (o > 15 * 60_000) must.add(`w${dayKey(w * 7)}`); });
  for (const k of [...must].slice(0, 40)) {
    const text = String(i.reasons?.[k] ?? '').trim().slice(0, 500);
    if (!text) return { error: 'Add a reason for every day or week marked over.' };
    reasons[String(k).slice(0, 12)] = text;
  }
  const old = await db.timeSubmission.findUnique({ where: { userId_periodStart: { userId: me.id, periodStart: i.periodStart } } });
  if (old && old.status !== 'RETURNED') return { error: old.status === 'APPROVED' ? 'This pay period is already approved.' : 'This pay period is already submitted.' };
  const data = { fromAt: new Date(from), toAt: new Date(to), status: 'SUBMITTED', note: '', reasons: JSON.stringify(reasons), submittedAt: new Date(), reviewedAt: null, reviewerName: '' };
  await db.timeSubmission.upsert({ where: { userId_periodStart: { userId: me.id, periodStart: i.periodStart } }, update: data, create: { userId: me.id, periodStart: i.periodStart, ...data } });
  revalidatePath('/time', 'layout');
  return { ok: true };
}

/** A reviewer approves a submitted timesheet, or returns it with a note so the person can fix it. */
export async function reviewTimesheet(i: { userId: string; periodStart: string; decision: 'APPROVE' | 'RETURN'; note?: string }): Promise<TimeResult> {
  const me = await requireTool('TIME_APPROVE');
  const sub = await db.timeSubmission.findUnique({ where: { userId_periodStart: { userId: i.userId, periodStart: i.periodStart } } });
  if (!sub) return { error: 'That timesheet has not been submitted.' };
  const note = String(i.note ?? '').trim().slice(0, 1000);
  if (i.decision === 'RETURN' && !note) return { error: 'Tell them what to fix.' };
  if (i.decision === 'APPROVE' && sub.status !== 'SUBMITTED') return { error: 'Only a submitted timesheet can be approved.' };
  if (i.decision === 'APPROVE' && i.userId === me.id && !(await soleReviewer(me.id))) return { error: 'Another reviewer needs to approve your own timesheet.' };
  await db.timeSubmission.update({ where: { id: sub.id }, data: { status: i.decision === 'APPROVE' ? 'APPROVED' : 'RETURNED', note: i.decision === 'APPROVE' ? '' : note, reviewedAt: new Date(), reviewerName: me.name || me.email.split('@')[0] } });
  revalidatePath('/time', 'layout');
  return { ok: true };
}

export async function approveAll(periodStart: string): Promise<TimeResult> {
  const me = await requireTool('TIME_APPROVE');
  if (!ymdOk(periodStart)) return { error: 'Pick a pay period.' };
  const own = (await soleReviewer(me.id)) ? {} : { userId: { not: me.id } }; // your own timesheet needs someone else
  await db.timeSubmission.updateMany({ where: { periodStart, status: 'SUBMITTED', ...own }, data: { status: 'APPROVED', reviewedAt: new Date(), reviewerName: me.name || me.email.split('@')[0] } });
  revalidatePath('/time', 'layout');
  return { ok: true };
}

/** The Monday a pay period starts on. Only admins set it. */
export async function setPeriodStart(day: string): Promise<TimeResult> {
  const me = await requireTool('TIME_APPROVE');
  if (me.role !== 'ADMIN') return { error: 'Only an admin can change the pay period.' };
  if (!ymdOk(day) || new Date(`${day}T00:00:00Z`).getUTCDay() !== 1) return { error: 'Pick a Monday.' };
  if (await db.timeSubmission.count()) {
    const apart = (Date.parse(`${day}T00:00:00Z`) - Date.parse(`${await getAnchor()}T00:00:00Z`)) / DAY_MS;
    if (apart % PERIOD_DAYS !== 0) return { error: `Timesheets were already submitted, so the start has to be a whole number of two-week periods from ${await getAnchor()}.` };
  }
  await db.timeSetting.upsert({ where: { key: 'periodStart' }, update: { value: day }, create: { key: 'periodStart', value: day } });
  revalidatePath('/time', 'layout');
  return { ok: true };
}
