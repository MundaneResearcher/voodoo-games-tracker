#!/usr/bin/env node
/** Mirrors apps-script cellToString_ + build cellStr row access. */
const TZ = 'Asia/Karachi';

function formatDatePk(d) {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: TZ,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  }).formatToParts(d);
  const get = (t) => parts.find((p) => p.type === t)?.value;
  const date = `${get('year')}-${get('month')}-${get('day')}`;
  const hm = `${get('hour')}:${get('minute')}`;
  if (hm === '00:00' || hm === '24:00') return date;
  return `${date} ${hm}`;
}

function cellToString(v) {
  if (v === null || v === undefined) return '';
  if (v instanceof Date) return formatDatePk(v);
  if (typeof v === 'boolean') return v ? 'TRUE' : 'FALSE';
  return String(v);
}

function cellStr(v) {
  return String(v ?? '').trim();
}

const midnight = new Date('2026-12-06T19:00:00Z');
const row = { 'Status updated': midnight, ID: 7, 'On official list?': true };
const safe = Object.fromEntries(Object.entries(row).map(([k, v]) => [k, cellToString(v)]));
if (cellStr(safe['Status updated']).length < 10) throw new Error('date string');
if (cellStr(safe.ID) !== '7') throw new Error('id');
if (cellStr(safe['On official list?']) !== 'TRUE') throw new Error('bool');
console.log('OK sheet cell convert', safe['Status updated']);