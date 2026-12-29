import { TRACKING_PARAMS } from './constants.js';

export function safeParseUrl(rawUrl) {
  if (!rawUrl || typeof rawUrl !== 'string') return null;
  try {
    return new URL(rawUrl.trim());
  } catch {
    return null;
  }
}

export function extractDomain(rawUrl) {
  const parsed = safeParseUrl(rawUrl);
  if (!parsed) return '';
  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    return parsed.protocol.replace(/:$/, '').toLowerCase();
  }
  return parsed.hostname.toLowerCase().replace(/^www\./, '');
}

export function extractSubdomainParts(rawUrl) {
  const domain = extractDomain(rawUrl);
  if (!domain) return [];
  return domain.split('.').filter(Boolean);
}

export function normalizeUrl(rawUrl) {
  const parsed = safeParseUrl(rawUrl);
  if (!parsed) return String(rawUrl || '').trim().toLowerCase();

  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    return parsed.toString().toLowerCase();
  }

  const protocol = parsed.protocol.toLowerCase();
  const hostname = parsed.hostname.toLowerCase().replace(/^www\./, '');
  let port = parsed.port;
  if ((protocol === 'http:' && port === '80') || (protocol === 'https:' && port === '443')) {
    port = '';
  }

  // Strip tracking query parameters and sort the rest deterministically.
  const kept = [];
  for (const [key, value] of parsed.searchParams.entries()) {
    const lowerKey = key.toLowerCase();
    if (lowerKey.startsWith('utm_') || TRACKING_PARAMS.has(lowerKey)) {
      continue;
    }
    kept.push([key, value]);
  }
  kept.sort((a, b) => {
    if (a[0] !== b[0]) return a[0].localeCompare(b[0]);
    return a[1].localeCompare(b[1]);
  });

  const query = kept.length > 0
    ? `?${kept.map(([k, v]) => `${encodeURIComponent(k)}=${encodeURIComponent(v)}`).join('&')}`
    : '';

  let pathname = parsed.pathname.replace(/\/{2,}/g, '/');
  if (pathname.length > 1 && pathname.endsWith('/')) {
    pathname = pathname.slice(0, -1);
  }

  const portPart = port ? `:${port}` : '';
  return `${protocol}//${hostname}${portPart}${pathname}${query}`;
}

// Deterministic 64-bit FNV-1a hash formatted as 16-char lowercase hex.
export function hashString(input) {
  const str = String(input ?? '');
  let hash = 0xcbf29ce484222325n;
  const prime = 0x100000001b3n;
  const mask = 0xffffffffffffffffn;
  for (let i = 0; i < str.length; i += 1) {
    hash ^= BigInt(str.charCodeAt(i));
    hash = (hash * prime) & mask;
  }
  return hash.toString(16).padStart(16, '0');
}

export function canonicalUrlHash(rawUrl) {
  return hashString(normalizeUrl(rawUrl));
}

const ALIAS_STOP_WORDS = new Set([
  'the', 'and', 'for', 'with', 'from', 'that', 'this', 'please',
  'overview', 'page', 'official', 'site', 'com', 'org', 'net', 'www'
]);

export function suggestAlias(title, rawUrl) {
  const cleanedTitle = String(title || '')
    .toLowerCase()
    .replace(/[^a-z0-9\s-]/g, ' ')
    .split(/\s+/)
    .filter((w) => w.length >= 2 && !ALIAS_STOP_WORDS.has(w));

  const domainParts = extractDomain(rawUrl)
    .split('.')
    .filter((p) => p.length >= 2 && !ALIAS_STOP_WORDS.has(p));

  const tokens = cleanedTitle.length > 0 ? cleanedTitle.slice(0, 3) : domainParts.slice(0, 2);
  let alias = tokens.join('-').replace(/-+/g, '-').replace(/^-|-$/g, '');
  if (alias.length > 24) {
    alias = alias.slice(0, 24).replace(/-+$/g, '');
  }
  return alias;
}

export function isHttpUrl(rawUrl) {
  const parsed = safeParseUrl(rawUrl);
  return Boolean(parsed && (parsed.protocol === 'http:' || parsed.protocol === 'https:'));
}
