import type { Family, Game } from './types';
import { statusColor } from './statusColors';

export type FamilyRenderCtx = {
  esc: (s: string | null | undefined) => string;
  statusPill: (status: string) => string;
  themeDark: boolean;
};

function gameSortKey(g: Game | undefined): string {
  if (!g) return '9999';
  const d = g.teamsFirstPosted || g.mainDate || g.anchorDate || '';
  return (d ? d + 'T' : '9999-') + g.id;
}

export function familyLatestActivity(f: Family, gameById: Record<string, Game>): string {
  let max = f.firstVersionDate || '';
  for (const id of f.gameIds) {
    const g = gameById[id];
    if (!g) continue;
    const candidates = [g.statusUpdated, g.stageDate, g.mainDate, g.teamsFirstPosted].filter(Boolean) as string[];
    for (const c of candidates) {
      const d = c.slice(0, 10);
      if (d > max) max = d;
    }
  }
  return max;
}

export function familyFirstPosted(f: Family, gameById: Record<string, Game>): string {
  if (f.firstVersionDate) return f.firstVersionDate.slice(0, 10);
  let min = '';
  for (const id of f.gameIds) {
    const d = gameById[id]?.teamsFirstPosted?.slice(0, 10) || '';
    if (d && (!min || d < min)) min = d;
  }
  return min;
}

export function familyDateSpanLabel(f: Family, gameById: Record<string, Game>): string {
  const first = familyFirstPosted(f, gameById);
  const last = familyLatestActivity(f, gameById);
  if (first && last) return first === last ? first : `${first} → ${last}`;
  return first || last || '—';
}

export function familyHasKilled(f: Family, gameById: Record<string, Game>): boolean {
  return f.gameIds.some((id) => gameById[id]?.status === 'Killed');
}

export function versionOrderForFamily(f: Family, gameById: Record<string, Game>): string[] {
  if (f.versionOrder?.length) return [...f.versionOrder];
  return [...f.gameIds].sort((a, b) => gameSortKey(gameById[a]).localeCompare(gameSortKey(gameById[b])) || a.localeCompare(b));
}

export function statusProgressionLine(order: string[], gameById: Record<string, Game>): string {
  const parts: string[] = [];
  for (const id of order) {
    const st = gameById[id]?.status;
    if (!st) continue;
    if (parts.length === 0 || parts[parts.length - 1] !== st) parts.push(st);
  }
  return parts.join(' → ');
}

function makerInitials(name: string): string {
  return name
    .split(/\s+/)
    .map((w) => w[0])
    .join('')
    .slice(0, 2)
    .toUpperCase();
}

export function renderMakerAvatars(makers: string[], ctx: FamilyRenderCtx, max = 4): string {
  const list = makers.slice(0, max);
  const extra = makers.length > max ? `<span class="maker-more">+${makers.length - max}</span>` : '';
  return `<span class="maker-avatars">${list.map((m) => `<span class="maker-avatar" title="${ctx.esc(m)}">${ctx.esc(makerInitials(m))}</span>`).join('')}${extra}</span>`;
}

export function renderVersionStrip(order: string[], gameById: Record<string, Game>, ctx: FamilyRenderCtx): string {
  return `<span class="version-strip" aria-label="Version status progression">${order
    .map((id) => {
      const g = gameById[id];
      const c = statusColor(g?.status || '', ctx.themeDark);
      const label = g?.versionLabel || id;
      return `<span class="version-dot" style="--dot:${c}" title="${ctx.esc(label)} · ${ctx.esc(g?.status || '')}"></span>`;
    })
    .join('')}</span>`;
}

type GraphLayout = {
  order: string[];
  depths: Record<string, number>;
  pos: Record<string, { x: number; y: number; w: number; h: number }>;
  edges: { from: string; to: string }[];
  width: number;
  height: number;
};

function computeDepths(ids: string[], gameById: Record<string, Game>): Record<string, number> {
  const set = new Set(ids);
  const depths: Record<string, number> = {};
  const visit = (id: string, stack: Set<string>): number => {
    if (depths[id] != null) return depths[id];
    if (stack.has(id)) return 1;
    stack.add(id);
    const prevs = (gameById[id]?.previousVersionIds || []).filter((p) => set.has(p));
    const d = prevs.length ? Math.max(...prevs.map((p) => visit(p, stack))) + 1 : 1;
    depths[id] = d;
    stack.delete(id);
    return d;
  };
  for (const id of ids) visit(id, new Set());
  return depths;
}

export function layoutFamilyGraph(f: Family, gameById: Record<string, Game>): GraphLayout {
  const order = versionOrderForFamily(f, gameById);
  const set = new Set(order);
  const depths = computeDepths(order, gameById);
  const byLayer = new Map<number, string[]>();
  for (const id of order) {
    const L = depths[id] || 1;
    if (!byLayer.has(L)) byLayer.set(L, []);
    byLayer.get(L)!.push(id);
  }
  const layers = [...byLayer.keys()].sort((a, b) => a - b);
  const NODE_W = 172;
  const NODE_H = 78;
  const GAP_X = 44;
  const GAP_Y = 10;
  let maxRows = 1;
  for (const L of layers) maxRows = Math.max(maxRows, byLayer.get(L)!.length);
  const pos: GraphLayout['pos'] = {};
  for (const L of layers) {
    const row = byLayer.get(L)!.sort((a, b) => gameSortKey(gameById[a]).localeCompare(gameSortKey(gameById[b])));
    const blockH = row.length * NODE_H + (row.length - 1) * GAP_Y;
    const y0 = (maxRows * NODE_H + (maxRows - 1) * GAP_Y - blockH) / 2;
    row.forEach((id, i) => {
      pos[id] = {
        x: (L - 1) * (NODE_W + GAP_X),
        y: y0 + i * (NODE_H + GAP_Y),
        w: NODE_W,
        h: NODE_H,
      };
    });
  }
  const edges: { from: string; to: string }[] = [];
  for (const id of order) {
    const prevs = (gameById[id]?.previousVersionIds || []).filter((p) => set.has(p));
    if (prevs.length) {
      for (const p of prevs) edges.push({ from: p, to: id });
    }
  }
  if (!edges.length && order.length > 1) {
    for (let i = 1; i < order.length; i++) edges.push({ from: order[i - 1], to: order[i] });
  }
  const width = layers.length * NODE_W + Math.max(0, layers.length - 1) * GAP_X + 24;
  const height = maxRows * NODE_H + Math.max(0, maxRows - 1) * GAP_Y + 24;
  return { order, depths, pos, edges, width, height };
}

function renderNodeCard(id: string, gameById: Record<string, Game>, ctx: FamilyRenderCtx): string {
  const g = gameById[id];
  if (!g) return '';
  const accent = statusColor(g.status, ctx.themeDark);
  const gp = g.goodPotential ? '<span class="gp-star" title="Good potential">★</span>' : '';
  const date = (g.statusUpdated || g.stageDate || g.mainDate || g.teamsFirstPosted || '').toString().slice(0, 10);
  return `<button type="button" class="family-node-card" data-game="${id}" style="--node-accent:${accent}">
    <span class="family-node-top"><span class="version-tag">${ctx.esc(g.versionLabel || '')}</span>${gp}</span>
    <strong class="family-node-name">${ctx.esc(g.name)}</strong>
    ${ctx.statusPill(g.status)}
    <span class="small muted family-node-meta">${ctx.esc(g.madeBy.slice(0, 2).join(', '))}${date ? ` · ${ctx.esc(date)}` : ''}</span>
  </button>`;
}

export function renderFamilyDagSvg(f: Family, gameById: Record<string, Game>, ctx: FamilyRenderCtx): string {
  const g = layoutFamilyGraph(f, gameById);
  const paths = g.edges
    .map(({ from, to }) => {
      const a = g.pos[from];
      const b = g.pos[to];
      if (!a || !b) return '';
      const x1 = a.x + a.w;
      const y1 = a.y + a.h / 2;
      const x2 = b.x;
      const y2 = b.y + b.h / 2;
      const mid = (x1 + x2) / 2;
      return `<path class="draw" d="M${x1} ${y1} H${mid} V${y2} H${x2}" marker-end="url(#fam-arrow)" />`;
    })
    .join('');
  const nodes = g.order
    .map((id) => {
      const p = g.pos[id];
      if (!p) return '';
      return `<foreignObject x="${p.x}" y="${p.y}" width="${p.w}" height="${p.h}" class="family-node-fo">${renderNodeCard(id, gameById, ctx)}</foreignObject>`;
    })
    .join('');
  return `<div class="family-dag-scroll"><svg class="family-dag" viewBox="0 0 ${g.width} ${g.height}" width="${g.width}" height="${g.height}" aria-label="Version graph for ${ctx.esc(f.familyKey)}">
    <defs><marker id="fam-arrow" markerWidth="8" markerHeight="8" refX="6" refY="3" orient="auto"><path d="M0,0 L6,3 L0,6 Z" fill="var(--accent)"/></marker></defs>
    ${paths}${nodes}
  </svg></div>`;
}

export function renderFamilyOverviewCard(
  f: Family,
  gameById: Record<string, Game>,
  ctx: FamilyRenderCtx,
  opts: { compact?: boolean; active?: boolean },
): string {
  const order = versionOrderForFamily(f, gameById);
  const multi = f.versionCount > 1;
  const killed = familyHasKilled(f, gameById);
  const gp = f.goodPotential ? '<span class="gp-star" title="Good potential in family">★</span>' : '';
  const nav = JSON.stringify({ view: 'families', family: f.familyKey });
  return `<article class="family-overview-card${opts.compact ? ' compact' : ''}${opts.active ? ' active' : ''}">
    <button type="button" class="family-overview-btn" data-nav='${nav}'>
      <div class="family-overview-head">
        <h3 class="family-overview-title">${ctx.esc(f.familyKey)}</h3>
        <div class="family-overview-badges">${ctx.statusPill(f.status)}${gp}${killed ? '<span class="killed-marker">Killed</span>' : ''}</div>
      </div>
      <p class="family-overview-meta muted small">
        <span>${f.versionCount} version${f.versionCount === 1 ? '' : 's'}</span>
        <span aria-hidden="true"> · </span>
        <span>${ctx.esc(familyDateSpanLabel(f, gameById))}</span>
      </p>
      ${multi ? renderVersionStrip(order, gameById, ctx) : ''}
      <div class="family-overview-foot">${renderMakerAvatars(f.madeBy, ctx)}</div>
    </button>
  </article>`;
}

export function renderFamilyDetail(
  f: Family,
  gameById: Record<string, Game>,
  ctx: FamilyRenderCtx,
): string {
  const order = versionOrderForFamily(f, gameById);
  const progression = statusProgressionLine(order, gameById);
  return `<div class="family-detail panel-inner">
    <div class="family-detail-head">
      <div>
        <h3>${ctx.esc(f.familyKey)}</h3>
        <p class="muted small">${f.versionCount} versions · ${ctx.esc(familyDateSpanLabel(f, gameById))}</p>
        ${progression ? `<p class="family-progression"><span class="muted">Progression:</span> ${progression.split(' → ').map((s) => ctx.statusPill(s)).join(' <span aria-hidden="true">→</span> ')}</p>` : ''}
      </div>
      <button type="button" class="btn secondary" data-nav='${JSON.stringify({ view: 'families', family: null })}'>Close</button>
    </div>
    ${renderFamilyDagSvg(f, gameById, ctx)}
    <div class="family-dag-vertical" aria-label="Version list">
      ${order.map((id) => `<div class="family-dag-v-row">${renderNodeCard(id, gameById, ctx)}</div>`).join('')}
    </div>
  </div>`;
}