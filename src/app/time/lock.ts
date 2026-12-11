import { db } from '@/lib/db';
import { DEFAULT_PERIOD_START } from '@/lib/timeShared';

export const getAnchor = async () => (await db.timeSetting.findUnique({ where: { key: 'periodStart' } }))?.value ?? DEFAULT_PERIOD_START;

/** A message when any of these moments falls in a pay period that is submitted or approved, otherwise null. */
export async function lockMsg(userId: string, ...times: number[]) {
  for (const t of times) {
    const s = await db.timeSubmission.findFirst({ where: { userId, status: { in: ['SUBMITTED', 'APPROVED'] }, fromAt: { lte: new Date(t) }, toAt: { gt: new Date(t) } } });
    if (s) return s.status === 'APPROVED' ? 'That pay period is approved and locked.' : 'That pay period is submitted and locked. Ask a reviewer to return it if something needs to change.';
  }
  return null;
}
/** The same check for an expense, which stores a local day like 2026-12-11. Noon keeps it clear of the period edges. */
export const lockDay = (userId: string, ...days: string[]) => lockMsg(userId, ...days.map((d) => new Date(`${d}T12:00:00Z`).getTime()));

/** True when nobody else can review timesheets, so this person may approve their own. */
export async function soleReviewer(meId: string) {
  const roles = (await db.rolePermission.findMany({ where: { tool: 'TIME_APPROVE' } })).map((r) => r.role);
  const others = await db.user.count({ where: { id: { not: meId }, status: 'ACTIVE', OR: [{ role: { in: roles } }, { overrides: { some: { tool: 'TIME_APPROVE', granted: true } } }] } });
  return others === 0;
}
