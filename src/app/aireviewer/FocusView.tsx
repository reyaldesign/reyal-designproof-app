'use client';

import { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import type { Kind } from '@/lib/aiShared';
import { useLang } from './Lang';
import { countText, unitLabel } from './units';

export type FocusMark = { i: number; page: number; n: number; status: 'warn' | 'fail'; title: string; x: number; y: number };

/** A review in a full-screen popup: every page in one scrolling column with its markers, and the score and checklist beside it. */
export default function FocusView({ kind, title, meta, chip, urls, marks, hot, setHot, target, onClose, aside }: {
  kind?: Kind; title: string; meta: string; chip: React.ReactNode; urls: string[]; marks: FocusMark[]; hot: number | null; setHot: (i: number | null) => void;
  target: { i: number; n: number } | null; onClose: () => void; aside: React.ReactNode;
}) {
  const { t } = useLang();
  const [root, setRoot] = useState<Element | null>(null);

  // Drawn inside the studio wrapper (the colors live there), and the page behind stops scrolling while it is open.
  useEffect(() => {
    setRoot(document.querySelector('.studio') ?? document.body);
    const key = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose(); };
    document.addEventListener('keydown', key);
    const prev = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => { document.removeEventListener('keydown', key); document.body.style.overflow = prev; };
  }, [onClose]);

  // Choosing a checklist item scrolls its marker into view.
  useEffect(() => {
    if (target) document.getElementById(`ai-mk-${target.i}`)?.scrollIntoView({ block: 'center', behavior: 'smooth' });
  }, [target, root]);

  if (!root) return null;
  return createPortal(
    <div className="ai-focus" role="dialog" aria-modal="true" aria-label={title}>
      <div className="ai-focus-bar">
        {chip}
        <div className="ai-focus-title">
          <b title={title}>{title}</b>
          <span className="muted">{[meta, countText(t, kind, urls.length)].filter(Boolean).join(' · ')}</span>
        </div>
        <button onClick={onClose} autoFocus>{t('Close')}</button>
      </div>
      <div className="ai-focus-body">
        <div className="ai-focus-pages">
          {urls.map((u, p) => (
            <figure key={p} className="ai-fpage">
              {urls.length > 1 && <figcaption>{unitLabel(t, kind, p + 1)}</figcaption>}
              <div className="ai-fshot">
                <img src={u} alt={unitLabel(t, kind, p + 1)} loading={p > 1 ? 'lazy' : 'eager'} />
                {marks.filter((m) => m.page === p).map((m) => (
                  <span
                    key={`${m.i}-${target?.i === m.i ? target.n : 0}`}
                    id={`ai-mk-${m.i}`}
                    className={`ai-mark ${m.status} ${hot === m.i ? 'hot' : ''} ${target?.i === m.i ? 'pulse' : ''}`}
                    style={{ left: `${m.x * 100}%`, top: `${m.y * 100}%` }}
                    title={m.title}
                    onMouseEnter={() => setHot(m.i)}
                    onMouseLeave={() => setHot(null)}
                  >{m.n}</span>
                ))}
              </div>
            </figure>
          ))}
        </div>
        <div className="ai-focus-aside">{aside}</div>
      </div>
    </div>,
    root,
  );
}
