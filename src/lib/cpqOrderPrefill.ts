import type { DraftQuoteState, ExternalProduct } from '../types';
import { computeOrderBalance, isRialCurrencyCode, normalizeErpPositiveInt } from './cpqEngine.ts';

type ErpOrderLineRecord = Record<string, unknown>;
/** Reject absent or ambiguous ERP identifiers instead of selecting the first product in the catalog. */
export function matchErpOrderProduct<T extends ErpOrderLineRecord>(
  products: readonly T[], line: ErpOrderLineRecord, order: ErpOrderLineRecord
): T | undefined {
  const productKey = String(line.externalProductId ?? line.productId ?? line.productCode ?? line.sku ?? '').trim();
  if (!productKey) return undefined;
  const tenant = String(order.tenantId ?? '').trim();
  const source = String(order.sourceSystemCode ?? '').trim().toUpperCase();
  const candidates = products.filter(product => {
    const productTenant = String(product.tenantId ?? '').trim();
    const productSource = String(product.sourceSystemCode ?? '').trim().toUpperCase();
    return (!tenant || !productTenant || tenant === productTenant)
      && (!source || source === 'CRM' || !productSource || source === productSource)
      && [product.id, product.erpId, product.externalId, product.code, product.sku]
        .some(value => value != null && String(value).trim() === productKey);
  });
  return candidates.length === 1 ? candidates[0] : undefined;
}

export function prefillQuoteLinesFromErpOrder(
  order: Record<string, unknown>,
  products: ExternalProduct[],
  priceClassCode: string
): { lines: DraftQuoteState['lines']; sourceLineCount: number; unmappedCount: number } {
  const sourceLines = Array.isArray(order.lines) ? order.lines as ErpOrderLineRecord[] : [];
  let unmappedCount = 0;
  const lines: DraftQuoteState['lines'] = [];
  for (const source of sourceLines) {
    if (!source || typeof source !== 'object') { unmappedCount += 1; continue; }
    const product = matchErpOrderProduct(products, source, order);
    if (!product) { unmappedCount += 1; continue; }

    const classEntry = product.priceClasses?.[priceClassCode as keyof NonNullable<ExternalProduct['priceClasses']>];
    const classPrice = normalizeErpPositiveInt(classEntry?.unitPrice);
    const classCurrency = classEntry?.currencyCode ?? product.currencyCode ?? order.currencyCode ?? 'IRR';
    const sourceCurrency = source.currencyCode ?? source.currency ?? order.currencyCode ?? 'IRR';
    if (!isRialCurrencyCode(classCurrency) || !isRialCurrencyCode(sourceCurrency) || classPrice === null) { unmappedCount += 1; continue; }

    const unitsPerCarton = normalizeErpPositiveInt(source.unitsPerCarton ?? product.unitsPerCarton);
    const explicitCartons = normalizeErpPositiveInt(source.cartonQuantity);
    const sourceMode = String(source.quantityMode ?? '').toUpperCase();
    if (sourceMode && sourceMode !== 'CARTON' && sourceMode !== 'BASE_UNIT') { unmappedCount += 1; continue; }
    const quantityMode = sourceMode === 'CARTON' || (!sourceMode && explicitCartons !== null && unitsPerCarton !== null)
      ? 'CARTON' as const : 'BASE_UNIT' as const;
    const enteredQuantity = quantityMode === 'CARTON'
      ? (explicitCartons ?? normalizeErpPositiveInt(source.quantity))
      : normalizeErpPositiveInt(source.quantity);
    const quantity = quantityMode === 'CARTON'
      ? (enteredQuantity !== null && unitsPerCarton !== null ? enteredQuantity * unitsPerCarton : null)
      : enteredQuantity;
    if (quantity === null || !Number.isSafeInteger(quantity) || quantity <= 0) { unmappedCount += 1; continue; }

    const sourcePrice = normalizeErpPositiveInt(source.unitPrice ?? source.netUnitPrice);
    const unitPrice = sourcePrice ?? classPrice;
    if (unitPrice === null) { unmappedCount += 1; continue; }
    const lineTotal = quantity * unitPrice;
    if (!Number.isSafeInteger(lineTotal) || lineTotal <= 0) { unmappedCount += 1; continue; }
    const balance = computeOrderBalance([{
      key: 'source',
      comparisonPrice: classPrice,
      currencyCode: 'IRR',
      unitPrice,
      baseQuantity: quantity,
      unitsPerCarton
    }]).lines[0];
    const cost = Number(source.costPrice ?? product.costPrice);
    lines.push({
      productId: product.id,
      productName: product.name,
      productCode: product.sku || product.code || String(source.productCode ?? ''),
      quantity,
      unitPrice,
      costPrice: Number.isFinite(cost) && cost > 0 ? cost : 0,
      lineTotal,
      erpClassUnitPrice: classPrice,
      erpClassCurrencyCode: 'IRR',
      cartonQuantity: quantityMode === 'CARTON' ? enteredQuantity : null,
      unitsPerCarton,
      quantityMode,
      lineVariance: balance.variance,
      balanceStatus: balance.status
    });
  }
  return { lines, sourceLineCount: sourceLines.length, unmappedCount };
}
