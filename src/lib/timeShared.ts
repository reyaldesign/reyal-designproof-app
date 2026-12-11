// Browser-safe: used by the Time page and its server actions.
export type TimeRow = { id: string; project: string; taskId: string; taskName: string; note: string; tags: string[]; start: number; end: number | null };
export type DetailRow = TimeRow & { userId: string; userName: string };
export type TimeTask = { id: string; name: string; project: string };
export type TimeInput = { id?: string; project?: string; taskId?: string; taskName?: string; note?: string; tags?: string; start?: number; end?: number | null };
export type TimeResult = { ok: true } | { error: string };

export const MAX_ENTRY_MS = 24 * 3_600_000;

/** 1:05:09 */
export function clock(ms: number) {
  const s = Math.max(0, Math.floor(ms / 1000));
  return `${Math.floor(s / 3600)}:${String(Math.floor(s / 60) % 60).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`;
}
/** Tags typed as "a, b" become ["a", "b"]: trimmed, no repeats, at most 10. */
export const splitTags = (s: string) => [...new Set(s.split(',').map((t) => t.trim().slice(0, 30)).filter(Boolean))].slice(0, 10);

export type ExpenseRow = { id: string; day: string; project: string; taskId: string; taskName: string; description: string; cents: number; userId: string; userName: string };
export type ExpenseInput = { id?: string; day?: string; project?: string; taskId?: string; taskName?: string; description?: string; amount?: string };
/** 1234 becomes $12.34 */
export const usd = (cents: number) => (cents / 100).toLocaleString('en-US', { style: 'currency', currency: 'USD' });
/** "12", "12.5", "$1,200.50" become cents. Anything else is null. */
export function centsOf(text: string): number | null {
  const t = text.replace(/[$,\s]/g, '');
  return /^\d{1,9}(\.\d{1,2})?$/.test(t) ? Math.round(parseFloat(t) * 100) : null;
}
