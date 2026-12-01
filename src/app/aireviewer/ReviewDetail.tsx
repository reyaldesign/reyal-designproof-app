'use client';

import { useState } from 'react';
import FocusView from './FocusView';
import { useLang } from './Lang';
import type { ReviewView } from './types';
import { useReviewText } from './useReviewText';
import { countText } from './units';
import { usageText, type Price } from './usage';

const ICON = { pass: '✓', warn: '!', fail: '✕' } as const;

/** One review: the image with numbered markers where the AI thinks problems are, the score, why, and what to fix. A focus view shows every page at full size. */
export default function ReviewDetail({ r, imageUrl, footer, price }: { r: ReviewView; imageUrl: string; footer?: React.ReactNode; price?: Price }) {
  const [hot, setHot] = useState<number | null>(null);
  const [focus, setFocus] = useState(false);
  const [target, setTarget] = useState<{ i: number; n: number } | null>(null);
  const [copied, setCopied] = useState(false);
  const { t, verdict, locale } = useLang();
  const text = useReviewText(r);
  const v = verdict(r.verdict);
  const marked = r.checks.map((c, i) => ({ c, i })).filter((x) => x.c.status !== 'pass' && x.c.location);
  const num = (i: number) => marked.findIndex((m) => m.i === i) + 1;
  const urls = r.pages?.length ? r.pages.map((p) => `/aireviewer/img/${p.file}`) : [imageUrl];
  const pageOf = (c: { location?: { page?: number } }) => Math.min(c.location?.page ?? 0, urls.length - 1);
  const marks = marked.map(({ c, i }) => ({ i, page: pageOf(c), n: num(i), status: c.status as 'warn' | 'fail', title: text.checks[i]?.criterion ?? c.criterion, x: c.location!.x, y: c.location!.y }));
  const used = (r.inputTokens ?? 0) + (r.outputTokens ?? 0) > 0 ? usageText(t, r.inputTokens ?? 0, r.outputTokens ?? 0, price) : '';

  async function copy() {
    try { await navigator.clipboard.writeText(text.actionItems.map((a) => `- ${a}`).join('\n')); setCopied(true); setTimeout(() => setCopied(false), 1600); } catch { /* clipboard blocked */ }
  }
  const openAt = (i: number | null) => { setTarget(i === null ? null : { i, n: Date.now() }); setFocus(true); };

  // Everything beside the image: score, why, what to fix, the checklist. The panel and the focus view both show it.
  const body = (
    <>
      <div className="ai-head">
        <div className={`ai-score ${v.cls}`} style={{ ['--p' as string]: `${r.score}%` }}><b>{r.score}</b></div>
        <div>
          <span className={`ai-verdict ${v.cls}`}>{v.label}</span>
          <div className="ai-fname">{r.filename}</div>
          <div className="ai-sub">{[r.clientName, r.categoryName].filter(Boolean).join(' · ') || t('No client')}{r.createdAt ? ` · ${new Date(r.createdAt).toLocaleString(locale, { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' })}` : ''}</div>
          {(r.uploadedBy || used) && <div className="ai-sub">{[r.uploadedBy && t('by {name}', { name: r.uploadedBy }), used].filter(Boolean).join(' · ')}</div>}
        </div>
      </div>
      {text.state === 'loading' && <p className="ai-note">{t('Translating…')}</p>}
      {text.state === 'failed' && <p className="ai-note">{t('Showing the original English. The translation is not available right now.')}</p>}
      {text.summary && <p className="ai-summary">{text.summary}</p>}
      {text.actionItems.length > 0 && (
        <section>
          <div className="ai-h"><span>{t('What to fix')}</span><button className="ai-link" onClick={copy}>{copied ? t('Copied') : t('Copy list')}</button></div>
          <ul className="ai-fix">{text.actionItems.map((a, i) => <li key={i}>{a}</li>)}</ul>
        </section>
      )}
      <section>
        <div className="ai-h"><span>{t('Checklist')}</span><span className="ai-count">{t('{a} of {b} passed', { a: r.checks.filter((c) => c.status === 'pass').length, b: r.checks.length })}</span></div>
        <ul className="ai-checks">
          {r.checks.map((c, i) => (
            <li key={i} className={`${c.status} ${hot === i ? 'hot' : ''}`} onMouseEnter={() => setHot(i)} onMouseLeave={() => setHot(null)} onClick={() => { if (c.location) openAt(i); }}>
              <i className={`ai-ic ${c.status}`}>{ICON[c.status]}</i>
              <div>
                <b>{text.checks[i]?.criterion ?? c.criterion}{num(i) > 0 && <span className="ai-pin">{num(i)}</span>}</b>
                <span>{text.checks[i]?.comment ?? c.comment}</span>
              </div>
            </li>
          ))}
        </ul>
        {marked.length > 0 && <p className="ai-note">{t("Markers are the AI's best estimate of where a problem is. Treat them as a pointer, not a measurement.")}</p>}
      </section>
    </>
  );

  return (
    <div className="ai-detail">
      <div className="ai-shot">
        <div className="ai-shot-in">
          <img src={urls[0]} alt={r.filename} />
          {marks.filter((m) => m.page === 0).map((m) => (
            <span key={m.i} className={`ai-mark ${m.status} ${hot === m.i ? 'hot' : ''}`} style={{ left: `${m.x * 100}%`, top: `${m.y * 100}%` }} title={m.title} onMouseEnter={() => setHot(m.i)} onMouseLeave={() => setHot(null)}>{m.n}</span>
          ))}
        </div>
      </div>
      <button className="btn ai-focusbtn" onClick={() => openAt(null)}>
        {urls.length > 1 ? `${t('Open focus view')} · ${countText(t, r.kind, urls.length)}` : t('Open focus view')}
      </button>
      {body}
      {footer}
      {focus && <FocusView kind={r.kind} title={r.filename} meta={[[r.clientName, r.categoryName].filter(Boolean).join(' · '), r.uploadedBy && t('by {name}', { name: r.uploadedBy }), r.createdAt && new Date(r.createdAt).toLocaleString(locale, { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' }), used].filter(Boolean).join(' · ')} chip={<span className={`ai-verdict ${v.cls}`}>{r.score} · {v.short}</span>} urls={urls} marks={marks} hot={hot} setHot={setHot} target={target} onClose={() => setFocus(false)} aside={<div className="ai-detail">{body}</div>} />}
    </div>
  );
}
