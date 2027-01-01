// CRM consumes ERP product records. Redact unmapped columns before an interactive snapshot leaves the server.
export const ERP_REFERENCE_READS = Object.freeze({
  sales: 'erp.product.sale_price.view',
  cost: 'erp.product.purchase_cost.view',
  stock: 'erp.inventory.quantity.view',
  value: 'erp.inventory.value.view',
});
export async function erpReferenceAccess(hasGrant) {
  const entries = await Promise.all(Object.entries(ERP_REFERENCE_READS).map(async ([field, code]) =>
    [field, await hasGrant(code)]));
  return Object.fromEntries(entries);
}

const referenceFields = [
  'id', 'tenantId', 'externalId', 'erpId', 'name', 'code', 'sku', 'category', 'categoryId',
  'brand', 'brandId', 'supplierId', 'supplierName', 'unit', 'unitWeightKg', 'unitsPerCarton',
  'entityType', 'isErpMirror', 'readOnlySource', 'isDemo', 'source', 'sourceSystemCode', 'sourceModifiedAtUtc',
  'sourceVersion', 'updatedAt', 'createdAt', 'deletedAt', 'active', 'isActive', 'taxRatePercent',
];
const priceFields = ['basePrice', 'unitPrice', 'floorPrice', 'salePrice', 'consumerPrice', 'currency', 'currencyCode'];
const classCodes = Array.from({ length: 5 }, (_, i) => 'PRICE_CLASS_' + (i + 1));
const classFields = ['code', 'unitPrice', 'price', 'label', 'currencyCode'];
const scalar = value => value === null || ['number', 'string', 'boolean'].includes(typeof value);
function pickScalars(record, fields) {
  return Object.fromEntries(fields.filter(key => Object.hasOwn(record, key) && scalar(record[key])).map(key => [key, record[key]]));
}

export function projectErpProduct(product, access) {
  const projection = pickScalars(product, referenceFields);
  if (access.stock) Object.assign(projection, pickScalars(product, ['stock', 'minStock', 'stockAsOf', 'quantityOnHand', 'quantityReserved']));
  if (access.value) Object.assign(projection, pickScalars(product, ['inventoryValueFifo', 'inventoryValue', 'currencyCode']));
  if (access.cost) Object.assign(projection, pickScalars(product, ['costPrice', 'purchasePrice', 'unitCost', 'lastPurchasePrice', 'currencyCode']));
  if (!access.sales) return projection;
  Object.assign(projection, pickScalars(product, priceFields));
  for (let i = 1; i <= 5; i++) {
    Object.assign(projection, pickScalars(product, ['priceClass' + i, 'priceClass' + i + 'Label']));
  }
  const classes = product.priceClasses;
  if (Array.isArray(classes)) {
    projection.priceClasses = classes.filter(row => row && classCodes.includes(row.code)).map(row => pickScalars(row, classFields));
  } else if (classes && typeof classes === 'object') {
    projection.priceClasses = Object.fromEntries(Object.entries(classes)
      .filter(([code, value]) => classCodes.includes(code) && value != null)
      .map(([code, value]) => [code, scalar(value) ? value : pickScalars(value, classFields)]));
  }
  return projection;
}

export function projectErpCost(row) {
  return pickScalars(row, [...referenceFields, 'externalProductId', 'productId', 'effectiveFrom', 'effectiveTo',
    'unitCost', 'costPrice', 'purchasePrice', 'amount', 'currencyCode', 'costMethodCode', 'syncedAtUtc']);
}

export function projectStockMovement(row, access) {
  const result = pickScalars(row, ['id', 'tenantId', 'productId', 'warehouseId', 'date', 'type',
    'qty', 'quantity', 'unit', 'ref', 'source', 'sourceSystemCode', 'externalId', 'sourceModifiedAtUtc']);
  if (access.cost) Object.assign(result, pickScalars(row, ['unitCost', 'costPrice', 'currencyCode']));
  if (access.value) Object.assign(result, pickScalars(row, ['totalCost', 'amount', 'currencyCode']));
  return result;
}
