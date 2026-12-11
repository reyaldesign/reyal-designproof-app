import { requireTool } from '@/lib/access';
import { db } from '@/lib/db';
import type { ExpenseRow, TimeRow } from '@/lib/timeShared';
import { pickers } from './data';
import TimeApp from './TimeApp';

const DAYS = 400; // how far back the page loads; older days show as empty

export default async function TimePage() {
  const me = await requireTool('TIME');
  const rows: TimeRow[] = (await db.timeEntry.findMany({ where: { userId: me.id, startedAt: { gte: new Date(Date.now() - DAYS * 864e5) } }, orderBy: { startedAt: 'asc' } }))
    .map((r) => ({ id: r.id, project: r.project, taskId: r.taskId, taskName: r.taskName, note: r.note, tags: r.tags ? r.tags.split(',') : [], start: r.startedAt.getTime(), end: r.endedAt?.getTime() ?? null }));
  const expenses: ExpenseRow[] = (await db.timeExpense.findMany({ where: { userId: me.id, day: { gte: new Date(Date.now() - DAYS * 864e5).toISOString().slice(0, 10) } }, orderBy: { day: 'asc' } }))
    .map((e) => ({ id: e.id, day: e.day, project: e.project, taskId: e.taskId, taskName: e.taskName, description: e.description, cents: e.amountCents, userId: e.userId, userName: me.name }));
  return <TimeApp rows={rows} expenses={expenses} {...(await pickers(me.id))} />;
}
