import assert from 'node:assert/strict';
import { enqueueJob, processPendingJobs } from '../src/lib/automation.ts';

const draft = {
  currentUserId: 'owner',
  users: [
    { id: 'owner', roleId: 'manager' },
    { id: 'a', roleId: 'seller' },
    { id: 'b', roleId: 'seller', isActive: true },
    { id: 'inactive', roleId: 'seller', isActive: false },
  ],
  jobs: [], notifications: [],
};
const update = updater => updater(draft);
// Both enqueue calls can use the same rendered snapshot before the state update is visible.
const stale = { ...draft, jobs: [] };
enqueueJob('NOTIFY_ROLE', { roleId: 'seller', idempotencyKey: 'same-rule' }, stale, update);
enqueueJob('NOTIFY_ROLE', { roleId: 'seller', idempotencyKey: 'same-rule' }, stale, update);
enqueueJob('NOTIFY_USER', { title: 'Unaddressed' }, stale, update);
assert.equal(draft.jobs.length, 2);
await processPendingJobs(draft, update);
assert.deepEqual(draft.jobs.map(job => job.status), ['COMPLETED', 'FAILED']);
assert.deepEqual(draft.notifications.map(item => item.recipientId), ['a', 'b', 'owner']);
assert.ok(!draft.notifications.some(item => item.title === 'Unaddressed'));
await processPendingJobs(draft, update);
assert.equal(draft.notifications.length, 3);
console.log('PASS automation notifications: recipient scope, retries, and idempotent enqueue');
