/** Original friendly blob mascot (not based on any brand art). */
export function mascotSvg(className = 'mascot'): string {
  return `<svg class="${className}" viewBox="0 0 120 120" width="120" height="120" aria-hidden="true" role="img">
  <ellipse cx="60" cy="70" rx="42" ry="36" fill="var(--accent-soft)" stroke="var(--accent)" stroke-width="2"/>
  <circle cx="44" cy="58" r="6" fill="var(--text)"/>
  <circle cx="76" cy="58" r="6" fill="var(--text)"/>
  <path d="M48 78 Q60 88 72 78" fill="none" stroke="var(--accent)" stroke-width="3" stroke-linecap="round"/>
  <ellipse cx="60" cy="32" rx="18" ry="10" fill="var(--accent)" opacity="0.35"/>
  <rect x="52" y="18" width="16" height="8" rx="4" fill="var(--accent)"/>
</svg>`;
}