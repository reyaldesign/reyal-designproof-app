'use client';

import { useEffect, useRef } from 'react';
import { useLang } from './Lang';

/** Fewer images were chosen than the carousel is set to hold: add more, or go on with what there is. */
export default function CarouselShort({ have, want, onMore, onContinue, onCancel }: { have: number; want: number; onMore: () => void; onContinue: () => void; onCancel: () => void }) {
  const { t } = useLang();
  const dlg = useRef<HTMLDialogElement>(null);
  useEffect(() => { dlg.current?.showModal(); }, []);
  return (
    <dialog ref={dlg} className="dlg ai-ask" onCancel={(e) => { e.preventDefault(); onCancel(); }} onClick={(e) => { if (e.target === dlg.current) onCancel(); }}>
      <h2>{have === 1 ? t('Only 1 image chosen') : t('Only {a} images chosen', { a: have })}</h2>
      <p className="muted">{t('This carousel is set to {n} images. Add more images to complete it, or continue with what you have.', { n: want })}</p>
      <div className="ai-short-count" aria-hidden="true">{Array.from({ length: want }, (_, i) => <i key={i} className={i < have ? 'on' : ''} />)}</div>
      <div className="head-actions" style={{ justifyContent: 'flex-end', flexWrap: 'wrap' }}>
        <button type="button" className="btn-ghost" onClick={onCancel}>{t('Cancel')}</button>
        <button type="button" className="btn" onClick={onContinue}>{have === 1 ? t('Continue with 1 image') : t('Continue with {a} images', { a: have })}</button>
        <button type="button" className="btn btn-primary" onClick={onMore} autoFocus>{t('Add more images')}</button>
      </div>
    </dialog>
  );
}
