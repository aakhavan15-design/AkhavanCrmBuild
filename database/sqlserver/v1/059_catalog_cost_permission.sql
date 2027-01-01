/* Catalog cost evidence is tenant-wide. Define the permission without assigning it to roles. */
SET XACT_ABORT ON;
GO
IF NOT EXISTS (SELECT 1 FROM core.Permission WHERE PermissionCode=N'catalog.cost.view')
    INSERT core.Permission(PermissionCode,Description)
    VALUES(N'catalog.cost.view',N'مشاهده بهای تمام‌شده و ارزش ریالی موجودی کاتالوگ سازمان');
GO
