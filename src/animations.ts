import confetti from 'canvas-confetti';
import type { SiteData } from './types';
import { statusColor } from './statusColors';
import { setupFamilyDagFit } from './familyView';
import { motionEnabled } from './motion';

let themeDark = false;

export function setAnimationTheme(dark: boolean): void {
  themeDark = dark;
}

export function runPostRenderAnimations(view: string, site: SiteData, state: Record<string, unknown>): void {
  if (!motionEnabled()) return;
  if (view === 'dashboard' || view === 'games') animateDashboard();
  if (view === 'pipeline') animateKanbanFlip();
  if (view === 'timeline') observeTimelineGroups();
  if (view === 'families') {
    animateFamilyPaths();
    setupFamilyDagFit();
  }
  if (view === 'people') setupPeopleFlips();
  if (view === 'meetings') setupMeetingReplay(site, state);
  animateDrawerSpring();
}

function animateDashboard(): void {
  document.querySelectorAll<HTMLElement>('.stat-n[data-count]').forEach((el, i) => {
    const target = Number(el.dataset.count || 0);
    el.textContent = '0';
    const start = performance.now();
    const delay = i * 80;
    const step = (t: number) => {
      const p = Math.min(1, (t - start - delay) / 700);
      if (p <= 0) {
        requestAnimationFrame(step);
        return;
      }
      const eased = 1 - Math.pow(1 - p, 3);
      el.textContent = String(Math.round(target * eased));
      if (p < 1) requestAnimationFrame(step);
    };
    requestAnimationFrame(step);
  });
  document.querySelectorAll<HTMLElement>('.chip, .game-card').forEach((el, i) => {
    el.animate(
      [
        { opacity: 0, transform: 'translateY(8px) scale(0.98)' },
        { opacity: 1, transform: 'translateY(0) scale(1)' },
      ],
      { duration: 350, delay: i * 25, fill: 'forwards', easing: 'cubic-bezier(0.2,0.8,0.2,1)' },
    );
  });
}

export function maybeConfettiGreenLit(status: string | undefined): void {
  if (!motionEnabled() || status !== 'Green Lit') return;
  confetti({
    particleCount: 55,
    spread: 62,
    origin: { y: 0.72 },
    colors: [statusColor('Green Lit', themeDark), '#facc15', '#fff'],
  });
}

const kanbanPositions = new Map<string, DOMRect>();

export function snapshotKanbanPositions(): void {
  kanbanPositions.clear();
  document.querySelectorAll<HTMLElement>('.kanban-card').forEach((el) => {
    kanbanPositions.set(el.dataset.game || el.dataset.kanbanId || '', el.getBoundingClientRect());
  });
}

function animateKanbanFlip(): void {
  document.querySelectorAll<HTMLElement>('.kanban-card').forEach((el) => {
    const key = el.dataset.game || '';
    const prev = kanbanPositions.get(key);
    const next = el.getBoundingClientRect();
    if (prev) {
      const dx = prev.left - next.left;
      const dy = prev.top - next.top;
      if (dx || dy) {
        el.animate(
          [{ transform: `translate(${dx}px, ${dy}px)` }, { transform: 'translate(0,0)' }],
          { duration: 380, easing: 'cubic-bezier(0.2,0.8,0.2,1)' },
        );
      }
    }
  });
  snapshotKanbanPositions();
}

function observeTimelineGroups(): void {
  const obs = new IntersectionObserver(
    (entries) => {
      entries.forEach((e) => {
        if (e.isIntersecting) {
          (e.target as HTMLElement).classList.add('timeline-visible');
          obs.unobserve(e.target);
        }
      });
    },
    { threshold: 0.12 },
  );
  document.querySelectorAll('.day-group').forEach((g) => obs.observe(g));
  const jump = document.getElementById('tl-date') as HTMLInputElement | null;
  jump?.addEventListener('change', () => {
    const v = jump.value;
    if (!v) return;
    const group = [...document.querySelectorAll<HTMLElement>('.day-group')].find((g) =>
      g.querySelector(`time`)?.textContent?.startsWith(v),
    );
    group?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    group?.classList.add('day-pulse');
    setTimeout(() => group?.classList.remove('day-pulse'), 1200);
  });
}

function animateFamilyPaths(): void {
  document.querySelectorAll<SVGElement>('.family-tree path.draw, .family-dag path.draw').forEach((path) => {
    const len = (path as SVGPathElement).getTotalLength();
    path.style.strokeDasharray = String(len);
    path.style.strokeDashoffset = String(len);
    path.animate([{ strokeDashoffset: len }, { strokeDashoffset: 0 }], {
      duration: 900,
      easing: 'ease-out',
      fill: 'forwards',
    });
  });
}

function setupPeopleFlips(): void {
  document.querySelectorAll<HTMLElement>('.person-flip').forEach((card) => {
    const ring = card.querySelector<SVGCircleElement>('.hit-ring');
    const rate = Number(card.dataset.hitRate || 0);
    if (ring && rate > 0) {
      const c = 2 * Math.PI * 42;
      ring.style.strokeDasharray = String(c);
      ring.animate([{ strokeDashoffset: c }, { strokeDashoffset: c * (1 - rate / 100) }], {
        duration: 800,
        fill: 'forwards',
        easing: 'ease-out',
      });
    }
    card.addEventListener('click', () => card.classList.toggle('flipped'));
  });
}

function setupMeetingReplay(site: SiteData, state: Record<string, unknown>): void {
  const idx = Number(state.meetingReplay ?? 0);
  const meeting = site.meetings[idx];
  if (!meeting) return;
  const step = Number(state.replayStep ?? 0);
  const dec = meeting.decisions[step];
  const chip = document.querySelector<HTMLElement>('.replay-chip');
  if (chip && dec) {
    chip.dataset.from = dec.oldStatus || '';
    chip.dataset.to = dec.newStatus || '';
    chip.classList.remove('flip');
    void chip.offsetWidth;
    chip.classList.add('flip');
  }
}

function animateDrawerSpring(): void {
  const inner = document.querySelector<HTMLElement>('.drawer-inner');
  if (!inner || !document.querySelector('.drawer.open')) return;
  inner.animate(
    [{ transform: 'translateX(100%)' }, { transform: 'translateX(0)' }],
    { duration: 320, easing: 'cubic-bezier(0.34,1.4,0.64,1)' },
  );
}
