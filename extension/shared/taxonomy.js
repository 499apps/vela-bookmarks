import {
  DEFAULT_TTL_DAYS,
  FOLDER_HINTS,
  GENERIC_TITLES,
  STARTER_RULES
} from './constants.js';
import { extractDomain } from './url-utils.js';

export function isCrypticTitle(title) {
  const trimmed = String(title || '').trim();
  if (!trimmed) return true;
  const lower = trimmed.toLowerCase();
  if (GENERIC_TITLES.has(lower)) return true;
  const alnum = trimmed.replace(/[^a-z0-9]/gi, '');
  if (alnum.length <= 3) return true;
  return false;
}

function uniqueStrings(list) {
  const seen = new Set();
  const out = [];
  for (const item of list || []) {
    const val = String(item || '').trim();
    if (!val) continue;
    const key = val.toLowerCase();
    if (!seen.has(key)) {
      seen.add(key);
      out.push(val);
    }
  }
  return out;
}

export function extractTopics({ title = '', url = '', folderPath = '', tags = [] } = {}) {
  const hay = `${title} ${url} ${folderPath} ${(tags || []).join(' ')}`.toLowerCase();
  const topics = [];

  if (/\b(aws|bedrock|ec2|s3|lambda|azure|gcp|cloud|kubernetes|k8s|docker)\b/.test(hay)) {
    topics.push('AWS & Cloud');
  }
  if (/\b(datadog|grafana|prometheus|alert|monitor|observability|otel|telemetry|trace|log)\b/.test(hay)) {
    topics.push('Observability');
  }
  if (/\b(backlog|pbi|jira|linear|ticket|defect|bug|sprint|p1|p2|incident|devops)\b/.test(hay)) {
    topics.push('Agile & Tickets');
  }
  if (/\b(github|gitlab|code|api|docs|mdn|sdk|npm|python|javascript|typescript|tech|repo|dev)\b/.test(hay)) {
    topics.push('Developer & Code');
  }
  if (/\b(cricut|craft|vinyl|diy|svg|cut|design)\b/.test(hay)) {
    topics.push('Crafts & DIY');
  }
  if (/\b(kids|family|child|parent|school|toy)\b/.test(hay)) {
    topics.push('Family & Kids');
  }
  if (/\b(education|learn|course|tutorial|study|wiki|book)\b/.test(hay)) {
    topics.push('Education & Learning');
  }
  if (/\b(youtube|reddit|x\.com|twitter|news|blog|video|social|podcast)\b/.test(hay)) {
    topics.push('Social & Media');
  }
  if (/\b(plan|plans|roadmap|schedule|calendar|day-in-year|budget|note)\b/.test(hay)) {
    topics.push('Planning & Docs');
  }

  if (topics.length === 0) {
    topics.push('General');
  }
  return uniqueStrings(topics);
}

function ruleMatches(rule, { domain, urlLower, titleLower, folderLower }) {
  const pat = String(rule.pattern || '').trim().toLowerCase();
  if (!pat) return false;
  switch (rule.matchType) {
    case 'host':
      return domain === pat || domain.endsWith(`.${pat}`) || domain.includes(pat);
    case 'url':
      return urlLower.includes(pat);
    case 'title':
      return titleLower.includes(pat);
    case 'folder':
      return folderLower.includes(pat);
    default:
      return domain.includes(pat) || titleLower.includes(pat);
  }
}

export function classifyBookmark({ title = '', url = '', folderPath = '' } = {}, customRules = []) {
  const domain = extractDomain(url);
  const urlLower = String(url || '').toLowerCase();
  const titleLower = String(title || '').toLowerCase();
  const folderLower = String(folderPath || '').toLowerCase();
  const crypticTitle = isCrypticTitle(title);

  const allRules = [...(customRules || []), ...STARTER_RULES];
  let matchedRule = null;
  for (const rule of allRules) {
    if (ruleMatches(rule, { domain, urlLower, titleLower, folderLower })) {
      matchedRule = rule;
      break;
    }
  }

  let space = 'inbox';
  let kind = 'unclassified';
  const tags = [];
  const seedTopics = [];
  let ttlDays = null;

  if (matchedRule) {
    space = matchedRule.space || 'inbox';
    kind = matchedRule.kind || 'reference';
    seedTopics.push(...(matchedRule.topics || []));
    tags.push(...(matchedRule.tags || []));
    if (Object.prototype.hasOwnProperty.call(matchedRule, 'ttlDays')) {
      ttlDays = matchedRule.ttlDays;
    } else {
      ttlDays = DEFAULT_TTL_DAYS[kind] ?? null;
    }
  } else {
    // Check title-based KM signals before folder hints
    if (/\b(product backlog item|backlog item|bug|issue|ticket|pull request|pr #|defect)\b/.test(titleLower)) {
      space = 'work';
      kind = /\bdashboard\b/.test(titleLower) ? 'dashboard' : 'ticket';
      tags.push(kind === 'dashboard' ? 'defects' : 'ticket');
    } else if (/\b(dashboard|overview|metrics|alerts?)\b/.test(titleLower) && /\b(p1|p2|prod|ops|defect|sla|error)\b/.test(titleLower)) {
      space = 'work';
      kind = 'dashboard';
      tags.push('dashboard');
    } else if (/\b(runbook|playbook|sop|incident)\b/.test(titleLower)) {
      space = 'work';
      kind = 'runbook';
      tags.push('runbook');
    }

    // Apply folder-name hints when still unclassified
    for (const hint of FOLDER_HINTS) {
      if (folderLower.includes(hint.pattern)) {
        if (space === 'inbox') space = hint.space;
        if (kind === 'unclassified') kind = hint.kind;
        seedTopics.push(...(hint.topics || []));
        tags.push(...(hint.tags || []));
        break;
      }
    }

    ttlDays = DEFAULT_TTL_DAYS[kind] ?? null;
  }

  // Upgrade title signals even after host match (e.g. "P1 P2 - 2026 Defects dashboard" on Azure DevOps)
  if (kind === 'ticket' && /\bdashboard\b/.test(titleLower)) {
    kind = 'dashboard';
    ttlDays = DEFAULT_TTL_DAYS.dashboard;
  }

  const extracted = extractTopics({ title, url, folderPath, tags });
  const topics = uniqueStrings([...seedTopics, ...extracted.filter((t) => t !== 'General' || seedTopics.length === 0)]);

  const status = (space === 'inbox' || kind === 'unclassified' || crypticTitle) ? 'inbox' : 'active';

  return {
    space,
    kind,
    topics,
    tags: uniqueStrings(tags),
    ttlDays,
    status,
    crypticTitle,
    matchedRule: matchedRule ? matchedRule.id : null
  };
}
