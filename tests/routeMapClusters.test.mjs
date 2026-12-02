import assert from 'node:assert/strict';
import { aggregatePointMetric, groupMapPoints } from '../src/lib/routeMapClusters.ts';

const close = { id: 'a', point: { latitude: 35.7001, longitude: 51.4001 }, value: 1200 };
const nearer = { id: 'b', point: { latitude: 35.7002, longitude: 51.4002 }, value: 0 };
const distant = { id: 'c', point: { latitude: 35.75, longitude: 51.45 }, value: null };
const invalid = { id: 'd', point: { latitude: 100, longitude: 0 }, value: 400 };
const groups = groupMapPoints([close, nearer, distant, invalid], 13);
assert.deepEqual(groups.map(group => group.members.map(member => member.id)), [['a', 'b'], ['c']]);
assert.equal(aggregatePointMetric(groups[0].members, item => item.value), 1200);
assert.equal(aggregatePointMetric(groups[0].members, item => item.value, true), 600);
assert.equal(aggregatePointMetric([nearer], item => item.value), 0);
assert.equal(aggregatePointMetric([close, distant], item => item.value), null);
assert.equal(aggregatePointMetric([], item => item.value), null);
console.log('PASS route map clusters: grid, unavailable metrics, genuine zeros and invalid coordinates');
