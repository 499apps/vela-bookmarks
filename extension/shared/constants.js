export const SPACES = [
  { id: 'work', label: 'Work' },
  { id: 'personal', label: 'Personal' },
  { id: 'family', label: 'Family' },
  { id: 'projects', label: 'Projects' },
  { id: 'inbox', label: 'Inbox' }
];

export const KINDS = [
  { id: 'app', label: 'App' },
  { id: 'dashboard', label: 'Dashboard' },
  { id: 'runbook', label: 'Runbook' },
  { id: 'ticket', label: 'Ticket' },
  { id: 'reference', label: 'Reference' },
  { id: 'reading', label: 'Reading' },
  { id: 'unclassified', label: 'Unclassified' }
];

export const STATUSES = [
  { id: 'inbox', label: 'Inbox' },
  { id: 'active', label: 'Active' },
  { id: 'review_due', label: 'Review Due' },
  { id: 'archived', label: 'Archived' }
];

export const DEFAULT_TTL_DAYS = {
  ticket: 14,
  dashboard: 90,
  runbook: 180,
  reference: 365,
  reading: 180,
  app: null,
  unclassified: 7
};

export const COLOR_NAMES = [
  'red',
  'orange',
  'yellow',
  'green',
  'teal',
  'blue',
  'purple',
  'pink',
  'dark',
  'light',
  'neutral'
];

export const COLOR_SWATCH_HEX = {
  red: '#dc2626',
  orange: '#ea580c',
  yellow: '#ca8a04',
  green: '#16a34a',
  teal: '#0d9488',
  blue: '#2563eb',
  purple: '#7c3aed',
  pink: '#db2777',
  dark: '#1f2937',
  light: '#e5e7eb',
  neutral: '#6b7280'
};

export const STARTER_RULES = [
  {
    id: 'rule-ado',
    matchType: 'host',
    pattern: 'dev.azure.com',
    space: 'work',
    kind: 'ticket',
    topics: ['Agile & Tickets'],
    tags: ['azure-devops'],
    ttlDays: 14
  },
  {
    id: 'rule-vsts',
    matchType: 'host',
    pattern: 'visualstudio.com',
    space: 'work',
    kind: 'ticket',
    topics: ['Agile & Tickets'],
    tags: ['azure-devops'],
    ttlDays: 14
  },
  {
    id: 'rule-jira',
    matchType: 'host',
    pattern: 'atlassian.net',
    space: 'work',
    kind: 'ticket',
    topics: ['Agile & Tickets'],
    tags: ['jira'],
    ttlDays: 14
  },
  {
    id: 'rule-linear',
    matchType: 'host',
    pattern: 'linear.app',
    space: 'work',
    kind: 'ticket',
    topics: ['Agile & Tickets'],
    tags: ['linear'],
    ttlDays: 14
  },
  {
    id: 'rule-datadog',
    matchType: 'host',
    pattern: 'datadoghq.com',
    space: 'work',
    kind: 'dashboard',
    topics: ['Observability'],
    tags: ['datadog'],
    ttlDays: 90
  },
  {
    id: 'rule-grafana',
    matchType: 'host',
    pattern: 'grafana',
    space: 'work',
    kind: 'dashboard',
    topics: ['Observability'],
    tags: ['grafana'],
    ttlDays: 90
  },
  {
    id: 'rule-aws',
    matchType: 'host',
    pattern: 'aws.amazon.com',
    space: 'work',
    kind: 'app',
    topics: ['AWS & Cloud'],
    tags: ['aws'],
    ttlDays: 180
  },
  {
    id: 'rule-github',
    matchType: 'host',
    pattern: 'github.com',
    space: 'projects',
    kind: 'reference',
    topics: ['Developer & Code'],
    tags: ['github'],
    ttlDays: 180
  },
  {
    id: 'rule-gitlab',
    matchType: 'host',
    pattern: 'gitlab.com',
    space: 'work',
    kind: 'reference',
    topics: ['Developer & Code'],
    tags: ['gitlab'],
    ttlDays: 180
  },
  {
    id: 'rule-mdn',
    matchType: 'host',
    pattern: 'developer.mozilla.org',
    space: 'projects',
    kind: 'reference',
    topics: ['Developer & Code'],
    tags: ['mdn', 'web'],
    ttlDays: 365
  },
  {
    id: 'rule-cricut',
    matchType: 'host',
    pattern: 'cricut.com',
    space: 'family',
    kind: 'reference',
    topics: ['Crafts & DIY'],
    tags: ['cricut'],
    ttlDays: 365
  },
  {
    id: 'rule-youtube',
    matchType: 'host',
    pattern: 'youtube.com',
    space: 'personal',
    kind: 'reading',
    topics: ['Social & Media'],
    tags: ['video'],
    ttlDays: 180
  },
  {
    id: 'rule-x',
    matchType: 'host',
    pattern: 'x.com',
    space: 'personal',
    kind: 'app',
    topics: ['Social & Media'],
    tags: ['social'],
    ttlDays: null
  },
  {
    id: 'rule-reddit',
    matchType: 'host',
    pattern: 'reddit.com',
    space: 'personal',
    kind: 'reading',
    topics: ['Social & Media'],
    tags: ['community'],
    ttlDays: 180
  }
];

export const FOLDER_HINTS = [
  { pattern: 'datadog', space: 'work', kind: 'dashboard', topics: ['Observability'], tags: ['datadog'] },
  { pattern: 'cricut', space: 'family', kind: 'reference', topics: ['Crafts & DIY'], tags: ['cricut'] },
  { pattern: 'kids', space: 'family', kind: 'reference', topics: ['Family & Kids'], tags: ['kids'] },
  { pattern: 'education', space: 'family', kind: 'reference', topics: ['Education & Learning'], tags: ['education'] },
  { pattern: 'tech', space: 'projects', kind: 'reference', topics: ['Developer & Code'], tags: ['tech'] },
  { pattern: 'plans', space: 'personal', kind: 'reference', topics: ['Planning & Docs'], tags: ['plans'] },
  { pattern: 'day-in-year', space: 'personal', kind: 'reference', topics: ['Planning & Docs'], tags: ['calendar'] },
  { pattern: 'default', space: 'inbox', kind: 'unclassified', topics: ['General'], tags: ['needs-triage'] }
];

export const GENERIC_TITLES = new Set([
  'home',
  'overview',
  'dashboard',
  'untitled',
  'new tab',
  'index',
  'login',
  'sign in',
  'welcome',
  'page',
  'bookmark'
]);

export const TRACKING_PARAMS = new Set([
  'fbclid',
  'gclid',
  'dclid',
  'msclkid',
  'mc_cid',
  'mc_eid',
  'ref',
  'ref_src',
  'ref_url',
  'igshid',
  'si',
  'spm',
  '_hsenc',
  '_hsmi'
]);

export const SCHEMA_VERSION = 'km-bookmarks/v1';
export const STORAGE_KEYS = {
  RECORDS: 'km_records',
  HUBS: 'km_hubs',
  RULES: 'km_rules',
  SETTINGS: 'km_settings',
  LAST_SWEEP: 'km_last_sweep'
};

export const DEFAULT_SETTINGS = {
  theme: 'auto',
  captureScreenshot: true,
  defaultView: 'gallery',
  visualThreshold: 25
};
