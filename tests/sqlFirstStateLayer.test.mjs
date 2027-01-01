// Contract tests for the SQL-first state layer: classification, diff, merge, integrity, entity service, and a full
// client<->server round trip using the real StateSyncEngine against the real entity service (memory driver).
import assert from 'node:assert/strict';
import test from 'node:test';
import fs from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import {
  classify, recordId, splitState, buildHashIndex, diffAgainstIndex, applyToIndex, mergeSnapshot, checkIntegrity, profileCollections,
  PRIVATE_PERSONNEL_COLLECTIONS, stripPrivatePersonnel,
} from '../src/lib/stateModel.mjs';
import { StateSyncEngine } from '../src/services/stateSync.ts';
import { createEntityService, MemoryEntityDriver, FileEntityDriver, MssqlEntityDriver } from '../server/entityStore.mjs';

const registry = JSON.parse(fs.readFileSync(new URL('../src/config/stateCollections.json', import.meta.url), 'utf8'));
const allow = async () => true;
const auth = { tenantId: 'tenant-1', userId: 'user-1' };

const sampleState = () => ({
  currentUserId: 'u1', schemaVersion: 19, draftQuote: { x: 1 },
  users: [{ id: 'u1', name: 'علی' }, { id: 'u2', name: 'سارا' }],
  accounts: [{ id: 'a1', name: 'فراگستر', ownerId: 'u1' }, { id: 'a2', name: 'نوین', ownerId: 'u2' }],
  tasks: [{ id: 't1', title: 'پیگیری', accountId: 'a1', assigneeId: 'u1' }],
  invoices: [{ id: 'i1', accountId: 'a1', totalAmount: 100 }],
  auditLogs: [{ id: 'l1', action: 'X' }, { id: 'l2', action: 'Y' }],
  coaMirror: [{ code: '1101', title: 'صندوق' }],
  settings: { locale: { calendar: 'jalali' } },
  noIdList: [{ a: 1 }, { a: 2 }],
});

test('classify: collections, singletons and local-only keys', () => {
  const s = sampleState();
  assert.equal(classify('accounts', s.accounts, registry), 'collection');
  assert.equal(classify('coaMirror', s.coaMirror, registry), 'collection');          // custom idField = code
  assert.equal(classify('settings', s.settings, registry), 'singleton');
  assert.equal(classify('noIdList', s.noIdList, registry), 'singleton');             // never lose data lacking ids
  assert.equal(classify('currentUserId', s.currentUserId, registry), 'local');
  assert.equal(classify('draftQuote', s.draftQuote, registry), 'local');
  assert.equal(classify('x', [{ id: 'a' }, { id: 'a' }], registry), 'singleton');    // duplicate ids -> never collide silently
});

test('diff: only changed/new/removed records are sent, append-only logs are never deleted', () => {
  const s = sampleState();
  const index = buildHashIndex(splitState(s, registry));
  assert.equal(diffAgainstIndex(index, s, registry).count, 0);
  const next = structuredClone(s);
  next.accounts[0].name = 'تغییر';
  next.accounts.push({ id: 'a3', name: 'جدید' });
  next.tasks = [];
  next.auditLogs = next.auditLogs.slice(-1);                                          // local cap trimming
  next.settings.locale.calendar = 'gregorian';
  next.currentUserId = 'u2';                                                          // local only
  const d = diffAgainstIndex(index, next, registry);
  assert.deepEqual(d.upserts.accounts.map(r => r.id).sort(), ['a1', 'a3']);
  assert.deepEqual(d.deletes.tasks, ['t1']);
  assert.equal(d.deletes.auditLogs, undefined);
  assert.ok(d.singletons.settings);
  assert.equal(d.singletons.currentUserId, undefined);
});

test('merge: server wins, pending local edits win, remote deletes propagate, local-new survives', () => {
  const synced = sampleState();
  const index = buildHashIndex(splitState(synced, registry));
  const local = structuredClone(synced);
  local.accounts[0].name = 'ویرایش محلی';                       // pending push
  local.accounts.push({ id: 'a-local', name: 'فقط محلی' });      // never synced
  const snapshot = {
    collections: {
      accounts: [{ id: 'a1', name: 'نسخه سرور', ownerId: 'u1' }, { id: 'a3', name: 'از سرور' }],   // a2 deleted remotely
      users: synced.users,
    },
    singletons: { settings: { locale: { calendar: 'server' } } },
  };
  const { patch } = mergeSnapshot(local, snapshot, index, registry);
  const names = Object.fromEntries(patch.accounts.map(r => [r.id, r.name]));
  assert.equal(names.a1, 'ویرایش محلی');
  assert.equal(names.a3, 'از سرور');
  assert.equal(names['a-local'], 'فقط محلی');
  assert.equal('a2' in names, false);
  assert.equal(patch.settings.locale.calendar, 'server');
});

test('integrity: dangling references are reported with collection, field and target', () => {
  const issues = checkIntegrity({ accounts: [{ id: 'a1' }], tasks: [{ id: 't1', accountId: 'a1' }, { id: 't2', accountId: 'missing', assigneeId: 'ghost' }], users: [{ id: 'u1' }] }, registry);
  assert.deepEqual(issues.map(i => `${i.collection}.${i.field}=${i.value}`).sort(), ['tasks.accountId=missing', 'tasks.assigneeId=ghost']);
  const profile = profileCollections({ accounts: [{ id: 'a1', name: 'x' }, { id: 'a2', phone: '1' }] });
  assert.equal(profile.accounts.fields.name.coverage, 50);
});

test('entity service: permissions filter reads and block writes; limits enforced', async () => {
  const driver = new MemoryEntityDriver();
  const granted = new Set(['accounts.view', 'accounts.edit']);
  const svc = createEntityService({ driver, registry, hasPermission: async (_a, code) => granted.has(code) });
  const r = await svc.sync(auth, { upserts: { accounts: [{ id: 'a1', name: 'x' }], invoices: [{ id: 'i1' }] }, singletons: { settings: { a: 1 } } });
  assert.equal(r.upserted, 1);
  assert.deepEqual(r.rejected.map(x => `${x.collection}:${x.reason}`).sort(), ['invoices:FORBIDDEN', 'settings:FORBIDDEN']);
  const full = createEntityService({ driver, registry, hasPermission: allow });
  await full.sync(auth, { upserts: { invoices: [{ id: 'i1', accountId: 'a1' }] } });
  const snap = await svc.snapshot(auth);
  assert.ok(snap.collections.accounts);
  assert.equal(snap.collections.invoices, undefined);
  assert.deepEqual(new Set(snap.hiddenCollections), new Set(['invoices', 'onboardingApplications', 'collectionPromises']));
  const evil = await full.sync(auth, { upserts: { 'bad name; DROP': [{ id: 'z' }] } });
  assert.equal(evil.rejected[0].reason, 'INVALID_COLLECTION');
  const noId = await full.sync(auth, { upserts: { accounts: [{ name: 'no id' }] } });
  assert.equal(noId.rejected[0].reason, 'MISSING_ID');
});

test('tenant isolation: one tenant never sees another tenant rows', async () => {
  const svc = createEntityService({ driver: new MemoryEntityDriver(), registry, hasPermission: allow });
  await svc.sync({ tenantId: 'A', userId: 'u' }, { upserts: { accounts: [{ id: 'a1' }] } });
  const otherTenant = await svc.snapshot({ tenantId: 'B', userId: 'u' });
  assert.ok(Object.values(otherTenant.collections).every(rows => rows.length === 0));
  assert.deepEqual(otherTenant.singletons, {});
});

test('chat refresh returns only active conversation memberships and their messages', async () => {
  const groups = [
    { id: 'visible', active: true, memberIds: [auth.userId] },
    { id: 'private', active: true, memberIds: ['colleague'] },
    { id: 'inactive', active: false, memberIds: [auth.userId] },
  ];
  const messages = groups.map(group => ({ id: `message-${group.id}`, groupId: group.id }));
  const queries = [];
  class Request {
    input() { return this; }
    async query(sql) {
      queries.push(sql);
      const records = Object.entries({ groups, messages, accounts: [{ id: 'account' }] });
      return { recordset: records.flatMap(([CollectionName, list]) => list.map(row => ({ CollectionName, EntityId: row.id, JsonDoc: JSON.stringify(row) }))) };
    }
  }
  const driver = new MssqlEntityDriver({ sql: { Request, UniqueIdentifier: 'uuid' }, run: async (_claims, work) => work({}) });
  const snapshot = await createEntityService({ driver, registry, hasPermission: allow }).snapshot(auth, { chatOnly: true });
  assert.deepEqual(snapshot.collections, { groups: [groups[0]], messages: [messages[0]] });
  assert.deepEqual(snapshot.singletons, {});
  assert.equal(queries.length, 1);
  assert.match(queries[0], /record\.CollectionName IN\(N'groups',N'messages'\)/);
  assert.match(queries[0], /conversation\.TenantId=record\.TenantId/);
  assert.match(queries[0], /OPENJSON\(conversation\.JsonDoc,'\$\.memberIds'\)/);
});

test('collection counts distinguish granted empty, populated and denied partitions', async () => {
  const driver = new MemoryEntityDriver();
  const admin = createEntityService({ driver, registry, hasPermission: allow });
  await admin.sync(auth, { upserts: { accounts: [{ id: 'a1' }], invoices: [{ id: 'i1' }] } });
  const viewer = createEntityService({ driver, registry, hasPermission: async (_auth, code) => code === 'accounts.view' });
  const result = await viewer.counts(auth, { includeEmptyCollections: ['accounts', 'invoices', 'externalProducts', 'payments'] });
  assert.equal(result.collections.accounts, 1);
  assert.equal(result.collections.externalProducts, 0);
  assert.equal(result.collections.invoices, undefined);
  assert.equal(result.collections.payments, undefined);
  assert.deepEqual(new Set(result.hiddenCollections), new Set(['invoices', 'payments', 'onboardingApplications', 'collectionPromises']));
  assert.equal((await viewer.counts(auth)).collections.externalProducts, undefined);
});

test('operational snapshots exclude marked fixtures and production writes reject them without affecting real records', async () => {
  const driver = new MemoryEntityDriver();
  const demo = createEntityService({ driver, registry, hasPermission: allow });
  const production = createEntityService({ driver, registry, hasPermission: allow, excludeFixtures: true });
  await demo.sync(auth, {
    upserts: {
      accounts: [{ id: 'demo-account' }, { id: 'official-account' }],
      invoices: [{ id: 'old-erp-fixture', source: 'LOCAL_TEST' }, { id: 'official-invoice' }],
    },
    singletons: { extraRecords: [{ id: 'demo-old' }] },
  });
  const snapshot = await production.snapshot(auth);
  assert.deepEqual(snapshot.collections.accounts.map(row => row.id), ['official-account']);
  assert.deepEqual(snapshot.collections.invoices.map(row => row.id), ['official-invoice']);
  assert.equal(snapshot.singletons.extraRecords, undefined);
  const result = await production.sync(auth, {
    upserts: { payments: [{ id: 'TEST-receipt' }, { id: 'normal', source: 'DEMO' }, { id: 'confirmed-receipt' }] },
    singletons: { fixtureRecords: [{ id: 'unknown-id', isDemo: true }] },
  });
  assert.equal(result.upserted, 1);
  assert.equal(result.rejected.length, 3);
  assert.ok(result.rejected.every(record => record.reason === 'TEST_DATA_FORBIDDEN'));
  assert.equal((await demo.snapshot(auth)).collections.accounts.length, 2);
});

test('allocation snapshots distinguish permitted empty, populated and restricted collections', async () => {
  const driver = new MemoryEntityDriver();
  const allowedService = createEntityService({ driver, registry, hasPermission: allow });
  const deniedService = createEntityService({ driver, registry, hasPermission: async () => false });
  const options = { includeEmptyCollections: ['paymentAllocations', 'zoneAssignments'] };
  const allocation = { id: 'al1', paymentId: 'p1', invoiceId: 'i1', amount: 100 };
  const zoneAssignment = { id: 'za1', zoneId: 'z1', entityType: 'CUSTOMER', entityId: 'a1' };

  assert.deepEqual((await allowedService.snapshot(auth, options)).collections.paymentAllocations, []);
  assert.deepEqual((await allowedService.snapshot(auth, options)).collections.zoneAssignments, []);
  await allowedService.sync(auth, { upserts: { paymentAllocations: [allocation], zoneAssignments: [zoneAssignment] } });
  const populated = await allowedService.snapshot(auth, options);
  assert.deepEqual(populated.collections.paymentAllocations, [allocation]);
  assert.deepEqual(populated.collections.zoneAssignments, [zoneAssignment]);
  assert.deepEqual((await allowedService.snapshot({ ...auth, tenantId: 'other' }, options)).collections.paymentAllocations, []);

  const restricted = await deniedService.snapshot(auth, options);
  assert.equal(restricted.collections.paymentAllocations, undefined);
  assert.ok(restricted.hiddenCollections.includes('paymentAllocations'));
  assert.equal(restricted.collections.zoneAssignments, undefined);
  assert.ok(restricted.hiddenCollections.includes('zoneAssignments'));
});

test('SQL driver filters account reads and authorizes existing and incoming records before applying a batch', async () => {
  const applied = [];
  class Request {
    constructor(transaction) { assert.equal(transaction, 'tenant-transaction'); this.params = {}; }
    input(name, _type, value) { this.params[name] = value; return this; }
    async query(text) {
      if (text.includes('fn_EntityAccountScope')) {
        if (!this.params.scoped) {
          assert.match(text, /record.TenantId,@?N'accounts.view'/);
          assert.match(text, /fn_EntityFinancialDocumentScope/);
          assert.match(text, /fn_EntitySalesDocumentScope\(\s*record.TenantId,LOWER\(record.CollectionName\),N'quotes.view',record.JsonDoc/);
          assert.match(text, /fn_TaskEntityScope\(record.TenantId,record.JsonDoc,'VIEW'\)/);
          return { recordset: [] };
        }
        assert.match(text, /WITH \(UPDLOCK,HOLDLOCK\)/);
        assert.match(text, /previous.EntityId,previous.JsonDoc,previous.UpdatedByUserId/);
        assert.match(text, /incoming.EntityId,incoming.JsonDoc,@userId/);
        assert.match(text, /collection.Name,N'finance.manage',previous.JsonDoc/);
        assert.match(text, /collection.Name,N'finance.manage',incoming.JsonDoc/);
        assert.match(text, /fn_EntitySalesDocumentScope\(\s*@tenantId,collection.Name,N'quotes.create',previous.JsonDoc/);
        assert.match(text, /fn_EntitySalesDocumentScope\(\s*@tenantId,collection.Name,N'quotes.create',incoming.JsonDoc/);
        return { recordset: [{ RowIndex: JSON.parse(this.params.scoped).find(row => row.i === 'own-draft').index }] };
      }
      if (this.params.tasks) {
        assert.match(text, /WITH \(UPDLOCK,HOLDLOCK\)/);
        assert.match(text, /fn_TaskEntityScope\(@tenantId,previous.JsonDoc/);
        assert.match(text, /fn_TaskEntityScope\(@tenantId,incoming.JsonDoc/);
        assert.match(text, /TASK_WORKFLOW_REQUIRED/);
        return { recordset: JSON.parse(this.params.tasks).flatMap(row => {
          if (row.i === 'task1') return [{ RowIndex: row.index }];
          if (row.i === 'stale-task') return [{ RowIndex: row.index, Rejection: 'TASK_VERSION_CONFLICT' }];
          return [];
        }) };
      }
      assert.match(text, /MAX\(Version\)/);
      return { recordset: [{ V: 3 }] };
    }
    async execute(proc) {
      assert.equal(proc, 'sync.usp_ApplyEntityChanges');
      applied.push(...JSON.parse(this.params.rows));
    }
  }
  const driver = new MssqlEntityDriver({
    sql: { Request, UniqueIdentifier: 'uuid', NVarChar: () => 'string' },
    run: async (claims, work) => { assert.deepEqual(claims, auth); return work('tenant-transaction'); },
  });
  const svc = createEntityService({ driver, registry, hasPermission: allow });
  assert.equal((await svc.snapshot(auth)).serverVersion, 3);
  const result = await svc.sync(auth, {
    upserts: { accounts: [{ id: 'own-draft' }, { id: 'different-branch' }], tasks: [{ id: 'task1' }, { id: 'stale-task' }, { id: 'other-task' }], invoices: [{ id: 'different-branch-invoice' }],
      quotes: [{ id: 'different-branch-quote' }], Quotes: [{ id: 'wrong-partition-case' }] },
    deletes: { customers: ['hidden'], salesOrders: ['different-branch-order'] },
    singletons: { salesOrders: [{ id: 'invalid-singleton' }] },
  });
  assert.equal(result.upserted, 2);
  assert.equal(result.deleted, 0);
  assert.deepEqual(result.rejected, [
    { collection: 'Quotes', reason: 'INVALID_COLLECTION' },
    { collection: 'salesOrders', reason: 'INVALID_SINGLETON' },
    { collection: 'tasks', id: 'stale-task', reason: 'TASK_VERSION_CONFLICT' },
    { collection: 'tasks', id: 'other-task', reason: 'FORBIDDEN_SCOPE' },
    { collection: 'accounts', id: 'different-branch', reason: 'FORBIDDEN_SCOPE' },
    { collection: 'invoices', id: 'different-branch-invoice', reason: 'FORBIDDEN_SCOPE' },
    { collection: 'quotes', id: 'different-branch-quote', reason: 'FORBIDDEN_SCOPE' },
    { collection: 'customers', id: 'hidden', reason: 'FORBIDDEN_SCOPE' },
    { collection: 'salesOrders', id: 'different-branch-order', reason: 'FORBIDDEN_SCOPE' },
  ]);
  assert.deepEqual(applied.map(row => row.i), ['own-draft', 'task1']);
});

test('financial scope checks both persisted references and rejects contradictory account links', () => {
  const migration = fs.readFileSync(new URL('../database/sqlserver/v1/031_scoped_financial_entity_reads.sql', import.meta.url), 'utf8');
  assert.match(migration, /ref.AccountId IS NULL OR ref.CustomerId IS NULL OR ref.AccountId=ref.CustomerId/);
  assert.match(migration, /fn_EntityFinancialPartyScope\(payment.TenantId,@PermissionCode,payment.JsonDoc\)/);
  assert.match(migration, /fn_EntityFinancialPartyScope\(invoice.TenantId,@PermissionCode,invoice.JsonDoc\)/);
  assert.match(migration, /payment.IsDeleted=0/);
  assert.match(migration, /invoice.IsDeleted=0/);
});

test('sales visibility requires the linked customer and resolves a quote salesperson from canonical rows', () => {
  const migration = fs.readFileSync(new URL('../database/sqlserver/v1/049_scoped_commercial_documents.sql', import.meta.url), 'utf8');
  assert.match(migration, /account.TenantId=@TenantId AND account.DeletedAtUtc IS NULL/);
  assert.match(migration, /N'accounts.view',account.OwnerUserId,account.BranchId,account.TerritoryId,account.TeamId/);
  assert.match(migration, /quoteOwner.TenantId=account.TenantId/);
  assert.match(migration, /TRY_CONVERT\(uniqueidentifier,ref.AccountId\)=TRY_CONVERT\(uniqueidentifier,ref.CustomerId\)/);
  assert.doesNotMatch(migration, /JSON_VALUE\(@JsonDoc,'\$\.(branchId|teamId|territoryId)'\)/);
});

test('SQL personnel snapshots check document and payroll scope and project legacy files individually', async () => {
  class Request {
    input() { return this; }
    async query(text) {
      if (text.includes('MAX(Version)')) return { recordset: [{ V: 2 }] };
      assert.match(text, /fn_EntityPersonnelReadScope\(\s*record.TenantId,LOWER\(record.CollectionName\),JSON_VALUE\(record.JsonDoc,'\$.userId'\)/);
      assert.match(text, /N'APPLICATION',N'PERSONNEL_FILE',N'PERSONNEL'/);
      assert.match(text, /record.CollectionName<>N'__singleton__' OR LOWER\(record.EntityId\) NOT IN/);
      assert.match(text, /OPENJSON\(legacy.JsonDoc\)/);
      assert.match(text, /fn_EntityPersonnelReadScope\(legacy.TenantId,N'personnelfiles',subject.UserId\)/);
      assert.match(text, /NOT EXISTS\(SELECT 1 FROM sync.EntityStore currentFile/);
      const legacyFile = { CollectionName: 'personnelFiles', EntityId: auth.userId, JsonDoc: JSON.stringify({ userId: auth.userId, status: 'INCOMPLETE' }) };
      return { recordset: [], recordsets: [[], [legacyFile]] };
    }
  }
  const driver = new MssqlEntityDriver({
    sql: { Request, UniqueIdentifier: 'uuid' }, run: (_, work) => work('tenant-transaction'),
  });
  const snapshot = await createEntityService({ driver, registry, hasPermission: allow }).snapshot(auth);
  assert.deepEqual(snapshot.singletons, {});
  assert.equal(snapshot.collections.personnelFiles[0].userId, auth.userId);
  assert.equal(recordId({ userId: auth.userId }, 'personnelFiles', registry), auth.userId);
});

test('SQL personnel writes use the stored status, separate self review and protect attachment ownership', async () => {
  const saved = [];
  class Request {
    params = {};
    input(name, _type, value) { this.params[name] = value; return this; }
    async query(text) {
      if (this.params.rows) return { recordset: [{ CollectionName: 'attachments', EntityId: 'other-file',
        JsonDoc: JSON.stringify({ entityId: 'other-user', entityType: 'PERSONNEL_FILE' }), IsDeleted: false }] };
      if (this.params.personnelWrites) {
        assert.match(text, /previous WITH\(UPDLOCK,HOLDLOCK\)/);
        assert.match(text, /TRY_CONVERT\(uniqueidentifier,i.EntityId\)<>@userId AND stage.BeforeStatus=N'SUBMITTED_FOR_REVIEW'/);
        assert.match(text, /N'payroll.manage',NULL,NULL,NULL,NULL/);
        assert.match(text, /JSON_QUERY\(prior.JsonDoc,'\$.documents'\)/);
        return { recordset: [] };
      }
      return { recordset: [{ V: 2 }] };
    }
    async execute() { saved.push(...JSON.parse(this.params.rows)); }
  }
  const driver = new MssqlEntityDriver({
    sql: { Request, UniqueIdentifier: 'uuid', NVarChar: () => 'string' }, run: (_, work) => work('tenant-transaction'),
  });
  const service = createEntityService({ driver, registry, hasPermission: allow });
  const result = await service.sync(auth, {
    upserts: { personnelFiles: [{ userId: auth.userId, status: 'APPROVED' }],
      attachments: [{ id: 'other-file', entityType: 'ACCOUNT', entityId: auth.userId }],
      salaryProfiles: [{ id: 'salary' }] },
    singletons: { personnelFiles: [{ userId: auth.userId }] },
  });
  assert.deepEqual(saved, []);
  assert.deepEqual(result.rejected.map(row => row.reason), ['INVALID_SINGLETON', 'FORBIDDEN_SCOPE', 'FORBIDDEN_SCOPE', 'FORBIDDEN_SCOPE']);
});

test('managed task notices are visible by current request scope and only the recipient can mark stored notices read', async () => {
  const noticeId = 'task-update-notice';
  const statements = [];
  const writes = [];
  class Request {
    constructor() { this.params = {}; }
    input(name, _type, value) { this.params[name] = value; return this; }
    async query(sql) {
      statements.push(sql);
      if (this.params.taskNotices) {
        const inputs = JSON.parse(this.params.taskNotices);
        assert.deepEqual(inputs.map(input => [input.i, input.d]), [[noticeId, 0], ['task-update-fabricated', 0], [noticeId, 1]]);
        return { recordsets: [[{ MarkedCount: 1 }], [{ RowIndex: 0 }]] };
      }
      if (sql.includes('MAX(Version)')) return { recordset: [{ V: 2 }] };
      return { recordset: [], recordsets: [[], []] };
    }
    async execute(_name) { writes.push(...JSON.parse(this.params.rows)); }
  }
  const driver = new MssqlEntityDriver({
    sql: { Request, UniqueIdentifier: 'uuid', NVarChar: () => 'text', MAX: -1 },
    run: async (_claims, work) => work({}),
  });
  await driver.load(auth.tenantId, auth.userId);
  const result = await driver.apply(auth.tenantId, auth.userId, {
    upserts: { notifications: [
      { __id: noticeId, json: { read: true, requestId: 'taskreq-untrusted', title: 'تغییر از مرورگر' } },
      { __id: 'task-update-fabricated', json: { read: true } },
      { __id: 'legacy-notice', json: { read: true } },
    ] },
    deletes: { notifications: [noticeId] },
  });
  const load = statements.find(sql => sql.includes('ORDER BY CreatedAtUtc'));
  const mark = statements.find(sql => sql.includes('DECLARE @allowed'));
  assert.match(load, /fn_TaskRequestAccess\(task\.TenantId,TRY_CONVERT\(uniqueidentifier,SESSION_CONTEXT\(N'UserId'\)\),task\.JsonDoc\)/);
  assert.match(load, /task\.EntityId=JSON_VALUE\(record\.JsonDoc,'\$\.requestId'\)/);
  assert.match(mark, /TRY_CONVERT\(uniqueidentifier,JSON_VALUE\(stored\.JsonDoc,'\$\.recipientId'\)\)=@userId/);
  assert.match(mark, /task\.EntityId=JSON_VALUE\(stored\.JsonDoc,'\$\.requestId'\)/);
  assert.match(mark, /JSON_MODIFY\(stored\.JsonDoc,'\$\.read',CONVERT\(bit,1\)\)/);
  assert.doesNotMatch(mark, /SET JsonDoc=incoming\.JsonDoc/);
  assert.deepEqual(writes.map(row => row.i), ['legacy-notice']);
  assert.equal(result.upserted, 2);
  assert.equal(result.deleted, 0);
  assert.deepEqual(result.rejected.map(row => row.id), ['task-update-fabricated', noticeId]);
});

test('file driver persists across restarts', async t => {
  const dir = fs.mkdtempSync(path.join(tmpdir(), 'akhavan-store-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const file = path.join(dir, 'state.json');
  const d1 = new FileEntityDriver(file);
  const s1 = createEntityService({ driver: d1, registry, hasPermission: allow });
  await s1.sync(auth, { upserts: { tasks: [{ id: 't1', title: 'ماندگار' }] } });
  d1.flush();
  const s2 = createEntityService({ driver: new FileEntityDriver(file), registry, hasPermission: allow });
  assert.equal((await s2.snapshot(auth)).collections.tasks[0].title, 'ماندگار');
  fs.unlinkSync(file);
  await new Promise(resolve => setTimeout(resolve, 300));
  assert.equal(fs.existsSync(file), false);
});

/** Provider that talks to the real entity service, like HttpBackendDataProvider talks to the real server. */
function serviceProvider(svc, a) {
  return {
    name: 'SQLSERVER_BACKEND',
    getStateSnapshot: () => svc.snapshot(a),
    syncStateChanges: async (change) => { const r = await svc.sync(a, change); if (!r.ok) throw new Error(r.error); return r; },
    bootstrapState: (state) => svc.bootstrap(a, state),
  };
}
function fakeStore(state) {
  let current = { state }; const listeners = new Set();
  return {
    getState: () => current,
    setState: (p) => { const prev = current; current = typeof p === 'function' ? p(prev) : { ...prev, ...p }; listeners.forEach(l => l(current, prev)); },
    subscribe: (l) => { listeners.add(l); return () => listeners.delete(l); },
  };
}

test('authoritative receipts update the visible record once and preserve intervening edits', async () => {
  const before={id:'quote',status:'DRAFT'};
  const store=fakeStore({quotes:[before]});
  const pushes=[];
  const provider={name:'SQLSERVER_BACKEND',getStateSnapshot:async()=>({collections:{quotes:[before]},singletons:{}}),
    syncStateChanges:async change=>{pushes.push(change); return {ok:true,rejected:[]};}};
  const engine=new StateSyncEngine(store,provider,registry,{debounceMs:50});
  await engine.start();
  const approved={...before,status:'APPROVED'};
  assert.equal(engine.acknowledgeRecord('quotes',approved,before),true);
  assert.equal(store.getState().state.quotes[0],approved);
  await engine.flush();
  assert.deepEqual(pushes,[]);
  const newer={...approved,notes:'ویرایش در جریان'};
  store.setState({state:{quotes:[newer]}});
  assert.equal(engine.acknowledgeRecord('quotes',{...approved,status:'ACCEPTED'},approved),false);
  assert.equal(store.getState().state.quotes[0],newer);
  engine.stop();
});

test('private HR records leave the browser cache and prior SQL rows disappear after scope loss', async () => {
  const sensitive = Object.fromEntries(PRIVATE_PERSONNEL_COLLECTIONS.map(name => [name, [{ id: name, userId: 'employee' }]]));
  const original = { ...sensitive, accounts: [{ id: 'customer' }], attachments: [
    { id: 'identity', entityType: 'personnel_file' }, { id: 'recruitment', entityType: 'APPLICATION' },
    { id: 'business', entityType: 'ACCOUNT' },
  ] };
  const cached = stripPrivatePersonnel(original);
  for (const name of PRIVATE_PERSONNEL_COLLECTIONS) {
    assert.deepEqual(cached[name], []);
    assert.equal(original[name].length, 1);
  }
  assert.deepEqual(cached.attachments, [original.attachments[2]]);
  assert.equal(cached.accounts, original.accounts);

  let visible = true;
  const driver = { kind: 'mssql', load: async () => ({ collections: visible ? sensitive : {}, singletons: {}, version: 1 }) };
  const service = createEntityService({ driver, registry, hasPermission: async (_auth, permission) => visible || permission !== 'users.manage' });
  const store = fakeStore({});
  const engine = new StateSyncEngine(store, serviceProvider(service, auth), registry, { debounceMs: 50 });
  try {
    await engine.start();
    assert.equal(store.getState().state.personnelFiles.length, 1);
    visible = false;
    const snapshot = await service.snapshot(auth);
    assert.deepEqual(snapshot.collections.personnelFiles, []);
    assert.ok(snapshot.hiddenCollections.includes('onboardingApplications'));
    await engine.hydrate();
    for (const name of PRIVATE_PERSONNEL_COLLECTIONS) assert.deepEqual(store.getState().state[name], []);
  } finally { engine.stop(); }
});

test('chat refresh discards a response that predates a write receipt and leaves other state intact', async () => {
  const group = { id: 'group', memberIds: [auth.userId] };
  const sent = { id: 'sent', groupId: group.id, content: 'متن' };
  const incoming = { id: 'incoming', groupId: group.id, content: 'پاسخ' };
  const accounts = [{ id: 'customer' }];
  let resolveRead;
  let holdRead = true;
  const store = fakeStore({});
  const engine = new StateSyncEngine(store, {
    name: 'SQLSERVER_BACKEND',
    async getStateSnapshot(view) {
      if (!view) return { collections: { groups: [group], messages: [], accounts }, singletons: {}, serverVersion: 1 };
      if (holdRead) return new Promise(resolve => { resolveRead = resolve; });
      return { collections: { groups: [group], messages: [sent, incoming] }, singletons: {} };
    },
    async syncStateChanges() { return { ok: true, upserted: 1, deleted: 0, rejected: [], serverVersion: 2 }; },
  }, registry, { debounceMs: 60_000 });
  try {
    await engine.start();
    const stale = engine.hydrate('chat');
    store.setState(previous => ({ state: { ...previous.state, messages: [sent] } }));
    assert.equal(await engine.flush(), true);
    resolveRead({ collections: { groups: [group], messages: [] }, singletons: {} });
    assert.equal(await stale, false);
    assert.deepEqual(store.getState().state.messages, [sent]);
    holdRead = false;
    assert.equal(await engine.hydrate('chat'), true);
    assert.deepEqual(store.getState().state.messages, [sent, incoming]);
    assert.deepEqual(store.getState().state.accounts, accounts);
    assert.equal(engine.getStatus().serverVersion, 2);
  } finally { engine.stop(); }
});

test('round trip: client edits reach SQL, a second client sees them, deletes propagate', async () => {
  const svc = createEntityService({ driver: new MemoryEntityDriver(), registry, hasPermission: allow });
  const storeA = fakeStore(sampleState());
  const A = new StateSyncEngine(storeA, serviceProvider(svc, auth), registry, { debounceMs: 5 });
  await A.start(); await A.flush();
  let snap = await svc.snapshot(auth);
  assert.equal(snap.collections.accounts.length, 2);                      // initial upload of local data
  assert.equal(snap.collections.users.length, 2);
  assert.equal(snap.singletons.settings.locale.calendar, 'jalali');
  assert.equal(snap.collections.draftQuote, undefined);                   // local-only never leaves the device

  storeA.setState(p => ({ ...p, state: { ...p.state, accounts: [...p.state.accounts, { id: 'a9', name: 'تازه', ownerId: 'u1' }], tasks: [] } }));
  await A.flush();
  snap = await svc.snapshot(auth);
  assert.ok(snap.collections.accounts.find(x => x.id === 'a9'));
  assert.equal((snap.collections.tasks || []).length, 0);

  const storeB = fakeStore({ users: [], accounts: [], settings: {} });
  const B = new StateSyncEngine(storeB, serviceProvider(svc, auth), registry, { debounceMs: 5 });
  await B.start(); await B.flush();
  assert.ok(storeB.getState().state.accounts.find(x => x.id === 'a9'));
  assert.equal(storeB.getState().state.users.length, 2);

  storeB.setState(p => ({ ...p, state: { ...p.state, accounts: p.state.accounts.filter(x => x.id !== 'a9') } }));
  await B.flush();
  await A.hydrate();
  assert.equal(storeA.getState().state.accounts.some(x => x.id === 'a9'), false);
  assert.equal(A.getStatus().pending, 0);
  A.stop(); B.stop();
});

test('bootstrap uploads the full local state (demo seed) merge-only and is idempotent', async () => {
  const svc = createEntityService({ driver: new MemoryEntityDriver(), registry, hasPermission: allow });
  const state = sampleState();
  state.accounts.push(...Array.from({ length: 300 }, (_, i) => ({ id: `demo-acc-${i}`, name: `مشتری ${i}`, ownerId: 'u1' })));
  const r1 = await svc.bootstrap(auth, state);
  const r2 = await svc.bootstrap(auth, state);
  assert.equal(r1.ok, true);
  assert.equal(r1.upserted, r2.upserted);
  const snap = await svc.snapshot(auth);
  assert.equal(snap.collections.accounts.length, 302);                    // second run did not duplicate
  assert.equal((await svc.integrity(auth)).issueCount, 0);
});

test('stopping an in-flight initial read leaves the store and queue untouched', async () => {
  let resolveSnapshot;
  let writes = 0;
  const store = fakeStore({ accounts: [{ id: 'new-session-local' }] });
  const engine = new StateSyncEngine(store, {
    getStateSnapshot: () => new Promise(resolve => { resolveSnapshot = resolve; }),
    syncStateChanges: async () => { writes++; throw new Error('unexpected write'); },
  }, registry, { debounceMs: 5 });
  const starting = engine.start();
  engine.stop();
  resolveSnapshot({ collections: { accounts: [{ id: 'old-session-remote' }] }, singletons: {} });
  await starting;
  assert.equal(engine.getStatus().phase, 'stopped');
  assert.deepEqual(store.getState().state.accounts.map(row => row.id), ['new-session-local']);
  assert.equal(await engine.flush(), false);
  assert.equal(writes, 0);
});

test('no records are sent until the first server snapshot succeeds', async () => {
  let denyRead = true;
  let writes = 0;
  const store = fakeStore({ accounts: [{ id: 'a1' }] });
  const engine = new StateSyncEngine(store, {
    getStateSnapshot: async () => {
      if (denyRead) throw new Error('read unavailable');
      return { collections: {}, singletons: {} };
    },
    syncStateChanges: async () => {
      writes++;
      return { ok: true, upserted: 1, deleted: 0, serverVersion: 1, rejected: [] };
    },
  }, registry);
  await engine.start();
  assert.equal(await engine.flush(), false);
  assert.equal(writes, 0);
  denyRead = false;
  assert.equal(await engine.flush(), true);
  assert.equal(writes, 1);
  engine.stop();
});

test('a manually flushed rejection is not silently retried by the original debounce', async t => {
  const store = fakeStore({ accounts: [] });
  let attempts = 0;
  const provider = {
    getStateSnapshot: async () => ({ collections: { accounts: [] }, singletons: {}, serverVersion: 0 }),
    syncStateChanges: async () => ({
      ok: true, upserted: 0, deleted: 0, serverVersion: ++attempts,
      rejected: [{ collection: 'accounts', id: 'a', reason: 'FORBIDDEN_SCOPE' }],
    }),
  };
  const engine = new StateSyncEngine(store, provider, registry, { debounceMs: 5 });
  t.after(() => engine.stop());
  await engine.start();
  store.setState({ state: { accounts: [{ id: 'a' }] } });
  assert.equal(await engine.flush(), false);
  await new Promise(resolve => setTimeout(resolve, 30));
  assert.equal(attempts, 1);
  assert.equal(engine.getStatus().phase, 'error');
});

test('partial server rejections remain pending and do not report a successful push', async () => {
  const service = createEntityService({
    driver: new MemoryEntityDriver(),
    registry,
    hasPermission: async (_auth, code) => ['accounts.view', 'accounts.edit'].includes(code),
  });
  const store = fakeStore({ accounts: [{ id: 'a1' }], invoices: [{ id: 'i1' }] });
  const engine = new StateSyncEngine(store, serviceProvider(service, auth), registry);
  await engine.start();
  assert.equal(await engine.flush(), false);
  const status = engine.getStatus();
  assert.equal(status.phase, 'error');
  assert.equal(status.pending, 1);
  assert.equal(status.rejected, 1);
  assert.equal(status.lastSyncedAt, null);
  assert.deepEqual(store.getState().state.invoices, [{ id: 'i1' }]);
  assert.equal((await service.snapshot(auth)).collections.accounts.length, 1);
  assert.equal(engine.isRecordAcknowledged('accounts', 'a1', { id: 'a1' }), true);
  assert.equal(engine.isRecordAcknowledged('accounts', 'a1', { id: 'a1', name: 'unsaved edit' }), false);
  assert.equal(engine.isRecordAcknowledged('invoices', 'i1', { id: 'i1' }), false);
  engine.stop();
});

test('a record-scoped rejected deletion stays pending without resending accepted deletions', async (t) => {
  const driver = new MemoryEntityDriver();
  const service = createEntityService({ driver, registry, hasPermission: allow });
  await service.sync(auth, { upserts: { accounts: [{ id: 'keep' }, { id: 'remove' }] } });
  const provider = serviceProvider(service, auth);
  const requests = [];
  let allowDeletion = false;
  const store = fakeStore({ accounts: [] });
  const engine = new StateSyncEngine(store, { ...provider, syncStateChanges: async (change) => {
    const ids = change.deletes.accounts || [];
    requests.push(ids);
    const rejected = !allowDeletion && ids.includes('keep');
    const result = await provider.syncStateChanges({ ...change, deletes: { accounts: ids.filter(id => !rejected || id !== 'keep') } });
    if (rejected) result.rejected.push({ collection: 'accounts', id: 'keep', reason: 'FORBIDDEN_SCOPE' });
    return result;
  } }, registry);
  t.after(() => engine.stop());
  await engine.start();
  store.setState({ state: { accounts: [] } });
  assert.equal(await engine.flush(), false);
  assert.equal(engine.getStatus().pending, 1);
  assert.deepEqual((await service.snapshot(auth)).collections.accounts.map(row => row.id), ['keep']);
  allowDeletion = true;
  assert.equal(await engine.flush(), true);
  assert.deepEqual(requests.map(ids => [...ids].sort()), [['keep', 'remove'], ['keep']]);
  assert.deepEqual((await service.snapshot(auth)).collections.accounts || [], []);
});

test('bootstrap leaves rejected records pending and successful records indexed', async (t) => {
  let financeAllowed = false;
  const service = createEntityService({ driver: new MemoryEntityDriver(), registry,
    hasPermission: async (_auth, code) => code !== 'finance.manage' || financeAllowed,
  });
  const provider = serviceProvider(service, auth);
  const requests = [];
  const store = fakeStore({ accounts: [{ id: 'a1' }], invoices: [{ id: 'i1' }] });
  const engine = new StateSyncEngine(store, { ...provider, syncStateChanges: async (change) => {
    requests.push(Object.keys(change.upserts));
    return provider.syncStateChanges(change);
  } }, registry);
  t.after(() => engine.stop());
  await engine.start();
  assert.deepEqual(await engine.bootstrapFromLocal(), { upserted: 1, rejected: 1 });
  assert.equal(engine.getStatus().pending, 1);
  assert.equal(engine.getStatus().lastSyncedAt, null);
  financeAllowed = true;
  assert.equal(await engine.flush(), true);
  assert.deepEqual(requests, [['invoices']]);
});

test('a failing server never loses local data and recovers with backoff', async () => {
  const svc = createEntityService({ driver: new MemoryEntityDriver(), registry, hasPermission: allow });
  let fail = true;
  const provider = { ...serviceProvider(svc, auth), syncStateChanges: async (c) => { if (fail) throw new Error('offline'); return svc.sync(auth, c); } };
  const store = fakeStore(sampleState());
  const engine = new StateSyncEngine(store, provider, registry, { debounceMs: 5, maxBackoffMs: 10 });
  provider.getStateSnapshot = async () => ({ collections: {}, singletons: {} });
  await engine.start();
  assert.equal(await engine.flush(), false);
  assert.equal(engine.getStatus().phase, 'error');
  assert.equal(store.getState().state.accounts.length, 2);
  fail = false;
  assert.equal(await engine.flush(), true);
  assert.equal((await svc.snapshot(auth)).collections.accounts.length, 2);
  engine.stop();
});

test('sales targets and commission policies have independent row and approval scope', async () => {
  const driver = new MemoryEntityDriver();
  const seller = { ...auth, userId: 'seller' };
  const manager = { ...auth, userId: 'manager' };
  const approver = { ...auth, userId: 'approver' };
  const service = createEntityService({
    driver, registry,
    hasPermission: async (actor, permission, scope) => {
      if (permission === 'settings.manage') return actor.userId === approver.userId;
      if (permission === 'internal.view') return !scope?.organizationWide || actor.userId !== seller.userId;
      if (permission === 'internal.manage') return !scope?.organizationWide || actor.userId !== seller.userId;
      return false;
    },
  });
  const targets = [
    { id: 'mine', scopeType: 'USER', scopeId: seller.userId, userId: seller.userId },
    { id: 'other', scopeType: 'USER', scopeId: manager.userId, userId: manager.userId },
    { id: 'company', scopeType: 'COMPANY' },
    { id: 'conflict', scopeType: 'USER', scopeId: seller.userId, userId: manager.userId },
  ];
  const plans = [targets[0], targets[1]];
  assert.equal((await service.sync(manager, { upserts: { salesTargets: targets, commissionPlans: plans } })).upserted, 6);
  const own = await service.snapshot(seller);
  assert.deepEqual(own.collections.salesTargets.map(row => row.id), ['mine']);
  assert.deepEqual(own.collections.commissionPlans.map(row => row.id), ['mine']);
  assert.equal((await service.snapshot(manager)).collections.salesTargets.length, 4);

  const approved = { ...targets[0], approvalStatus: 'APPROVED', approvedBy: approver.userId };
  assert.equal((await service.sync(manager, { upserts: { salesTargets: [approved] } })).rejected[0].reason, 'FORBIDDEN_APPROVAL');
  assert.equal((await service.sync(approver, { upserts: { salesTargets: [approved] } })).upserted, 1);
  assert.equal((await service.sync(seller, { deletes: { salesTargets: ['other'] } })).rejected[0].reason, 'FORBIDDEN');
  assert.equal((await service.sync(manager, { singletons: { salesTargets: targets } })).rejected[0].reason, 'INVALID_SINGLETON');
});

test('legacy singleton collections cannot override scoped rows or change stored repair evidence', async () => {
  const driver = new MemoryEntityDriver();
  const service = createEntityService({ driver, registry, hasPermission: async () => false });
  await driver.apply(auth.tenantId, auth.userId, {
    upserts: { invoices: [{ __id: 'scoped-1', json: { id: 'scoped-1' } }] }, deletes: {},
    singletons: { invoices: [{ id: 'legacy-1' }], Invoices: [{ id: 'legacy-2' }], settings: { locale: 'fa' } },
  });
  const result = await service.snapshot(auth);
  assert.equal(result.collections.invoices, undefined);
  assert.deepEqual(result.singletons, { settings: { locale: 'fa' } });
  assert.deepEqual((await driver.load(auth.tenantId, auth.userId)).singletons.invoices, [{ id: 'legacy-1' }]);
  assert.equal((await service.sync(auth, { singletons: { Invoices: [] } })).rejected[0].reason, 'INVALID_SINGLETON');
});

test('ERP reference snapshots enforce each organizational field permission independently', async () => {
  const driver = new MemoryEntityDriver();
  const product = { id: 'item', sku: 'A', basePrice: 100, costPrice: 75, stock: 10, rawImport: { unitCost: 75 },
    inventoryValueFifo: 750, priceClasses: { PRICE_CLASS_1: { unitPrice: 100, label: 'عادی', unitCost: 75 } } };
  const cost = { id: 'cost', unitCost: 75, rawImport: { stock: 10 } };
  const movement = { id: 'move', qty: 10, unitCost: 75, totalCost: 750 };
  const importer = createEntityService({ registry, driver, hasPermission: allow });
  const saved = await importer.sync(auth, { upserts: { externalProducts: [product], productCosts: [cost], stockMovements: [movement] } });
  assert.equal(saved.upserted, 3);
  const permissions = ['erp.product.sale_price.view','erp.product.purchase_cost.view','erp.inventory.quantity.view','erp.inventory.value.view'];
  for (let mask = 0; mask < 16; mask++) {
    const grants = permissions.filter((_, i) => mask & (1 << i));
    const service = createEntityService({ registry, driver, hasPermission: async (_, code, scope) =>
      ['settings.manage', 'quotes.view', 'finance.view', 'catalog.cost.view'].includes(code) ||
      (grants.includes(code) && scope?.organizationWide === true) });
    const { collections } = await service.snapshot(auth);
    const [row] = collections.externalProducts;
    assert.equal(row.sku, 'A');
    assert.equal(row.basePrice, mask & 1 ? 100 : undefined);
    assert.equal(row.costPrice, mask & 2 ? 75 : undefined);
    assert.equal(row.stock, mask & 4 ? 10 : undefined);
    assert.equal(row.inventoryValueFifo, mask & 8 ? 750 : undefined);
    assert.equal(row.rawImport, undefined);
    assert.deepEqual(row.priceClasses, mask & 1 ? { PRICE_CLASS_1: { unitPrice: 100, label: 'عادی' } } : undefined);
    assert.deepEqual(collections.productCosts, mask & 2 ? [{ id: 'cost', unitCost: 75 }] : undefined);
    assert.equal(collections.stockMovements?.[0].qty, mask & 4 ? 10 : undefined);
    assert.equal(collections.stockMovements?.[0].unitCost, (mask & 6) === 6 ? 75 : undefined);
    assert.equal(collections.stockMovements?.[0].totalCost, (mask & 12) === 12 ? 750 : undefined);
    const change = await service.sync(auth, { upserts: { externalProducts: [row] }, deletes: { productCosts: ['cost'] } });
    assert.equal(change.upserted, 0);
    assert.equal(change.deleted, 0);
  }
  assert.deepEqual((await importer.snapshot(auth)).collections.externalProducts, [product]);
});

test('a scoped quote edit preserves confidential ERP evidence without echoing it', async () => {
  const driver = new MemoryEntityDriver();
  const writer = createEntityService({ driver, registry, hasPermission:allow });
  const seller = createEntityService({ driver, registry, hasPermission:async (_, code) =>
    ['quotes.view','quotes.create','erp.product.sale_price.view'].includes(code) });
  const quote = {id:'offer',status:'DRAFT',totalAmount:100,marginPercent:25,marginCompleteness:'KNOWN',
    pricingSnapshot:{productCosts:{p:75}},lines:[{id:'line',productId:'p',unitPrice:100,costPrice:75}]};
  assert.equal((await writer.sync(auth,{upserts:{quotes:[quote]}})).upserted,1);
  const [shown] = (await seller.snapshot(auth)).collections.quotes;
  assert.equal(shown.erpReviewVersion,'1');
  assert.equal(shown.lines[0].costPrice,undefined);
  assert.equal(shown.pricingSnapshot.productCosts,undefined);
  assert.equal(shown.marginPercent,undefined);
  shown.notes = 'پیگیری';
  shown.lines[0].costPrice = 1;
  assert.equal((await seller.sync(auth,{upserts:{quotes:[shown]}})).upserted,1);
  const [saved] = (await writer.snapshot(auth)).collections.quotes;
  assert.equal(saved.lines[0].costPrice,75);
  assert.equal(saved.pricingSnapshot.productCosts.p,75);
  assert.equal(saved.marginPercent,25);
  assert.equal(saved.notes,'پیگیری');
  assert.equal(saved.erpReviewVersion,undefined);
});
