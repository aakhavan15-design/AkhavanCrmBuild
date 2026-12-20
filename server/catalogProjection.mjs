// The ERP mirror can carry extra, unmapped columns. Expose a defined projection to catalog readers.
const catalogFields = [
  'id', 'tenantId', 'externalId', 'erpId', 'name', 'code', 'sku', 'category', 'categoryId',
  'brand', 'brandId', 'supplierId', 'supplierName', 'unit', 'unitWeightKg', 'unitsPerCarton',
  'stock', 'minStock', 'stockAsOf', 'source', 'sourceSystemCode', 'sourceModifiedAtUtc',
  'sourceVersion', 'updatedAt', 'createdAt', 'deletedAt', 'active', 'isActive', 'taxRatePercent',
];
const priceFields = ['basePrice', 'unitPrice', 'floorPrice', 'salePrice', 'consumerPrice', 'currency', 'currencyCode'];
const classCodes = Array.from({ length: 5 }, (_, i) => 'PRICE_CLASS_' + (i + 1));
const classFields = ['code', 'unitPrice', 'price', 'label', 'currencyCode'];
const scalar = value => value === null || ['number', 'string', 'boolean'].includes(typeof value);
function pickScalars(record, fields) {
  return Object.fromEntries(fields.filter(key => Object.hasOwn(record, key) && scalar(record[key])).map(key => [key, record[key]]));
}

export function projectCatalogProduct(product, salesPrices) {
  const projection = pickScalars(product, catalogFields);
  if (!salesPrices) return projection;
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
