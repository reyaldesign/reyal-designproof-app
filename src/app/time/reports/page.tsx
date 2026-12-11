import { requireTool } from '@/lib/access';
import { db } from '@/lib/db';
import type { DetailRow, ExpenseRow } from '@/lib/timeShared';
import { pickers } from '../data';
import Reports from './Reports';

const DAYS = 400;

export default async function ReportsPage() {
  const me = await requireTool('TIME');
  const admin = false; // Reports are the person's own hours. Admins review the team on Time approvals.
  const list = await db.timeEntry.findMany({
    where: { ...(admin ? {} : { userId: me.id }), startedAt: { gte: new Date(Date.now() - DAYS * 864e5) } },
    include: { user: { select: { name: true, email: true } } },
    orderBy: { startedAt: 'desc' },
  });
  const rows: DetailRow[] = list.map((r) => ({
    id: r.id, project: r.project, taskId: r.taskId, taskName: r.taskName, note: r.note, tags: r.tags ? r.tags.split(',') : [],
    start: r.startedAt.getTime(), end: r.endedAt?.getTime() ?? null, userId: r.userId, userName: r.user.name || r.user.email.split('@')[0],
  }));
  const spent = await db.timeExpense.findMany({
    where: { ...(admin ? {} : { userId: me.id }), day: { gte: new Date(Date.now() - DAYS * 864e5).toISOString().slice(0, 10) } },
    include: { user: { select: { name: true, email: true } } },
  });
  const expenses: ExpenseRow[] = spent.map((x) => ({ id: x.id, day: x.day, project: x.project, taskId: x.taskId, taskName: x.taskName, description: x.description, cents: x.amountCents, userId: x.userId, userName: x.user.name || x.user.email.split('@')[0] }));
  const people = await db.user.findMany({ where: admin ? {} : { id: me.id }, select: { id: true, weeklyHours: true } });
  const limits = Object.fromEntries(people.map((u) => [u.id, u.weeklyHours]));
  return <Reports rows={rows} expenses={expenses} admin={admin} limits={limits} projects={(await pickers(me.id)).projects} />;
}
