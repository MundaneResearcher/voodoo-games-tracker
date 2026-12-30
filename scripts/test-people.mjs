#!/usr/bin/env node
import assert from 'node:assert/strict';
import {
  buildPersonCanonicalMap,
  expandPeopleCell,
  resolveGamePeople,
  splitPeopleCell,
} from './people-lib.mjs';

console.log('people parsing…');

assert.deepEqual(splitPeopleCell('Zaigham / Abdul Razaq Ali'), ['Zaigham', 'Abdul Razaq Ali']);
assert.deepEqual(splitPeopleCell('Zaigham, Sharjeel Hussain'), ['Zaigham', 'Sharjeel Hussain']);
assert.deepEqual(splitPeopleCell('Zaigham & Osama'), ['Zaigham', 'Osama']);
assert.deepEqual(splitPeopleCell('Zaigham and Osama'), ['Zaigham', 'Osama']);
assert.deepEqual(splitPeopleCell('Ahmad Mujahid Hussain'), ['Ahmad Mujahid Hussain']);

const map = buildPersonCanonicalMap(['Muhammad Salman', 'Zaigham', 'Sharjeel Hussain', 'Abdul Razaq Ali']);

const both = expandPeopleCell('Both', map);
assert.deepEqual(both.names, ['Zaigham', 'Muhammad Salman']);

const alias = expandPeopleCell('Mohammad Salman', map);
assert.deepEqual(alias.names, ['Muhammad Salman']);

const slash = expandPeopleCell('Zaigham / Abdul Razaq Ali', map);
assert.deepEqual(slash.names, ['Zaigham', 'Abdul Razaq Ali']);

const resolved = resolveGamePeople(
  {
    'Made by': 'Zaigham',
    Owners: '',
    Contributors: 'Sharjeel Hussain, Zaigham',
  },
  map,
);
assert.deepEqual(resolved.owners, ['Zaigham']);
assert.deepEqual(resolved.contributors, ['Sharjeel Hussain']); // owner stripped from contributors
assert.deepEqual(resolved.madeBy, ['Zaigham']);

const override = resolveGamePeople(
  {
    'Made by': 'Unknown',
    Owners: 'Zaigham / Osama',
    Contributors: 'Sharjeel Hussain',
  },
  map,
);
assert.deepEqual(override.owners, ['Zaigham', 'Osama']);
assert.deepEqual(override.contributors, ['Sharjeel Hussain']);

const absentCols = resolveGamePeople({ 'Made by': 'Both' }, map);
assert.deepEqual(absentCols.owners, ['Zaigham', 'Muhammad Salman']);
assert.deepEqual(absentCols.contributors, []);

console.log('OK people parsing');
