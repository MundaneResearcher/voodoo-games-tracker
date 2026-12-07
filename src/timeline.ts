import type { Game, TimelineEvent } from './types';

type LooseTimeline = Partial<TimelineEvent> & { game?: string; reason?: string };

/** Normalize legacy / partial timeline rows from site.json. */
export function normalizeTimelineEvent(e: LooseTimeline, gameById: Record<string, Game>): TimelineEvent {
  const gameId = e.gameId ?? '';
  const game = gameById[gameId];
  return {
    date: e.date ?? '',
    gameId,
    gameName: e.gameName ?? e.game ?? game?.name ?? (gameId || 'Unknown game'),
    status: e.status ?? null,
    label: e.label ?? ((typeof e.reason === 'string' ? e.reason : '') || 'Update'),
    type: e.type ?? 'history',
    priority: typeof e.priority === 'number' ? e.priority : 0,
    isExportNoise: Boolean(e.isExportNoise),
  };
}

/** Collapse to one row per game per calendar day (highest priority wins). */
export function collapseTimelineEvents(events: TimelineEvent[]): TimelineEvent[] {
  const byKey = new Map<string, TimelineEvent>();
  for (const e of events) {
    const key = `${e.date}|${e.gameId}`;
    const prev = byKey.get(key);
    if (!prev || e.priority > prev.priority) byKey.set(key, e);
  }
  return [...byKey.values()].sort(
    (a, b) =>
      b.date.localeCompare(a.date) ||
      (a.gameName ?? '').localeCompare(b.gameName ?? ''),
  );
}

export function filterExportNoiseWhenBetterExists(events: TimelineEvent[]): TimelineEvent[] {
  const hasReal = new Set<string>();
  for (const e of events) {
    if (!e.isExportNoise) hasReal.add(e.gameId);
  }
  return events.filter((e) => !e.isExportNoise || !hasReal.has(e.gameId));
}