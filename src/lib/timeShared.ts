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

// Pay periods and the hours limit.
export const PERIOD_DAYS = 14;
/** A Monday. Every pay period is 14 days from it. An admin sets the real one. */
export const DEFAULT_PERIOD_START = '2026-12-07';
export type SubStatus = 'SUBMITTED' | 'APPROVED' | 'RETURNED';
export type Submission = { userId: string; periodStart: string; status: SubStatus; note: string; reviewer: string; reasons: Record<string, string> };
/** Reasons are stored as JSON text. Anything unreadable becomes no reasons. */
export function parseReasons(json: string): Record<string, string> { try { const o = JSON.parse(json); return o && typeof o === 'object' ? Object.fromEntries(Object.entries(o).filter(([, v]) => typeof v === 'string')) as Record<string, string> : {}; } catch { return {}; } }
export const ymd = (ms: number) => { const d = new Date(ms); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };
/** The 14-day pay period holding now, moved by offset periods. from and to are local midnights. */
export function periodAt(anchor: string, now: number, offset = 0) {
  const a = new Date(`${anchor}T00:00`);
  const t = new Date(now); t.setHours(0, 0, 0, 0);
  const n = Math.floor(Math.round((t.getTime() - a.getTime()) / 864e5) / PERIOD_DAYS) + offset;
  const f = new Date(a); f.setDate(f.getDate() + n * PERIOD_DAYS);
  const e = new Date(f); e.setDate(e.getDate() + PERIOD_DAYS);
  return { key: ymd(f.getTime()), from: f.getTime(), to: e.getTime() };
}
export const dayLimitMs = (weekly: number) => (weekly > 0 ? (weekly / 5) * 3_600_000 : 0); // 0 means no limit
export const weekLimitMs = (weekly: number) => (weekly > 0 ? weekly * 3_600_000 : 0);
/** Hours per day and per Monday week over `days` days from `from`, and how far each day and week is over the limit. */
export function periodStats(items: { start: number; ms: number }[], from: number, days: number, weekly: number) {
  const edges = Array.from({ length: days + 1 }, (_, i) => { const d = new Date(from); d.setDate(d.getDate() + i); return d.getTime(); });
  const perDay = edges.slice(0, -1).map((a, i) => items.filter((x) => x.start >= a && x.start < edges[i + 1]).reduce((s, x) => s + x.ms, 0));
  const weeks = Array.from({ length: Math.ceil(days / 7) }, (_, w) => perDay.slice(w * 7, w * 7 + 7).reduce((s, x) => s + x, 0));
  const dl = dayLimitMs(weekly), wl = weekLimitMs(weekly);
  return { edges, perDay, weeks, total: perDay.reduce((s, x) => s + x, 0), overDays: perDay.map((x) => (dl && x > dl ? x - dl : 0)), overWeeks: weeks.map((x) => (wl && x > wl ? x - wl : 0)) };
}
/** 4500000 becomes "1.25 h" */
export const hrs = (ms: number) => `${(ms / 3_600_000).toFixed(2)} h`;

/** One CSV cell, quoted. A cell that starts with = + - @ gets a ' in front so Excel shows it as text and never runs it as a formula. */
export const csvCell = (v: string) => `"${(/^[=+\-@\t\r]/.test(v) ? `'${v}` : v).replace(/"/g, '""')}"`;
