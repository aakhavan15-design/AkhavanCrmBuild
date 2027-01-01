// Agreed selling prices are transaction terms. Embedded ERP reference prices and costs have separate grants.
import { isDeepStrictEqual } from 'node:util';

export const storedQuoteVersion = Symbol('storedQuoteVersion');
const costKeys = new Set(['costPrice', 'unitCost', 'purchasePrice', 'productCosts', 'totalCost', 'grossProfit',
  'profitAmount', 'grossMarginAmount', 'grossMarginPercent', 'marginAmount', 'marginPercent', 'marginCompleteness']);
const priceKeys = new Set(['erpClassUnitPrice', 'basePrice', 'productBasePrices', 'floorPrice', 'priceClasses',
  'lineVariance', 'balanceStatus', 'orderBalance', 'orderBalanceState']);
const privateKey = (key, access) => (!access.cost && costKeys.has(key)) || (!access.sales && priceKeys.has(key));
const plain = value => value !== null && typeof value === 'object' && !Array.isArray(value);

function project(value, access) {
  if (Array.isArray(value)) return value.map(item => project(item, access));
  if (!plain(value)) return value;
  return Object.fromEntries(Object.entries(value).filter(([key]) => key !== 'erpReviewVersion' && !privateKey(key, access))
    .map(([key, item]) => [key, project(item, access)]));
}

export function readableQuote(quote, access, version) {
  if (access.cost && access.sales) return quote;
  return { ...project(quote, access), ...(!access.cost ? { marginCompleteness: 'UNKNOWN' } : {}),
    erpReviewVersion: String(version) };
}

// Restore hidden server evidence only for the same line and product. Never accept hidden values from clients.
export function writableQuote(incoming, prior, access) {
  function restore(next, previous) {
    if (Array.isArray(next)) {
      const byId = new Map((Array.isArray(previous) ? previous : []).filter(row => plain(row) && row.id).map(row => [row.id, row]));
      return next.map(row => {
        const old = plain(row) ? byId.get(row.id) : undefined;
        return restore(row, old && old.productId === row.productId ? old : undefined);
      });
    }
    if (!plain(next)) {
      if (plain(previous)) {
        const hidden = restore({}, previous);
        if (Object.keys(hidden).length) return hidden;
      }
      return next;
    }
    const entries = [];
    // Preserve JSON field order for the SQL checks on unchanged commercial documents.
    for (const key of new Set([...Object.keys(previous ?? {}), ...Object.keys(next)])) {
      if (key === 'erpReviewVersion') continue;
      if (privateKey(key, access)) {
        if (previous && Object.hasOwn(previous, key)) entries.push([key, previous[key]]);
      } else if (Object.hasOwn(next, key)) entries.push([key, restore(next[key], previous?.[key])]);
      else if (plain(previous?.[key])) {
        const hidden = restore({}, previous[key]);
        if (Object.keys(hidden).length) entries.push([key, hidden]);
      }
    }
    return Object.fromEntries(entries);
  }
  const result = restore(incoming, prior);
  if (!access.cost && (!prior || !isDeepStrictEqual(result.lines, prior.lines) ||
      ['totalAmount','discountAmount','taxAmount'].some(key => result[key] !== prior[key]))) {
    delete result.marginPercent;
    result.marginCompleteness = 'UNKNOWN';
  }
  if (!access.sales && prior && !isDeepStrictEqual(result.lines, prior.lines)) {
    delete result.orderBalance;
    result.orderBalanceState = 'UNKNOWN';
  }
  return result;
}
