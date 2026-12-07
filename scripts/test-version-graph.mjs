#!/usr/bin/env node
import assert from 'node:assert/strict';
import {
  applyPrevListChange,
  assertDAG,
  buildVersionTree,
  parseIdList,
  wouldCreateCycle,
} from './version-graph.mjs';

function row(id, prev = '', next = '') {
  return { ID: id, 'Previous version IDs': prev, 'Next version IDs': next };
}

console.log('version graph smoke…');

// branching: A -> B, A -> C
const branchRows = [row('VD-001'), row('VD-002', 'VD-001'), row('VD-003', 'VD-001')];
const maps = applyPrevListChange(branchRows, 'VD-002', ['VD-001']);
assert.equal(parseIdList(maps['VD-001']['Next version IDs']).sort().join(','), 'VD-002');
applyPrevListChange(
  branchRows.map((r) => ({
    ...r,
    'Previous version IDs': maps[r.ID]?.['Previous version IDs'] ?? r['Previous version IDs'],
    'Next version IDs': maps[r.ID]?.['Next version IDs'] ?? r['Next version IDs'],
  })),
  'VD-003',
  ['VD-001'],
);
const byId = {
  'VD-001': { id: 'VD-001', previousVersionIds: [], teamsFirstPosted: '2026-01-01' },
  'VD-002': { id: 'VD-002', previousVersionIds: ['VD-001'], teamsFirstPosted: '2026-02-01' },
  'VD-003': { id: 'VD-003', previousVersionIds: ['VD-001'], teamsFirstPosted: '2026-03-01' },
};
const tree = buildVersionTree(['VD-001', 'VD-002', 'VD-003'], byId);
assert.deepEqual(tree.children['VD-001'].sort(), ['VD-002', 'VD-003']);
console.log('OK branching');

// merge: D has two parents
const mergeById = {
  'VD-010': { id: 'VD-010', previousVersionIds: [], teamsFirstPosted: '2026-01-01' },
  'VD-011': { id: 'VD-011', previousVersionIds: [], teamsFirstPosted: '2026-02-01' },
  'VD-012': { id: 'VD-012', previousVersionIds: ['VD-010', 'VD-011'], teamsFirstPosted: '2026-03-01' },
};
const mergeDepths = buildVersionTree(['VD-010', 'VD-011', 'VD-012'], mergeById).depths;
assert.equal(mergeDepths['VD-012'], 2);
console.log('OK merge depth');

// cycle rejection
const cycleById = {
  'VD-020': { id: 'VD-020', previousVersionIds: ['VD-021'] },
  'VD-021': { id: 'VD-021', previousVersionIds: ['VD-020'] },
};
assert.throws(() => assertDAG(cycleById), /cycle/i);
const almost = {
  'VD-020': { id: 'VD-020', previousVersionIds: ['VD-021'] },
  'VD-021': { id: 'VD-021', previousVersionIds: [] },
};
assert.equal(wouldCreateCycle(almost, 'VD-020', 'VD-021'), true);
console.log('OK cycle rejection');

// sync on remove
const syncRows = [row('VD-030'), row('VD-031', 'VD-030', ''), row('VD-032', 'VD-031', '')];
let m1 = applyPrevListChange(syncRows, 'VD-031', ['VD-030']);
let synced = syncRows.map((r) => ({
  ...r,
  'Previous version IDs': m1[r.ID]['Previous version IDs'],
  'Next version IDs': m1[r.ID]['Next version IDs'],
}));
m1 = applyPrevListChange(synced, 'VD-032', ['VD-031']);
synced = syncRows.map((r) => ({
  ...r,
  'Previous version IDs': m1[r.ID]['Previous version IDs'],
  'Next version IDs': m1[r.ID]['Next version IDs'],
}));
m1 = applyPrevListChange(synced, 'VD-032', []);
assert.equal(m1['VD-031']['Next version IDs'], '');
assert.equal(m1['VD-032']['Previous version IDs'], '');
console.log('OK sync on remove');

console.log('All version graph smokes passed.');