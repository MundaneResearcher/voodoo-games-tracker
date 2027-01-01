import type { Family, Game } from './types';
import { statusColor } from './statusColors';
import { displayVersionLabel } from './versionLabel';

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
  return renderPeopleAvatars(makers, [], ctx, max);
}

/** Owner avatars (filled) plus contributor avatars (outline). */
export function renderPeopleAvatars(
  owners: string[],
  contributors: string[],
  ctx: FamilyRenderCtx,
  max = 5,
): string {
  const items: { name: string; role: 'owner' | 'contributor' }[] = [
    ...owners.map((name) => ({ name, role: 'owner' as const })),
    ...contributors.map((name) => ({ name, role: 'contributor' as const })),
  ];
  const list = items.slice(0, max);
  const extra = items.length > max ? `<span class="maker-more">+${items.length - max}</span>` : '';
  return `<span class="maker-avatars">${list
    .map(
      (p) =>
        `<span class="maker-avatar ${p.role}" title="${ctx.esc(p.role === 'owner' ? 'Owner' : 'Participant')}: ${ctx.esc(p.name)}">${ctx.esc(makerInitials(p.name))}</span>`,
    )
    .join('')}${extra}</span>`;
}

export function renderVersionStrip(order: string[], gameById: Record<string, Game>, ctx: FamilyRenderCtx): string {
  return `<span class="version-strip" aria-label="Version status progression">${order
    .map((id) => {
      const g = gameById[id];
      const c = statusColor(g?.status || '', ctx.themeDark);
      const label = g
        ? displayVersionLabel(g.name, g.familyKey, g.versionLabel, g.versionDepth) || id
        : id;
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
  const NODE_W = 168;
  const NODE_H = 104;
  const GAP_X = 32;
  const GAP_Y = 12;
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

function renderNodeCard(
  id: string,
  gameById: Record<string, Game>,
  ctx: FamilyRenderCtx,
  pos?: { x: number; y: number; w: number; h: number },
): string {
  const g = gameById[id];
  if (!g) return '';
  const accent = statusColor(g.status, ctx.themeDark);
  const gp = g.goodPotential ? '<span class="gp-star" title="Good potential">★</span>' : '';
  const date = (g.statusUpdated || g.stageDate || g.mainDate || g.teamsFirstPosted || '').toString().slice(0, 10);
  const vLabel = displayVersionLabel(g.name, g.familyKey, g.versionLabel, g.versionDepth);
  const owners = g.owners?.length ? g.owners : g.madeBy || [];
  const contributors = g.contributors || [];
  const posStyle = pos
    ? ` style="--node-accent:${accent};left:${pos.x}px;top:${pos.y}px;width:${pos.w}px;min-height:${pos.h}px"`
    : ` style="--node-accent:${accent}"`;
  const posClass = pos ? ' family-node-card-abs' : '';
  return `<button type="button" class="family-node-card${posClass}" data-game="${id}"${posStyle}>
    <span class="family-node-top"><span class="version-tag">${ctx.esc(vLabel)}</span>${gp}</span>
    <span class="family-node-name" title="${ctx.esc(g.name)}">${ctx.esc(g.name)}</span>
    <span class="family-node-id mono small muted">${ctx.esc(id)}</span>
    <span class="family-node-status">${ctx.statusPill(g.status)}</span>
    ${
      owners.length || contributors.length
        ? `<span class="family-node-people">${
            owners.length
              ? `<span class="person-chip-row"><span class="person-chip-label">Owner</span>${owners
                  .map((name) => `<span class="person-chip owner" title="Owner">${ctx.esc(name)}</span>`)
                  .join('')}</span>`
              : ''
          }${
            contributors.length
              ? `<span class="participants-line" title="${contributors.map((name) => ctx.esc(name)).join(', ')}">${contributors.length} participant${contributors.length === 1 ? '' : 's'}</span>`
              : ''
          }</span>`
        : ''
    }
    ${date ? `<span class="family-node-date small muted">${ctx.esc(date)}</span>` : ''}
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
      return renderNodeCard(id, gameById, ctx, p);
    })
    .join('');
  return `<div class="family-dag-host" data-natural-w="${g.width}" data-natural-h="${g.height}" data-fit-default="1" aria-label="Version graph for ${ctx.esc(f.familyKey)}">
    <div class="family-dag-toolbar">
      <button type="button" class="btn secondary family-dag-fit-toggle" aria-pressed="true">Fit to width</button>
      <span class="family-dag-scroll-hint muted small">Scroll horizontally for full graph →</span>
    </div>
    <div class="family-dag-scroll">
      <div class="family-dag-canvas" style="width:${g.width}px;height:${g.height}px">
        <svg class="family-dag-edges family-dag" viewBox="0 0 ${g.width} ${g.height}" width="${g.width}" height="${g.height}" aria-hidden="true">
          <defs><marker id="fam-arrow" markerWidth="8" markerHeight="8" refX="6" refY="3" orient="auto"><path d="M0,0 L6,3 L0,6 Z" fill="var(--accent)"/></marker></defs>
          ${paths}
        </svg>
        <div class="family-dag-nodes">${nodes}</div>
      </div>
    </div>
  </div>`;
}

export function setupFamilyDagFit(root: ParentNode = document): void {
  root.querySelectorAll<HTMLElement>('.family-dag-host').forEach((host) => {
    if (host.dataset.vgtDagBound === '1') {
      host.dispatchEvent(new CustomEvent('vgt-dag-refit'));
      return;
    }
    host.dataset.vgtDagBound = '1';
    const scroll = host.querySelector<HTMLElement>('.family-dag-scroll');
    const canvas = host.querySelector<HTMLElement>('.family-dag-canvas');
    const hint = host.querySelector<HTMLElement>('.family-dag-scroll-hint');
    const btn = host.querySelector<HTMLButtonElement>('.family-dag-fit-toggle');
    const naturalW = Number(host.dataset.naturalW || 0);
    const naturalH = Number(host.dataset.naturalH || 0);
    let fitToWidth = host.dataset.fitDefault === '1';

    const apply = () => {
      if (!scroll || !canvas || naturalW <= 0) return;
      const avail = scroll.clientWidth;
      const overflow = naturalW > avail + 4;
      if (fitToWidth && overflow) {
        const scale = avail / naturalW;
        host.classList.add('is-fit');
        canvas.style.transform = `scale(${scale})`;
        canvas.style.transformOrigin = 'top left';
        scroll.style.height = `${Math.ceil(naturalH * scale) + 4}px`;
        if (hint) hint.hidden = true;
        if (btn) {
          btn.textContent = 'Actual size';
          btn.setAttribute('aria-pressed', 'true');
          btn.disabled = false;
        }
      } else {
        host.classList.remove('is-fit');
        canvas.style.transform = '';
        canvas.style.transformOrigin = '';
        scroll.style.height = '';
        if (hint) hint.hidden = !overflow;
        if (btn) {
          btn.textContent = 'Fit to width';
          btn.setAttribute('aria-pressed', 'false');
          btn.disabled = !overflow;
        }
      }
    };

    btn?.addEventListener('click', () => {
      fitToWidth = !fitToWidth;
      apply();
    });
    host.addEventListener('vgt-dag-refit', apply);
    apply();
    if (typeof ResizeObserver !== 'undefined' && scroll) {
      const ro = new ResizeObserver(() => apply());
      ro.observe(scroll);
    }
  });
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
      <div class="family-overview-foot">${f.versionCount > 1 ? '<span class="people-scope">Across all versions</span>' : ''}${renderPeopleAvatars(f.owners?.length ? f.owners : f.madeBy || [], f.contributors || [], ctx)}${(f.contributors || []).length ? `<span class="participants-line"><span class="participants-label">Participants</span> ${(f.contributors || []).map((name) => ctx.esc(name)).join(', ')}</span>` : ''}</div>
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
