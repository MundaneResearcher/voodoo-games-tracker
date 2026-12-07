/** Client-side mirror of build-time privacy scrub + safe linkification. */

const EMAIL_RE = /[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}/g;
const MAILTO_RE = /mailto:[^\s)\]"']+/gi;
const MEET_RE = /https?:\/\/(meet\.google\.com|calendar\.google\.com)[^\s)\]"']*/gi;
const SCRIBBL_RE = /https?:\/\/[^\s)\]"']*scribbl[^\s)\]"']*/gi;
const PAYMENT_RE =
  /\$[\d,]+(?:\.\d{2})?|\b(?:fee|bonus|payment|contract|co-signature|signed contract)\b/gi;
const URL_RE = /https?:\/\/[^\s<>"')\]]+/gi;

export function stripPrivateText(text: string | null | undefined): string {
  if (text === null || text === undefined) return '';
  let s = String(text);
  s = s.replace(MAILTO_RE, '[redacted]');
  s = s.replace(EMAIL_RE, '[redacted]');
  s = s.replace(MEET_RE, '[redacted]');
  s = s.replace(SCRIBBL_RE, '[redacted]');
  s = s.replace(PAYMENT_RE, (m) => (m.startsWith('$') ? '[amount redacted]' : '[redacted]'));
  return s.trim();
}

export function isPublicHttpUrl(url: string): boolean {
  const u = url.trim();
  if (!/^https?:\/\//i.test(u)) return false;
  if (/\[redacted\]/i.test(u)) return false;
  if (/meet\.google\.com|calendar\.google\.com/i.test(u)) return false;
  if (/scribbl/i.test(u)) return false;
  if (/^mailto:/i.test(u)) return false;
  return true;
}

function escAttr(s: string): string {
  return s.replace(/&/g, '&amp;').replace(/"/g, '&quot;');
}

function escHtml(s: string): string {
  return s
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

/** Plain text → HTML with multiple safe external links. */
export function linkifyPrivateText(text: string | null | undefined): string {
  const cleaned = stripPrivateText(text);
  if (!cleaned) return '';
  const parts: string[] = [];
  let last = 0;
  const re = new RegExp(URL_RE.source, 'gi');
  let m: RegExpExecArray | null;
  while ((m = re.exec(cleaned)) !== null) {
    const raw = m[0].replace(/[.,;:!?)]+$/, '');
    const trail = m[0].slice(raw.length);
    if (m.index > last) parts.push(escHtml(cleaned.slice(last, m.index)));
    if (isPublicHttpUrl(raw)) {
      parts.push(
        `<a href="${escAttr(raw)}" target="_blank" rel="noopener noreferrer">${escHtml(raw)}</a>`,
      );
    } else {
      parts.push(escHtml(raw));
    }
    if (trail) parts.push(escHtml(trail));
    last = m.index + m[0].length;
  }
  if (last < cleaned.length) parts.push(escHtml(cleaned.slice(last)));
  return parts.join('').replace(/\n/g, '<br>');
}

/** itch.io slugs in developer field (semicolon-separated). */
export function itchProfileLinks(accountField: string | null | undefined): string {
  const cleaned = stripPrivateText(accountField);
  if (!cleaned) return '';
  return cleaned
    .split(/[;,]+/)
    .map((s) => s.trim())
    .filter((s) => s && !s.includes('@') && !/\[redacted\]/i.test(s))
    .map((slug) => {
      const href = `https://${slug}.itch.io`;
      return `<a href="${escAttr(href)}" target="_blank" rel="noopener noreferrer">${escHtml(slug)}</a>`;
    })
    .join(', ');
}