import { visualSimilarity } from './visual-search.js';

export function parseSearchQuery(rawQuery) {
  const tokens = {
    textTerms: [],
    domains: [],
    topics: [],
    spaces: [],
    kinds: [],
    tags: [],
    aliases: [],
    statuses: [],
    colors: [],
    hubs: [],
    has: [],
    is: []
  };

  const input = String(rawQuery || '').trim();
  if (!input) return tokens;

  const parts = input.match(/"[^"]+"|\S+/g) || [];
  for (const rawPart of parts) {
    const part = rawPart.replace(/^"|"$/g, '');
    if (part.startsWith('#') && part.length > 1) {
      tokens.tags.push(part.slice(1).toLowerCase());
      continue;
    }

    const colonIdx = part.indexOf(':');
    if (colonIdx > 0 && colonIdx < part.length - 1) {
      const op = part.slice(0, colonIdx).toLowerCase();
      const val = part.slice(colonIdx + 1).toLowerCase().replace(/^"|"$/g, '');
      if (op === 'domain' || op === 'site') tokens.domains.push(val);
      else if (op === 'topic' || op === 't') tokens.topics.push(val);
      else if (op === 'space' || op === 's') tokens.spaces.push(val);
      else if (op === 'kind' || op === 'k') tokens.kinds.push(val);
      else if (op === 'tag') tokens.tags.push(val);
      else if (op === 'alias' || op === 'bm') tokens.aliases.push(val);
      else if (op === 'status') tokens.statuses.push(val);
      else if (op === 'color') tokens.colors.push(val);
      else if (op === 'hub') tokens.hubs.push(val);
      else if (op === 'has') tokens.has.push(val);
      else if (op === 'is') tokens.is.push(val);
      else tokens.textTerms.push(part.toLowerCase());
    } else {
      tokens.textTerms.push(part.toLowerCase());
    }
  }

  return tokens;
}

export function computeFrecency(record, nowMs = Date.now()) {
  const lastMs = Math.max(
    Number(record.lastVisitedAt || 0),
    Number(record.dateLastUsed || 0),
    Number(record.dateAdded || 0)
  );
  const ageDays = Math.max(0, (nowMs - lastMs) / 86400000);
  const recencyBoost = lastMs > 0 ? Math.exp(-ageDays / 45) * 40 : 0;
  const freqBoost = Math.log2(1 + Number(record.visitCount || 0)) * 15;
  return recencyBoost + freqBoost;
}

export function fuzzySubsequenceScore(needle, haystack) {
  if (!needle || !haystack) return 0;
  const n = needle.toLowerCase();
  const h = haystack.toLowerCase();
  if (h.includes(n)) return 10;

  let ni = 0;
  let streak = 0;
  let score = 0;
  for (let hi = 0; hi < h.length && ni < n.length; hi += 1) {
    if (h[hi] === n[ni]) {
      streak += 1;
      score += 1 + Math.min(streak, 3) * 0.5;
      ni += 1;
    } else {
      streak = 0;
    }
  }
  return ni === n.length ? score / n.length : 0;
}

function getBestVisualFingerprint(item) {
  return item.visualFingerprint || item.faviconFingerprint || null;
}

function getItemColors(item) {
  const colors = new Set();
  if (item.visualFingerprint?.colors) {
    for (const c of item.visualFingerprint.colors) colors.add(c.toLowerCase());
  }
  if (item.faviconFingerprint?.colors) {
    for (const c of item.faviconFingerprint.colors) colors.add(c.toLowerCase());
  }
  return colors;
}

function increment(map, key) {
  if (!key) return;
  map.set(key, (map.get(key) || 0) + 1);
}

export function searchBookmarks(items, options = {}) {
  const {
    query = '',
    filters = {},
    visualQueryFp = null,
    visualThreshold = 25,
    nowMs = Date.now(),
    includeArchived = false
  } = options;

  const parsed = parseSearchQuery(query);
  const facetCounts = {
    spaces: new Map(),
    topics: new Map(),
    domains: new Map(),
    kinds: new Map(),
    colors: new Map(),
    statuses: new Map(),
    duplicatesCount: 0,
    crypticCount: 0,
    withImageCount: 0
  };

  for (const item of items) {
    increment(facetCounts.spaces, item.space || 'inbox');
    increment(facetCounts.kinds, item.kind || 'unclassified');
    increment(facetCounts.statuses, item.status || 'inbox');
    if (item.domain) increment(facetCounts.domains, item.domain);
    for (const topic of item.topics || []) increment(facetCounts.topics, topic);
    for (const color of getItemColors(item)) increment(facetCounts.colors, color);
    if (item.isDuplicate) facetCounts.duplicatesCount += 1;
    if (item.crypticTitle) facetCounts.crypticCount += 1;
    if (item.hasThumbnail || item.visualFingerprint) facetCounts.withImageCount += 1;
  }

  const results = [];
  const wantsArchived = filters.status === 'archived' || parsed.statuses.includes('archived') || includeArchived;

  for (const item of items) {
    const status = item.status || 'inbox';
    if (!wantsArchived && status === 'archived' && !visualQueryFp) {
      continue;
    }

    const domainLower = String(item.domain || '').toLowerCase();
    const spaceLower = String(item.space || 'inbox').toLowerCase();
    const kindLower = String(item.kind || 'unclassified').toLowerCase();
    const aliasLower = String(item.alias || '').toLowerCase();
    const titleLower = String(item.title || '').toLowerCase();
    const noteLower = String(item.note || '').toLowerCase();
    const urlLower = String(item.url || '').toLowerCase();
    const topicsLower = (item.topics || []).map((t) => String(t).toLowerCase());
    const tagsLower = (item.tags || []).map((t) => String(t).toLowerCase());
    const hubIds = item.hubIds || [];
    const itemColors = getItemColors(item);

    // UI facet filters
    if (filters.space && filters.space !== 'all' && spaceLower !== filters.space.toLowerCase()) continue;
    if (filters.kind && filters.kind !== 'all' && kindLower !== filters.kind.toLowerCase()) continue;
    if (filters.status && filters.status !== 'all' && status !== filters.status.toLowerCase()) continue;
    if (filters.domain && domainLower !== filters.domain.toLowerCase()) continue;
    if (filters.topic && !topicsLower.includes(filters.topic.toLowerCase())) continue;
    if (filters.color && !itemColors.has(filters.color.toLowerCase())) continue;
    if (filters.hubId && !hubIds.includes(filters.hubId)) continue;
    if (filters.onlyDuplicates && !item.isDuplicate) continue;
    if (filters.onlyCryptic && !item.crypticTitle) continue;
    if (filters.onlyWithImage && !(item.hasThumbnail || item.visualFingerprint)) continue;

    // Parsed query operator filters
    if (parsed.domains.some((d) => !domainLower.includes(d))) continue;
    if (parsed.spaces.some((s) => spaceLower !== s)) continue;
    if (parsed.kinds.some((k) => kindLower !== k)) continue;
    if (parsed.statuses.some((st) => status !== st)) continue;
    if (parsed.topics.some((t) => !topicsLower.some((it) => it.includes(t)))) continue;
    if (parsed.tags.some((t) => !tagsLower.some((it) => it.includes(t)))) continue;
    if (parsed.aliases.some((a) => !aliasLower.includes(a))) continue;
    if (parsed.colors.some((c) => !itemColors.has(c))) continue;
    if (parsed.hubs.some((h) => !hubIds.some((id) => id.toLowerCase().includes(h)))) continue;

    let failedHas = false;
    for (const h of parsed.has) {
      if (h === 'image' && !(item.hasThumbnail || item.visualFingerprint)) failedHas = true;
      if (h === 'note' && !noteLower) failedHas = true;
      if (h === 'alias' && !aliasLower) failedHas = true;
    }
    if (failedHas) continue;

    let failedIs = false;
    for (const flag of parsed.is) {
      if ((flag === 'dup' || flag === 'duplicate') && !item.isDuplicate) failedIs = true;
      if (flag === 'cryptic' && !item.crypticTitle) failedIs = true;
      if (flag === 'stale' && status !== 'review_due') failedIs = true;
    }
    if (failedIs) continue;

    // Free-text relevance scoring
    let textScore = 0;
    let textMatched = true;
    for (const term of parsed.textTerms) {
      let termScore = 0;
      if (aliasLower && aliasLower === term) termScore += 140;
      else if (aliasLower && aliasLower.startsWith(term)) termScore += 95;
      else if (aliasLower && aliasLower.includes(term)) termScore += 55;

      if (titleLower.includes(term)) termScore += 60;
      if (topicsLower.some((t) => t.includes(term))) termScore += 45;
      if (tagsLower.some((t) => t.includes(term))) termScore += 45;
      if (domainLower.includes(term)) termScore += 35;
      if (noteLower.includes(term)) termScore += 25;
      if (urlLower.includes(term)) termScore += 15;

      if (termScore === 0) {
        const fuzzy = fuzzySubsequenceScore(term, `${aliasLower} ${titleLower} ${domainLower}`);
        if (fuzzy >= 2.2) {
          termScore += fuzzy * 2;
        }
      }

      if (termScore === 0) {
        textMatched = false;
        break;
      }
      textScore += termScore;
    }
    if (!textMatched) continue;

    // Visual similarity scoring
    let visualScore = null;
    if (visualQueryFp) {
      const thumbSim = item.visualFingerprint ? visualSimilarity(visualQueryFp, item.visualFingerprint) : 0;
      const favSim = item.faviconFingerprint ? visualSimilarity(visualQueryFp, item.faviconFingerprint) : 0;
      const bestFp = getBestVisualFingerprint(item);
      if (!bestFp) continue;
      visualScore = Math.max(thumbSim, favSim);
      if (visualScore < visualThreshold) continue;
    }

    const frecency = computeFrecency(item, nowMs);
    const totalScore = visualQueryFp
      ? visualScore * 10 + textScore * 0.5 + frecency * 0.1
      : textScore * 2 + frecency;

    results.push({
      ...item,
      score: Math.round(totalScore * 10) / 10,
      visualScore
    });
  }

  results.sort((a, b) => {
    if (b.score !== a.score) return b.score - a.score;
    return String(a.title || '').localeCompare(String(b.title || ''));
  });

  const sortMap = (m) => [...m.entries()]
    .map(([value, count]) => ({ value, count }))
    .sort((a, b) => b.count - a.count || a.value.localeCompare(b.value));

  return {
    results,
    facets: {
      spaces: sortMap(facetCounts.spaces),
      topics: sortMap(facetCounts.topics),
      domains: sortMap(facetCounts.domains).slice(0, 25),
      kinds: sortMap(facetCounts.kinds),
      colors: sortMap(facetCounts.colors),
      statuses: sortMap(facetCounts.statuses),
      duplicatesCount: facetCounts.duplicatesCount,
      crypticCount: facetCounts.crypticCount,
      withImageCount: facetCounts.withImageCount
    }
  };
}

function getUpdatedTimestamp(item) {
  return Math.max(
    Number(item.lastVisitedAt || 0),
    Number(item.dateLastUsed || 0),
    Number(item.dateAdded || 0)
  );
}

export function applyTableFilterAndSort(items, options = {}) {
  const { columnFilters = {}, sortKey = '', sortDir = 'asc' } = options;

  const titleQ = String(columnFilters.title || '').trim().toLowerCase();
  const domainQ = String(columnFilters.domain || '').trim().toLowerCase();
  const aliasQ = String(columnFilters.alias || '').trim().toLowerCase();
  const spaceQ = String(columnFilters.space || 'all').trim().toLowerCase();
  const kindQ = String(columnFilters.kind || 'all').trim().toLowerCase();
  const topicsQ = String(columnFilters.topics || '').trim().toLowerCase();
  const statusQ = String(columnFilters.status || 'all').trim().toLowerCase();

  const filtered = (items || []).filter((item) => {
    if (titleQ) {
      const hay = `${item.title || ''} ${item.url || ''}`.toLowerCase();
      if (!hay.includes(titleQ)) return false;
    }
    if (domainQ && !String(item.domain || '').toLowerCase().includes(domainQ)) return false;
    if (aliasQ && !String(item.alias || '').toLowerCase().includes(aliasQ)) return false;
    if (spaceQ && spaceQ !== 'all' && String(item.space || 'inbox').toLowerCase() !== spaceQ) return false;
    if (kindQ && kindQ !== 'all' && String(item.kind || 'unclassified').toLowerCase() !== kindQ) return false;
    if (topicsQ) {
      const hay = `${(item.topics || []).join(' ')} ${(item.tags || []).join(' ')}`.toLowerCase();
      if (!hay.includes(topicsQ)) return false;
    }
    if (statusQ && statusQ !== 'all' && String(item.status || 'inbox').toLowerCase() !== statusQ) return false;
    return true;
  });

  if (!sortKey) return filtered;

  const factor = sortDir === 'desc' ? -1 : 1;
  const collator = new Intl.Collator(undefined, { numeric: true, sensitivity: 'base' });

  const sorted = [...filtered];
  sorted.sort((a, b) => {
    if (sortKey === 'updated') {
      const av = getUpdatedTimestamp(a);
      const bv = getUpdatedTimestamp(b);
      if (av !== bv) return (av - bv) * factor;
      return collator.compare(String(a.title || ''), String(b.title || ''));
    }

    let av = '';
    let bv = '';
    if (sortKey === 'topics') {
      av = [...(a.topics || [])].sort().join(', ');
      bv = [...(b.topics || [])].sort().join(', ');
    } else if (sortKey === 'title') {
      av = String(a.title || a.domain || '');
      bv = String(b.title || b.domain || '');
    } else {
      av = String(a[sortKey] || '');
      bv = String(b[sortKey] || '');
    }

    // Keep empty values at the bottom regardless of ascending/descending order.
    if (!av && bv) return 1;
    if (av && !bv) return -1;

    const cmp = collator.compare(av, bv);
    if (cmp !== 0) return cmp * factor;
    return collator.compare(String(a.title || ''), String(b.title || ''));
  });

  return sorted;
}
