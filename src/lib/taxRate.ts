/**
 * نرخ مالیات هاردکد نیست (قاعدهٔ مالک): نرخ هر کالا از ERP می‌آید (`taxRatePercent` روی کالا؛ ممکن است ۰، ۱۰، ۱۶ … باشد).
 * ترتیب: نرخ کالا ← نرخ سازمانی تنظیمات (جایگزین صریح) ← «نامشخص» (null؛ نرخ فرضی اعمال نمی‌شود).
 * ۰٪ نرخ معتبر است (کالای معاف) و با «نامشخص» فرق دارد.
 */
export interface TaxProductRef { id?: string; taxRatePercent?: unknown }
export interface TaxLineRef { productId?: string; lineTotal?: unknown; unitPrice?: unknown; quantity?: unknown }

export function nonnegativeAmount(raw: unknown): number | null {
  if (typeof raw !== 'number' && (typeof raw !== 'string' || !/^\d+(?:\.\d+)?$/.test(raw.trim()))) return null;
  const amount = Number(raw);
  return Number.isFinite(amount) && amount >= 0 && amount <= Number.MAX_SAFE_INTEGER ? amount : null;
}

export function quoteLineAmount(line: TaxLineRef): number | null {
  if (line.lineTotal != null && line.lineTotal !== '') return nonnegativeAmount(line.lineTotal);
  const price = nonnegativeAmount(line.unitPrice);
  const quantity = nonnegativeAmount(line.quantity);
  return price === null || quantity === null ? null : nonnegativeAmount(price * quantity);
}

export function normalizeTaxRate(raw: unknown): number | null {
  const rate = nonnegativeAmount(raw);
  return rate !== null && rate <= 100 ? rate : null;
}

export function resolveLineTaxRate(product: TaxProductRef | undefined, orgPercent?: unknown): { rate: number | null; source: 'PRODUCT' | 'ORG' | 'UNKNOWN' } {
  const own = normalizeTaxRate(product?.taxRatePercent);
  if (own !== null) return { rate: own, source: 'PRODUCT' };
  const org = normalizeTaxRate(orgPercent);
  return org !== null ? { rate: org, source: 'ORG' } : { rate: null, source: 'UNKNOWN' };
}

export interface QuoteTaxResult {
  /** جمع مالیات؛ null اگر نرخ حتی یک سطر نامشخص باشد */
  amount: number | null;
  byRate: Array<{ rate: number; taxable: number; tax: number }>;
  unknownLines: number;
}

/** تخفیف کل به‌نسبت مبلغ هر سطر بین سطرها پخش می‌شود؛ مالیات هر سطر با نرخ کالای خودش. */
export function computeQuoteTax(lines: TaxLineRef[], discountAmount: number, productsById: Map<string, TaxProductRef>, orgPercent?: unknown): QuoteTaxResult {
  const amounts = lines.map(quoteLineAmount);
  const missing = amounts.filter(amount => amount === null).length;
  if (missing || nonnegativeAmount(discountAmount) === null) return { amount: null, byRate: [], unknownLines: missing || lines.length };
  const gross = amounts.reduce<number>((sum, amount) => sum + (amount ?? 0), 0);
  if (nonnegativeAmount(gross) === null || discountAmount > gross) return { amount: null, byRate: [], unknownLines: lines.length };
  const discount = discountAmount;
  const groups = new Map<number, number>();
  let unknownLines = 0;
  lines.forEach((l, i) => {
    const amount = amounts[i];
    if (amount === null || amount === 0) return;
    const net = gross > 0 ? amount - discount * (amount / gross) : 0;
    const { rate } = resolveLineTaxRate(l.productId ? productsById.get(l.productId) : undefined, orgPercent);
    if (rate === null) { unknownLines += 1; return; }
    groups.set(rate, (groups.get(rate) || 0) + net);
  });
  const byRate = [...groups.entries()].sort((a, b) => a[0] - b[0]).map(([rate, taxable]) => ({ rate, taxable: Math.round(taxable), tax: Math.round(taxable * rate / 100) }));
  return { amount: unknownLines > 0 ? null : byRate.reduce((s, r) => s + r.tax, 0), byRate, unknownLines };
}
