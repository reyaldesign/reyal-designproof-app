import { requireTool } from '@/lib/access';
import { db } from '@/lib/db';
import { parseReasons, type ExpenseRow, type Submission, type SubStatus, type TimeRow } from '@/lib/timeShared';
import { pickers } from './data';
import { getAnchor } from './lock';
import TimeApp from './TimeApp';

const DAYS = 400; // how far back the page loads; older days show as empty

export default async function TimePage() {
  const me = await requireTool('TIME');
  const rows: TimeRow[] = (await db.timeEntry.findMany({ where: { userId: me.id, startedAt: { gte: new Date(Date.now() - DAYS * 864e5) } }, orderBy: { startedAt: 'asc' } }))
    .map((r) => ({ id: r.id, project: r.project, taskId: r.taskId, taskName: r.taskName, note: r.note, tags: r.tags ? r.tags.split(',') : [], start: r.startedAt.getTime(), end: r.endedAt?.getTime() ?? null }));
  const expenses: ExpenseRow[] = (await db.timeExpense.findMany({ where: { userId: me.id, day: { gte: new Date(Date.now() - DAYS * 864e5).toISOString().slice(0, 10) } }, orderBy: { day: 'asc' } }))
    .map((e) => ({ id: e.id, day: e.day, project: e.project, taskId: e.taskId, taskName: e.taskName, description: e.description, cents: e.amountCents, userId: e.userId, userName: me.name }));
  const subs: Submission[] = (await db.timeSubmission.findMany({ where: { userId: me.id } })).map((s) => ({ userId: s.userId, periodStart: s.periodStart, status: s.status as SubStatus, note: s.note, reviewer: s.reviewerName, reasons: parseReasons(s.reasons) }));
  const weekly = (await db.user.findUnique({ where: { id: me.id }, select: { weeklyHours: true } }))?.weeklyHours ?? 0;
  return <TimeApp rows={rows} expenses={expenses} anchor={await getAnchor()} weekly={weekly} subs={subs} {...(await pickers(me.id))} />;
}
