export interface SiteConfig {
  readApiUrl: string;
  adminPanelUrl: string;
}

const EMPTY: SiteConfig = { readApiUrl: '', adminPanelUrl: '' };

export async function loadConfig(base: string): Promise<SiteConfig> {
  try {
    const res = await fetch(`${base}config.json`, { cache: 'no-cache' });
    if (!res.ok) return EMPTY;
    const raw = (await res.json()) as Partial<SiteConfig>;
    return {
      readApiUrl: (raw.readApiUrl ?? '').trim(),
      adminPanelUrl: (raw.adminPanelUrl ?? '').trim(),
    };
  } catch {
    return EMPTY;
  }
}