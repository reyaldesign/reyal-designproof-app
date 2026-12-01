import type { Kind } from '@/lib/aiShared';

type T = (s: string, v?: Record<string, string | number>) => string;

/** Social media reviews of several files are carousels, made of images. Website and Food Menu reviews are made of pages. */
export const countText = (t: T, kind: Kind | undefined, n: number) =>
  kind === 'social' ? t(n === 1 ? '{n} image' : '{n} images', { n }) : t(n === 1 ? '{n} page' : '{n} pages', { n });
export const unitLabel = (t: T, kind: Kind | undefined, n: number) => (kind === 'social' ? t('Image {n}', { n }) : t('Page {n}', { n }));
