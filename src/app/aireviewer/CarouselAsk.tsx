'use client';

import { useEffect, useRef } from 'react';
import { CAROUSEL_MAX } from '@/lib/aiShared';
import { useLang } from './Lang';

/** Before choosing images for a carousel: how many images go into each review. Dropped files are already chosen, so the button just adds them. */
export default function CarouselAsk({ n, setN, dropped, onConfirm, onCancel }: { n: number; setN: (n: number) => void; dropped: number; onConfirm: () => void; onCancel: () => void }) {
  const { t } = useLang();
  const dlg = useRef<HTMLDialogElement>(null);
  useEffect(() => { dlg.current?.showModal(); }, []);
  const clamp = (v: number) => Math.min(CAROUSEL_MAX, Math.max(2, Math.round(v) || 2));
  return (
    <dialog ref={dlg} className="dlg ai-ask" onCancel={(e) => { e.preventDefault(); onCancel(); }} onClick={(e) => { if (e.target === dlg.current) onCancel(); }}>
      <h2>{t('How many images are in this carousel?')}</h2>
      <p className="muted">{t('Each review will hold this many images, in the order you choose them. Pick more files than that and they are split into several reviews.')}</p>
      <div className="ai-stepper" role="group" aria-label={t('Images per review')}>
        <button type="button" onClick={() => setN(clamp(n - 1))} disabled={n <= 2} aria-label={t('Fewer images')}>−</button>
        <input type="number" min={2} max={CAROUSEL_MAX} value={n} onChange={(e) => setN(clamp(Number(e.target.value)))} aria-label={t('Images per review')} />
        <button type="button" onClick={() => setN(clamp(n + 1))} disabled={n >= CAROUSEL_MAX} aria-label={t('More images')}>+</button>
      </div>
      <p className="muted ai-ask-note">{dropped === 1 ? t('1 image dropped.') : dropped ? t('{a} images dropped. They will be split into groups of {n}.', { a: dropped, n }) : t('Between 2 and {max} images.', { max: CAROUSEL_MAX })}</p>
      <div className="head-actions" style={{ justifyContent: 'flex-end' }}>
        <button type="button" className="btn-ghost" onClick={onCancel}>{t('Cancel')}</button>
        <button type="button" className="btn btn-primary" onClick={onConfirm} autoFocus>{dropped ? t('Add images') : t('Choose images')}</button>
      </div>
    </dialog>
  );
}
