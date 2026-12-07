/** Version badge text from the sheet game name (not graph position). */
export function versionLabelFromGameName(name: string, familyKey: string): string | null {
  let rest = String(name || '').trim();
  const fam = String(familyKey || '').trim();
  if (fam && rest.toLowerCase().startsWith(fam.toLowerCase())) {
    rest = rest.slice(fam.length).trim();
  }
  if (!rest) return null;

  const paren = rest.match(/^\((.+)\)$/);
  if (paren) {
    const inner = paren[1].trim();
    return inner || null;
  }

  const apkV = rest.match(/^(APK)\s+[Vv](\d+(?:\.\d+)?)$/i);
  if (apkV) return `APK V${apkV[2]}`;

  const vOnly = rest.match(/^[Vv](\d+(?:\.\d+)?)$/);
  if (vOnly) return `V${vOnly[1]}`;

  const prefixedV = rest.match(/^(.+?)\s+[Vv](\d+(?:\.\d+)?)$/);
  if (prefixedV) {
    const prefix = prefixedV[1].trim();
    if (prefix.length <= 24) return `${prefix} V${prefixedV[2]}`;
  }

  if (rest.length > 0 && rest.length <= 36 && !/^\d+$/.test(rest)) {
    return rest;
  }
  return null;
}

export function displayVersionLabel(
  name: string,
  familyKey: string,
  storedLabel?: string | null,
  depthFallback?: number,
): string {
  const fromName = versionLabelFromGameName(name, familyKey);
  if (fromName) return fromName;
  if (storedLabel && String(storedLabel).trim()) return String(storedLabel).trim();
  if (depthFallback != null && depthFallback > 0) return `V${depthFallback}`;
  return '';
}