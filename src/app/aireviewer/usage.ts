export type Price = { in: number; out: number };

/** "1,523 in / 417 out · about $0.04". The cost is an estimate from the price settings, not a bill. */
export function usageText(t: (s: string, v?: Record<string, string | number>) => string, inTok: number, outTok: number, price?: Price) {
  const base = t('{a} in / {b} out', { a: inTok.toLocaleString(), b: outTok.toLocaleString() });
  if (!price) return base;
  const cost = (inTok / 1e6) * price.in + (outTok / 1e6) * price.out;
  return `${base} · ${t('about {c}', { c: cost < 0.01 ? '<$0.01' : `$${cost.toFixed(2)}` })}`;
}
