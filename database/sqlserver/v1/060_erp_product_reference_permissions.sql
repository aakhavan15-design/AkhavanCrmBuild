/* Reading a tenant-wide ERP mirror requires explicit organizational grants.
   Legacy permission definitions and role history remain intact. No role is granted access here. */
SET XACT_ABORT ON;
GO
INSERT core.Permission(PermissionCode,Description)
SELECT p.Code,p.Description FROM (VALUES
 (N'erp.product.sale_price.view',N'مشاهده قیمت فروش و کلاس‌های قیمت مرجع کالا'),
 (N'erp.product.purchase_cost.view',N'مشاهده بهای خرید و بهای تمام‌شده مرجع کالا'),
 (N'erp.inventory.quantity.view',N'مشاهده مقدار و گردش موجودی مرجع'),
 (N'erp.inventory.value.view',N'مشاهده ارزش ریالی موجودی مرجع'),
 (N'erp.mirror.import',N'همگام‌سازی داده‌های مرجع از منبع رسمی')
) AS p(Code,Description)
WHERE NOT EXISTS (SELECT 1 FROM core.Permission prior WHERE prior.PermissionCode=p.Code);
GO
