import { requireTool } from '@/lib/access';
import { db } from '@/lib/db';
import { parseReasons, type DetailRow, type ExpenseRow, type Submission, type SubStatus } from '@/lib/timeShared';
import { getAnchor, soleReviewer } from '../lock';
import Approvals, { type Person } from './Approvals';

const DAYS = 400;

export default async function ApprovalsPage() {
  const me = await requireTool('TIME_APPROVE');
  const since = new Date(Date.now() - DAYS * 864e5);
  const [users, entries, spent, subs] = await Promise.all([
    db.user.findMany({ where: { status: 'ACTIVE' }, orderBy: { createdAt: 'asc' }, select: { id: true, name: true, email: true, weeklyHours: true } }),
    db.timeEntry.findMany({ where: { startedAt: { gte: since } }, orderBy: { startedAt: 'asc' } }),
    db.timeExpense.findMany({ where: { day: { gte: since.toISOString().slice(0, 10) } } }),
    db.timeSubmission.findMany(),
  ]);
  const people: Person[] = users.map((u) => ({ id: u.id, name: u.name || u.email.split('@')[0], weekly: u.weeklyHours }));
  const name = new Map(people.map((p) => [p.id, p.name]));
  const rows: DetailRow[] = entries.map((r) => ({ id: r.id, project: r.project, taskId: r.taskId, taskName: r.taskName, note: r.note, tags: [], start: r.startedAt.getTime(), end: r.endedAt?.getTime() ?? null, userId: r.userId, userName: name.get(r.userId) ?? '' }));
  const expenses: ExpenseRow[] = spent.map((x) => ({ id: x.id, day: x.day, project: x.project, taskId: x.taskId, taskName: x.taskName, description: x.description, cents: x.amountCents, userId: x.userId, userName: name.get(x.userId) ?? '' }));
  const submissions: Submission[] = subs.map((s) => ({ userId: s.userId, periodStart: s.periodStart, status: s.status as SubStatus, note: s.note, reviewer: s.reviewerName, reasons: parseReasons(s.reasons) }));
  return <Approvals people={people} rows={rows} expenses={expenses} subs={submissions} anchor={await getAnchor()} admin={me.role === 'ADMIN'} meId={me.id} sole={await soleReviewer(me.id)} />;
}
