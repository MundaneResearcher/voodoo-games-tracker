#!/usr/bin/env node
/**
 * Transforms raw tracker CSV/JSON into public/data/site.json for the static site.
 * Strips private fields (emails, meet links, payment terms, etc.) at build time.
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { parse as parseCsvSync } from 'csv-parse/sync';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.join(__dirname, '..');
const DATA = path.join(ROOT, 'data');
const OUT = path.join(ROOT, 'public', 'data');

const STATUSES = [
  'New Proposal',
  'To Validate',
  'Green Lit',
  'Iterate',
  'Shelved',
  'Not Submitted',
  'In development',
  'Prototype ready',
  'In QA',
  'On hold',
];

const STATUS_ALIASES = {
  'green lit': 'Green Lit',
  greenlit: 'Green Lit',
  'passed / iterate': 'Iterate',
  'on hold': 'On hold',
  'prototype ready': 'Prototype ready',
  'in development': 'In development',
  'in qa': 'In QA',
  'new proposal': 'New Proposal',
  'to validate': 'To Validate',
  shelved: 'Shelved',
  iterate: 'Iterate',
  'not submitted': 'Not Submitted',
};

function normalizeStatus(raw) {
  if (!raw || !String(raw).trim()) return 'Not Submitted';
  const key = String(raw).trim().toLowerCase().replace(/\s+/g, ' ');
  if (STATUS_ALIASES[key]) return STATUS_ALIASES[key];
  const found = STATUSES.find((s) => s.toLowerCase() === key);
  return found || String(raw).trim();
}

function parseCsv(text) {
  return parseCsvSync(text, {
    columns: true,
    skip_empty_lines: true,
    relax_column_count: true,
    bom: true,
  });
}

const EMAIL_RE = /[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}/g;
const MAILTO_RE = /mailto:[^\s)\]"']+/gi;
const MEET_RE = /https?:\/\/(meet\.google\.com|calendar\.google\.com)[^\s)\]"']*/gi;
const SCRIBBL_RE = /https?:\/\/[^\s)\]"']*scribbl[^\s)\]"']*/gi;
const PAYMENT_RE =
  /\$[\d,]+(?:\.\d{2})?|\b(?:fee|bonus|payment|contract|co-signature|signed contract)\b/gi;

function stripPrivateText(text) {
  if (!text) return '';
  let s = String(text);
  s = s.replace(MAILTO_RE, '[redacted]');
  s = s.replace(EMAIL_RE, '[redacted]');
  s = s.replace(MEET_RE, '[redacted]');
  s = s.replace(SCRIBBL_RE, '[redacted]');
  s = s.replace(PAYMENT_RE, (m) => (m.startsWith('$') ? '[amount redacted]' : '[redacted]'));
  return s.trim();
}

function splitUrls(cell) {
  if (!cell) return [];
  return String(cell)
  .split(/\s+/)
  .map((u) => u.replace(/[>,;)]+$/, '').trim())
  .filter((u) => /^https?:\/\//i.test(u));
}

function buildTypeFromUrl(url) {
  const u = url.toLowerCase();
  if (u.includes('.apk') || u.includes('application/vnd.android')) return 'APK';
  if (u.includes('itch.io')) return 'itch.io / web';
  if (u.includes('drive.google.com')) return 'Drive artifact';
  if (u.includes('github.com') || u.includes('gitlab')) return 'Repo';
  if (u.includes('notion.')) return 'Notion';
  if (u.endsWith('.html') || u.includes('pages.dev') || u.includes('netlify')) return 'Web build';
  if (u.includes('docs.google.com/document')) return 'Doc';
  return 'Link';
}

const MONTHS = {
  jan: '01',
  feb: '02',
  mar: '03',
  apr: '04',
  may: '05',
  jun: '06',
  jul: '07',
  aug: '08',
  sep: '09',
  oct: '10',
  nov: '11',
  dec: '12',
};

function parseDateLoose(raw) {
  if (!raw) return null;
  const s = String(raw).trim();
  let m = s.match(/(\d{4})-(\d{2})-(\d{2})/);
  if (m) return m[0];
  m = s.match(/(\d{1,2})\s+([A-Za-z]{3})\s+(\d{4})/);
  if (m) {
    const mon = MONTHS[m[2].toLowerCase()];
    if (mon) return `${m[3]}-${mon}-${String(m[1]).padStart(2, '0')}`;
  }
  return null;
}

function isExportNoiseHistory(ev) {
  const src = String(ev.source || '');
  const reason = String(ev.reason || '');
  if (src === 'Games tracker: Status updated') return true;
  if (/Tracker last recorded Status/i.test(reason)) return true;
  if (src === 'Games tracker: Stage date or last update' && /Tracker stage date or last update/i.test(reason)) {
    return true;
  }
  return false;
}

function timelinePriority(type, ev) {
  if (type === 'meeting') return 100;
  if (type === 'posted') return 80;
  if (type === 'link') return 70;
  if (type === 'history' && !isExportNoiseHistory(ev)) return 60;
  if (type === 'history') return 10;
  return 40;
}

function timelineLabel(type, ev, status) {
  if (type === 'meeting') return 'Voodoo portfolio review';
  if (type === 'posted') return 'First posted on Teams';
  if (type === 'link') return ev.linkLabel || 'Prototype link shared';
  if (status && isExportNoiseHistory(ev)) return `Status: ${status}`;
  if (status) return `Status → ${status}`;
  if (type === 'history' && /meeting/i.test(ev.source || '')) return 'Status change (review)';
  return 'Activity update';
}

function collapseTimeline(events) {
  const byKey = new Map();
  for (const e of events) {
    const key = `${e.date}|${e.gameId}`;
    const prev = byKey.get(key);
    if (!prev || e.priority > prev.priority) byKey.set(key, e);
  }
  return [...byKey.values()].sort(
    (a, b) => b.date.localeCompare(a.date) || a.gameName.localeCompare(b.gameName),
  );
}

function dropExportNoiseWhenBetterExists(events) {
  const hasReal = new Set();
  for (const e of events) {
    if (!e.isExportNoise) hasReal.add(e.gameId);
  }
  return events.filter((e) => !e.isExportNoise || !hasReal.has(e.gameId));
}

function versionFamilyKey(name) {
  const base = String(name)
    .replace(/\s*\(.*?v\d+.*?\)\s*$/i, '')
    .replace(/\s+v\d+(\.\d+)?$/i, '')
    .replace(/\s+V\d+(\.\d+)?$/i, '')
    .trim();
  return base || name;
}

function normalizePerson(raw) {
  if (!raw) return 'Unknown';
  return String(raw)
    .replace(/_TS$/i, '')
    .replace(/\s+/g, ' ')
    .trim();
}

function expandMadeBy(raw) {
  const p = normalizePerson(raw);
  if (!p || p.toLowerCase() === 'unknown') return ['Unknown'];
  if (p.toLowerCase() === 'both') return ['Zaigham', 'Mohammad Salman'];
  if (p.includes('/') || p.includes('&')) {
    return p.split(/[/&]/).map((x) => normalizePerson(x)).filter(Boolean);
  }
  return [p];
}

function deriveGenreMechanic(game, overrides) {
  const id = game.id;
  const ov = overrides.genreOverrides?.[id] || {};
  const mechOv = overrides.mechanicOverrides?.[id] || {};
  let genre = ov.genre || game.genreRaw || '';
  let mechanic = mechOv.mechanic || game.mechanicRaw || '';
  let genreDerived = !ov.genre && !!game.genreRaw;
  let mechanicDerived = !mechOv.mechanic && !!game.mechanicRaw;
  if (!genre) {
    const notes = (game.notes + ' ' + game.pitch).toLowerCase();
    if (notes.includes('puzzle')) genre = 'Casual puzzle';
    else if (notes.includes('arcade')) genre = 'Arcade';
    else genre = 'Casual';
    genreDerived = true;
  }
  if (!mechanic) {
    const n = (game.name + ' ' + game.notes).toLowerCase();
    if (n.includes('pack') || n.includes('suitcase') || n.includes('cargo')) mechanic = 'Packing';
    else if (n.includes('cookie') || n.includes('shift')) mechanic = 'Grid shift / match';
    else if (n.includes('hop')) mechanic = 'Hop / movement';
    mechanicDerived = true;
  }
  return {
    genre: genre.trim(),
    mechanic: mechanic.trim(),
    genreDerived,
    mechanicDerived,
  };
}

function submittedStatuses() {
  return new Set(['Green Lit', 'Iterate', 'Shelved', 'To Validate', 'In development', 'Prototype ready', 'In QA', 'On hold']);
}

function main() {
  const gamesCsv = fs.readFileSync(path.join(DATA, 'Voodoo_Games_Tracker_Games.csv'), 'utf8');
  const linksCsv = fs.readFileSync(path.join(DATA, 'Voodoo_Games_Tracker_All_Links.csv'), 'utf8');
  const meetingsRaw = JSON.parse(fs.readFileSync(path.join(DATA, 'meetings.json'), 'utf8'));
  const historyRaw = JSON.parse(fs.readFileSync(path.join(DATA, 'game_history.json'), 'utf8'));
  const tags = JSON.parse(fs.readFileSync(path.join(DATA, 'tags.json'), 'utf8'));

  const gameRows = parseCsv(gamesCsv);
  const linkRows = parseCsv(linksCsv);

  const games = gameRows.map((r) => {
    const id = r.ID?.trim();
    const itchUrls = splitUrls(r['itch.io / build link']);
    const otherUrls = splitUrls(r['Other links']);
    return {
      id,
      name: stripPrivateText(r['Game name']),
      pitch: stripPrivateText(r['One-line pitch']),
      description: stripPrivateText(r.Description),
      genreRaw: stripPrivateText(r.Genre),
      mechanicRaw: stripPrivateText(r['Core mechanic']),
      madeByRaw: r['Made by'],
      itchAccount: stripPrivateText(r['Developer / itch account']),
      status: normalizeStatus(r.Status),
      onOfficialList: /^yes$/i.test(String(r['On official list?'] || '').trim()),
      statusUpdated: parseDateLoose(r['Status updated']) || parseDateLoose(r['Stage date or last update']),
      stageDate: parseDateLoose(r['Stage date or last update']),
      teamsPostedBy: normalizePerson(r['Teams posted by']),
      teamsFirstPosted: r['Teams first posted']?.trim() || null,
      repoPath: r['Repo or folder']?.trim() || null,
      testNotes: stripPrivateText(r['Test result or KPI notes']),
      nextStep: stripPrivateText(r['Next step']),
      notes: stripPrivateText(r['Notes/source']),
      primaryUrls: itchUrls,
      otherUrls,
    };
  });

  for (const g of games) {
    const tagsInfo = deriveGenreMechanic(g, tags);
    g.genre = tagsInfo.genre;
    g.mechanic = tagsInfo.mechanic;
    g.genreDerived = tagsInfo.genreDerived;
    g.mechanicDerived = tagsInfo.mechanicDerived;
    g.madeBy = expandMadeBy(g.madeByRaw);
    g.familyKey = versionFamilyKey(g.name);
  }

  const gameById = Object.fromEntries(games.map((g) => [g.id, g]));

  const links = [];
  for (const row of linkRows) {
    const gameId = (row['Matched game ID'] || '').trim();
    const notGame = !gameId || /^not a game$/i.test(gameId);
    const url = (row.URL || '').trim();
    const category = stripPrivateText(row.Category);
    const labelOnly = notGame;
    let href = null;
    if (!labelOnly && url && /^https?:\/\//i.test(url)) {
      const cleaned = stripPrivateText(url);
      if (!cleaned.includes('[redacted]') && /^https?:\/\//i.test(cleaned)) href = cleaned;
    }
    if (labelOnly && !category) continue;
    links.push({
      url: href,
      label: category || (row['What is it?'] || 'Link').trim() || 'Not a game',
      gameId: notGame ? null : gameId,
      gameName: stripPrivateText(row['Game name']),
      postedBy: normalizePerson(row['Posted by']),
      date: row.Date?.trim() || null,
      buildType: href ? buildTypeFromUrl(href) : null,
      labelOnly,
    });
  }

  for (const g of games) {
    g.links = links.filter((l) => l.gameId === g.id && (l.url || !l.labelOnly));
    const types = [...new Set(g.links.filter((l) => l.buildType).map((l) => l.buildType))];
    if (g.primaryUrls.length && !types.includes('itch.io / web')) types.push('itch.io / web');
    g.buildTypes = types;
  }

  const historyById = {};
  const today = new Date('2026-12-07T12:00:00Z');
  for (const entry of historyRaw) {
    const h = entry.history.map((ev) => ({
      date: parseDateLoose(ev.date) || ev.date,
      status: ev.status ? normalizeStatus(ev.status) : null,
      reason: stripPrivateText(ev.reason),
      source: stripPrivateText(ev.source),
    }));
    historyById[entry.game_id] = {
      gameId: entry.game_id,
      game: entry.game,
      currentStatus: normalizeStatus(entry.current_status),
      history: h,
    };
    const g = gameById[entry.game_id];
    if (g) {
      let lastChange = null;
      for (let i = h.length - 1; i >= 0; i--) {
        if (!h[i].status) continue;
        const noise = isExportNoiseHistory(h[i]);
        if (!noise) {
          lastChange = h[i].date;
          break;
        }
        if (!lastChange) lastChange = h[i].date;
      }
      const nonNoise = h.filter((ev) => ev.status && !isExportNoiseHistory(ev));
      if (nonNoise.length) lastChange = nonNoise[nonNoise.length - 1].date;
      if (!lastChange && g.statusUpdated) lastChange = g.statusUpdated;
      if (lastChange) {
        const d = new Date(lastChange + 'T00:00:00Z');
        g.daysInStatus = Math.max(0, Math.round((today - d) / 86400000));
        g.statusSince = lastChange;
      } else {
        g.daysInStatus = null;
        g.statusSince = null;
      }
      g.history = h;
    }
  }

  for (const g of games) {
    if (!g.history) g.history = historyById[g.id]?.history || [];
    if (g.daysInStatus === undefined) g.daysInStatus = null;
  }

  const families = {};
  for (const g of games) {
    if (!families[g.familyKey]) {
      families[g.familyKey] = { familyKey: g.familyKey, gameIds: [], statuses: [] };
    }
    families[g.familyKey].gameIds.push(g.id);
  }
  for (const f of Object.values(families)) {
    f.gameIds.sort((a, b) => {
      const ga = gameById[a];
      const gb = gameById[b];
      return ga.name.localeCompare(gb.name, undefined, { numeric: true });
    });
    f.statuses = f.gameIds.map((id) => ({
      id,
      name: gameById[id].name,
      status: gameById[id].status,
      statusSince: gameById[id].statusSince,
    }));
  }

  const submitted = submittedStatuses();
  const people = {};
  for (const g of games) {
    for (const person of g.madeBy) {
      if (!people[person]) {
        people[person] = {
          name: person,
          gameIds: [],
          statusCounts: Object.fromEntries(STATUSES.map((s) => [s, 0])),
          submitted: 0,
          greenLit: 0,
        };
      }
      people[person].gameIds.push(g.id);
      people[person].statusCounts[g.status] = (people[person].statusCounts[g.status] || 0) + 1;
      if (submitted.has(g.status) && g.onOfficialList) people[person].submitted++;
      if (g.status === 'Green Lit') people[person].greenLit++;
    }
  }
  for (const p of Object.values(people)) {
    p.hitRate = p.submitted > 0 ? Math.round((p.greenLit / p.submitted) * 1000) / 10 : null;
    p.gameIds.sort();
  }

  const themeMap = tags.reasonThemeLabels || {};
  const reasonThemes = {};
  const meetings = meetingsRaw.map((m) => {
    const decisions = (m.decisions || []).map((d) => {
      const oldStatus = gameById[d.game_id]?.status;
      const themes = (d.reason_themes || []).map((t) => themeMap[t] || t);
      for (const t of d.reason_themes || []) {
        const label = themeMap[t] || t;
        if (!reasonThemes[label]) reasonThemes[label] = { label, count: 0, examples: [] };
        reasonThemes[label].count++;
        if (reasonThemes[label].examples.length < 5) {
          reasonThemes[label].examples.push(d.game);
        }
      }
      return {
        game: d.game,
        gameId: d.game_id,
        oldStatus: oldStatus || null,
        newStatus: normalizeStatus(d.new_status),
        reason: stripPrivateText(d.reason),
        requiredChanges: (d.required_changes || []).map(stripPrivateText),
        reasonThemes: themes,
      };
    });
    return {
      date: m.date,
      title: stripPrivateText(m.title),
      docUrl: m.doc_url && !String(m.doc_url).match(MEET_RE) ? m.doc_url : null,
      summary: stripPrivateText(m.summary),
      decisions,
    };
  });

  // Drop meeting sections that routinely contain contract/payment or internal ops detail.
  for (const m of meetings) {
    for (const d of m.decisions) {
      d.reason = stripPrivateText(d.reason);
    }
  }

  const timelineRaw = [];
  for (const g of games) {
    for (const ev of g.history) {
      if (!ev.date) continue;
      const noise = isExportNoiseHistory(ev);
      timelineRaw.push({
        date: ev.date,
        gameId: g.id,
        gameName: g.name,
        status: ev.status,
        label: timelineLabel('history', ev, ev.status),
        type: 'history',
        priority: timelinePriority('history', ev),
        isExportNoise: noise,
      });
    }
    if (g.teamsFirstPosted) {
      const d = parseDateLoose(g.teamsFirstPosted);
      if (d) {
        timelineRaw.push({
          date: d,
          gameId: g.id,
          gameName: g.name,
          status: null,
          label: 'First posted on Teams',
          type: 'posted',
          priority: timelinePriority('posted', {}),
          isExportNoise: false,
        });
      }
    }
    const stage = parseDateLoose(g.stageDate) || g.statusUpdated;
    if (stage && !g.history.some((ev) => ev.date === stage)) {
      const pseudo = {
        source: 'Games tracker: Stage date or last update',
        reason: 'Stage milestone from tracker',
      };
      const noise = isExportNoiseHistory(pseudo);
      if (!noise) {
        timelineRaw.push({
          date: stage,
          gameId: g.id,
          gameName: g.name,
          status: g.status,
          label: `Milestone · ${g.status}`,
          type: 'history',
          priority: timelinePriority('history', pseudo),
          isExportNoise: false,
        });
      }
    }
  }
  for (const row of links) {
    if (!row.gameId || !row.date) continue;
    const d = parseDateLoose(row.date);
    if (!d) continue;
    const g = gameById[row.gameId];
    if (!g) continue;
    timelineRaw.push({
      date: d,
      gameId: g.id,
      gameName: g.name,
      status: null,
      label: `Link · ${row.buildType || row.label}`,
      type: 'link',
      priority: timelinePriority('link', { linkLabel: row.label }),
      isExportNoise: false,
    });
  }
  for (const m of meetings) {
    for (const d of m.decisions) {
      timelineRaw.push({
        date: m.date,
        gameId: d.gameId,
        gameName: d.game,
        status: d.newStatus,
        label: 'Voodoo portfolio review',
        type: 'meeting',
        priority: timelinePriority('meeting', {}),
        isExportNoise: false,
      });
    }
  }

  const timelineForCoverage = collapseTimeline(timelineRaw);
  let withRealDate = 0;
  let exportDateOnly = 0;
  for (const g of games) {
    const ge = timelineForCoverage.filter((e) => e.gameId === g.id);
    const real = ge.filter((e) => !e.isExportNoise);
    g.hasRealDate = real.length > 0;
    g.anchorDate = real.length ? real.map((e) => e.date).sort()[0] : ge.length ? ge[0].date : null;
    if (g.hasRealDate) withRealDate++;
    else exportDateOnly++;
  }

  const finalizeTimeline = (list) =>
    list.map((e) => ({
      ...e,
      gameName: e.gameName || gameById[e.gameId]?.name || e.gameId || 'Unknown game',
      label: e.label || 'Update',
    }));

  const timelineDisplay = finalizeTimeline(dropExportNoiseWhenBetterExists(timelineForCoverage));
  const timelineEvents = timelineDisplay;
  const recentSorted = [
    ...timelineDisplay.filter((e) => !e.isExportNoise),
    ...timelineDisplay.filter((e) => e.isExportNoise),
  ];
  const recentTimeline = recentSorted.slice(0, 12);

  const statusCounts = Object.fromEntries(STATUSES.map((s) => [s, 0]));
  for (const g of games) statusCounts[g.status] = (statusCounts[g.status] || 0) + 1;

  const site = {
    generatedAt: new Date().toISOString(),
    sourceSheet:
      'https://docs.google.com/spreadsheets/d/1wAPd4Bon1aUtaM9ickGiWfUQWc80K2aiepnhr4ruVAM/edit',
    statuses: STATUSES,
    statusCounts,
    games,
    links: links.filter((l) => !l.labelOnly || l.gameId),
    meetings,
    reasonThemes: Object.values(reasonThemes).sort((a, b) => b.count - a.count),
    families: Object.values(families).sort((a, b) => a.familyKey.localeCompare(b.familyKey)),
    people: Object.values(people).sort((a, b) => a.name.localeCompare(b.name)),
    timelineEvents,
    recentTimeline,
    dateCoverage: {
      withRealDate,
      exportDateOnly,
      total: games.length,
    },
    genres: [...new Set(games.map((g) => g.genre))].filter(Boolean).sort(),
    mechanics: [...new Set(games.map((g) => g.mechanic))].filter(Boolean).sort(),
    buildTypes: [...new Set(games.flatMap((g) => g.buildTypes))].sort(),
  };

  fs.mkdirSync(OUT, { recursive: true });
  fs.writeFileSync(path.join(OUT, 'site.json'), JSON.stringify(site, null, 2));
  console.log(
    `Wrote ${site.games.length} games, ${site.links.length} links → public/data/site.json`,
  );
  console.log(
    `Date coverage: ${withRealDate} with real dates, ${exportDateOnly} export-date-only (of ${games.length})`,
  );
}

main();