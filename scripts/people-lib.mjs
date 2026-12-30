/**
 * Parse and normalize game ownership / contributor people cells.
 * Shared by build-site-lib (Node) and the Apps Script pack of BuildSite.gs.
 */

/** Map alternate spellings / nicknames → canonical display name. */
export const PERSON_ALIASES = {
  'mohammad salman': 'Muhammad Salman',
  'mohammed salman': 'Muhammad Salman',
  'md salman': 'Muhammad Salman',
  'abdul razaq': 'Abdul Razaq Ali',
  'abdul razaq ali': 'Abdul Razaq Ali',
  razaq: 'Abdul Razaq Ali',
  razaak: 'Abdul Razaq Ali',
};

/** Special Made-by tokens that expand to multiple owners. */
export const MADE_BY_EXPANSIONS = {
  both: ['Zaigham', 'Muhammad Salman'],
};

/**
 * Split a multi-person sheet cell into raw name tokens.
 * Separators: `/` `,` `&` `;` and the word `and`.
 */
export function splitPeopleCell(raw) {
  if (raw == null) return [];
  const s = String(raw).trim();
  if (!s) return [];
  return s
    .split(/\s*(?:\/|,|&|;|\band\b)\s*/i)
    .map((part) => part.trim())
    .filter(Boolean);
}

export function normalizePersonToken(raw) {
  if (raw == null) return '';
  return String(raw)
    .replace(/_TS$/i, '')
    .replace(/\s+/g, ' ')
    .trim();
}

/**
 * Build a lookup from lowercased aliases + known spellings → preferred display name.
 * @param {string[]} knownNames Names from the Lists tab and/or data already seen.
 */
export function buildPersonCanonicalMap(knownNames = []) {
  const map = new Map();

  for (const [alias, canonical] of Object.entries(PERSON_ALIASES)) {
    map.set(alias.toLowerCase(), canonical);
  }

  for (const name of knownNames) {
    const n = normalizePersonToken(name);
    if (!n) continue;
    const key = n.toLowerCase();
    if (PERSON_ALIASES[key]) {
      map.set(key, PERSON_ALIASES[key]);
      continue;
    }
    // Prefer the first spelling we registered; later exact matches keep it.
    if (!map.has(key)) map.set(key, n);
  }

  // Ensure alias targets are registered under their own key.
  for (const canonical of Object.values(PERSON_ALIASES)) {
    const key = canonical.toLowerCase();
    if (!map.has(key)) map.set(key, canonical);
  }
  for (const names of Object.values(MADE_BY_EXPANSIONS)) {
    for (const n of names) {
      const key = n.toLowerCase();
      if (!map.has(key)) map.set(key, n);
    }
  }

  return map;
}

/**
 * Canonicalize one person token. Returns { name, warning? }.
 */
export function canonicalizePerson(raw, canonicalMap) {
  const cleaned = normalizePersonToken(raw);
  if (!cleaned) return { name: '', warning: 'empty person token' };

  const key = cleaned.toLowerCase();
  if (key === 'unknown') return { name: 'Unknown' };
  if (key === 'teammate') return { name: 'Teammate', warning: 'placeholder Made by “Teammate”' };

  if (canonicalMap && canonicalMap.has(key)) {
    return { name: canonicalMap.get(key) };
  }
  if (PERSON_ALIASES[key]) {
    return { name: PERSON_ALIASES[key] };
  }

  // Mild cleanup: collapse weird punctuation left after a bad split.
  if (/^[^A-Za-z0-9]+$/.test(cleaned) || cleaned.length < 2) {
    return { name: cleaned, warning: `unusable person token “${cleaned}”` };
  }

  return { name: cleaned };
}

/**
 * Expand a people cell (Made by / Owners / Contributors) into canonical names.
 * Handles the special “Both” token only when the whole cell is that token.
 */
export function expandPeopleCell(raw, canonicalMap) {
  const cleaned = normalizePersonToken(raw);
  const warnings = [];
  if (!cleaned) return { names: [], warnings };

  const wholeKey = cleaned.toLowerCase();
  if (MADE_BY_EXPANSIONS[wholeKey]) {
    const names = [];
    for (const n of MADE_BY_EXPANSIONS[wholeKey]) {
      const { name, warning } = canonicalizePerson(n, canonicalMap);
      if (name) names.push(name);
      if (warning) warnings.push(warning);
    }
    return { names: dedupeNames(names), warnings };
  }

  const tokens = splitPeopleCell(cleaned);
  // If split produced nothing useful but raw was non-empty, flag it.
  if (!tokens.length) {
    warnings.push(`could not parse people cell “${cleaned}”`);
    return { names: ['Unknown'], warnings };
  }

  // Re-join was a no-op split of a single name — fine.
  const names = [];
  for (const token of tokens) {
    const { name, warning } = canonicalizePerson(token, canonicalMap);
    if (warning) warnings.push(warning);
    if (!name) continue;
    names.push(name);
  }

  if (!names.length) {
    warnings.push(`people cell “${cleaned}” yielded no names`);
    return { names: ['Unknown'], warnings };
  }

  return { names: dedupeNames(names), warnings };
}

function dedupeNames(names) {
  const out = [];
  const seen = new Set();
  for (const n of names) {
    const k = n.toLowerCase();
    if (seen.has(k)) continue;
    seen.add(k);
    out.push(n);
  }
  return out;
}

/**
 * Resolve owners + contributors for one game row.
 * - Owners default from Made by; optional Owners column overrides when non-empty.
 * - Contributors come from optional Contributors column; owners are removed from that list.
 */
export function resolveGamePeople(row, canonicalMap) {
  const madeByRaw = String(row?.['Made by'] ?? '').trim();
  const ownersRaw = String(row?.Owners ?? row?.owners ?? '').trim();
  const contributorsRaw = String(row?.Contributors ?? row?.contributors ?? '').trim();

  const warnings = [];
  const ownerSource = ownersRaw || madeByRaw;
  const ownerResult = expandPeopleCell(ownerSource, canonicalMap);
  warnings.push(...ownerResult.warnings.map((w) => `owners: ${w}`));

  let contributors = [];
  if (contributorsRaw) {
    const contribResult = expandPeopleCell(contributorsRaw, canonicalMap);
    warnings.push(...contribResult.warnings.map((w) => `contributors: ${w}`));
    contributors = contribResult.names;
  }

  const owners = ownerResult.names.length ? ownerResult.names : ['Unknown'];
  const ownerKeys = new Set(owners.map((n) => n.toLowerCase()));
  contributors = contributors.filter((n) => !ownerKeys.has(n.toLowerCase()));

  return {
    madeByRaw,
    ownersRaw: ownersRaw || madeByRaw,
    contributorsRaw,
    owners,
    contributors,
    /** @deprecated alias of owners — kept for older UI / filters */
    madeBy: owners,
    warnings,
  };
}

/**
 * Collect every raw people token across game rows (for canonical map seeding).
 */
export function collectRawPeopleNames(gameRows) {
  const names = [];
  for (const row of gameRows || []) {
    for (const header of ['Made by', 'Owners', 'Contributors']) {
      const raw = String(row?.[header] ?? '').trim();
      if (!raw) continue;
      const whole = raw.toLowerCase();
      if (MADE_BY_EXPANSIONS[whole]) {
        names.push(...MADE_BY_EXPANSIONS[whole]);
        continue;
      }
      names.push(...splitPeopleCell(raw));
    }
  }
  return names;
}
