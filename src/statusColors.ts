/** Canonical status order and colors (light/dark). */
export const STATUS_COLORS: Record<string, { light: string; dark: string }> = {
  'New Proposal': { light: '#0ea5e9', dark: '#38bdf8' },
  'To Validate': { light: '#6366f1', dark: '#818cf8' },
  Submitted: { light: '#0891b2', dark: '#22d3ee' },
  'Green Lit': { light: '#16a34a', dark: '#4ade80' },
  Iterate: { light: '#ca8a04', dark: '#facc15' },
  Shelved: { light: '#64748b', dark: '#94a3b8' },
  Rejected: { light: '#dc2626', dark: '#f87171' },
  'Not Submitted': { light: '#78716c', dark: '#a8a29e' },
  'In development': { light: '#2563eb', dark: '#60a5fa' },
  'Prototype ready': { light: '#7c3aed', dark: '#a78bfa' },
  'In QA': { light: '#db2777', dark: '#f472b6' },
  'On hold': { light: '#b45309', dark: '#fb923c' },
};

export function statusColor(status: string, dark: boolean): string {
  const c = STATUS_COLORS[status];
  if (!c) return dark ? '#94a3b8' : '#64748b';
  return dark ? c.dark : c.light;
}