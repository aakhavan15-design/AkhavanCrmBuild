import assert from 'node:assert/strict';
import test from 'node:test';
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

test('collection agents respect approval and enqueue a retried event only once', async()=>{
  const {triggerAgentHooks}=await import('../src/lib/agents.ts');
  const agent={id:'a',active:true,type:'COLLECTION',allowedTools:['createTask'],requiresHumanApproval:true};
  const state={agents:[agent],jobs:[],agentLogs:[]};
  const update=fn=>fn(state);
  const event={id:'e',type:'PAYMENT_BOUNCED',payload:{accountId:'c'}};
  triggerAgentHooks(event,state,update);
  assert.equal(state.jobs.length,0);
  assert.equal(state.agentLogs.at(-1).status,'AWAITING_APPROVAL');
  agent.requiresHumanApproval=false;
  triggerAgentHooks(event,state,update);
  triggerAgentHooks(event,state,update);
  assert.equal(state.jobs.length,1);
});
test('rule conditions require an observed field and an implemented operator',async()=>{
  const {evaluateAutomations}=await import('../src/lib/automation.ts');
  const rule={id:'r',active:true,triggerEvent:'X',conditions:[{field:'status',operator:'!=',value:'CLOSED'}],actions:[{type:'CREATE_TASK',payload:{title:'test'}}]};
  const state={automations:[rule],jobs:[]};
  const run=payload=>evaluateAutomations({id:'e',type:'X',payload},state,fn=>fn(state));
  run();run({});assert.equal(state.jobs.length,0);
  rule.conditions[0].operator='unconfigured';run({status:'OPEN'});assert.equal(state.jobs.length,0);
  rule.conditions[0].operator='!=';run({status:'OPEN'});run({status:'OPEN'});assert.equal(state.jobs.length,1);
});
