import { requireAi } from '@/lib/ai';
import { db } from '@/lib/db';
import type { Check, Verdict } from '@/lib/ai';
import { isKind, type PageRef } from '@/lib/aiShared';
import HistoryList, { type HistoryRow } from './HistoryList';

function parse<T>(s: string, fallback: T): T {
  try { return JSON.parse(s) as T; } catch { return fallback; }
}

export default async function HistoryPage() {
  await requireAi('AI_REVIEW');
  const rows = await db.aiReview.findMany({ orderBy: { createdAt: 'desc' }, take: 500, include: { client: { select: { logoFile: true } } } });
  const data: HistoryRow[] = rows.map((r) => ({
    id: r.id, imageFile: r.imageFile, filename: r.originalFilename, score: r.score, verdict: r.verdict as Verdict, summary: r.summary,
    actionItems: parse<string[]>(r.actionItems, []), checks: parse<Check[]>(r.checks, []),
    es: parse<{ es?: HistoryRow['es'] }>(r.translations, {}).es ?? null,
    kind: isKind(r.kind) ? r.kind : 'social', pages: parse<PageRef[]>(r.pages, []),
    uploadedBy: r.uploadedBy, inputTokens: r.inputTokens, outputTokens: r.outputTokens,
    clientName: r.clientName, clientLogo: r.client?.logoFile ?? null, categoryName: r.categoryName, createdAt: r.createdAt.toISOString(),
  }));
  const price = { in: Number(process.env.PRICE_PER_MTOK_INPUT || 2.0), out: Number(process.env.PRICE_PER_MTOK_OUTPUT || 10.0) };
  return <HistoryList rows={data} price={price} />;
}
