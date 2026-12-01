/* Attach migration 028's HR tables to the existing tenant policy. */
SET XACT_ABORT ON;
GO
IF NOT EXISTS (
  SELECT 1 FROM sys.security_policies
  WHERE schema_id = SCHEMA_ID(N'security') AND name = N'TenantIsolationPolicy' AND is_enabled = 1
)
  THROW 51580, N'HR tenant isolation requires an enabled tenant security policy.', 1;

DECLARE @tables TABLE (Name sysname PRIMARY KEY);
INSERT INTO @tables VALUES (N'Employee'),(N'Attendance'),(N'LeaveRequest'),(N'OvertimeRequest'),
  (N'MissionRequest'),(N'ApprovalHistory'),(N'TargetAssignment');

DECLARE @name sysname, @target nvarchar(258), @id int, @sql nvarchar(max);
DECLARE @policyId int = OBJECT_ID(N'security.TenantIsolationPolicy');
BEGIN TRANSACTION;
WHILE EXISTS (SELECT 1 FROM @tables)
BEGIN
  SELECT TOP (1) @name = Name FROM @tables ORDER BY Name;
  SET @target = N'hr.' + QUOTENAME(@name);
  SET @id = OBJECT_ID(@target, N'U');
  IF @id IS NULL THROW 51581, N'HR tenant isolation requires all migration 028 tables.', 1;

  IF NOT EXISTS (SELECT 1 FROM sys.security_predicates
    WHERE object_id = @policyId AND target_object_id = @id AND predicate_type_desc = N'FILTER')
  BEGIN
    SET @sql = N'ALTER SECURITY POLICY security.TenantIsolationPolicy '
      + N'ADD FILTER PREDICATE security.fn_TenantAccessPredicate(TenantId) ON hr.' + QUOTENAME(@name);
    EXEC sys.sp_executesql @sql;
  END;
  IF NOT EXISTS (SELECT 1 FROM sys.security_predicates
    WHERE object_id = @policyId AND target_object_id = @id AND operation_desc = N'AFTER INSERT')
  BEGIN
    SET @sql = N'ALTER SECURITY POLICY security.TenantIsolationPolicy '
      + N'ADD BLOCK PREDICATE security.fn_TenantAccessPredicate(TenantId) ON ' + @target + N' AFTER INSERT';
    EXEC sys.sp_executesql @sql;
  END;
  IF NOT EXISTS (SELECT 1 FROM sys.security_predicates
    WHERE object_id = @policyId AND target_object_id = @id AND operation_desc = N'AFTER UPDATE')
  BEGIN
    SET @sql = N'ALTER SECURITY POLICY security.TenantIsolationPolicy '
      + N'ADD BLOCK PREDICATE security.fn_TenantAccessPredicate(TenantId) ON ' + @target + N' AFTER UPDATE';
    EXEC sys.sp_executesql @sql;
  END;

  DELETE FROM @tables WHERE Name = @name;
END;
COMMIT TRANSACTION;
GO
