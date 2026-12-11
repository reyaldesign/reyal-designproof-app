'use server';

import { revalidatePath } from 'next/cache';
import { requireTool } from '@/lib/access';
import { db } from '@/lib/db';
import { sendFile } from '@/lib/mail';
import { MAX_ENTRY_MS, centsOf, splitTags, type ExpenseInput, type TimeInput, type TimeResult } from '@/lib/timeShared';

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
  await db.timeEntry.deleteMany({ where: { id, userId: me.id } });
  return done();
}

/** Set the total for one client/task on one day from the timesheet grid. from and to are that day's local midnights. */
export async function setCell(i: { project: string; taskId: string; taskName: string; from: number; to: number; minutes: number }): Promise<TimeResult> {
  const me = await requireTool('TIME');
  const { from, to, minutes } = i;
  if (![from, to, minutes].every(Number.isFinite) || to - from < 23 * 3_600_000 || to - from > 25 * 3_600_000) return { error: 'Pick a day.' };
  if (!Number.isInteger(minutes) || minutes < 0 || minutes > 1440) return { error: 'Enter a time between 0:00 and 24:00.' };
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
  await db.timeExpense.deleteMany({ where: { id, userId: me.id } });
  return done();
}
