import { SCHEMA_VERSION } from './constants.js';

function escapeHtml(value) {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

export function exportToJson({ records = {}, hubs = [], rules = [], settings = {} }) {
  return JSON.stringify({
    schema: SCHEMA_VERSION,
    exportedAt: new Date().toISOString(),
    records,
    hubs,
    rules,
    settings
  }, null, 2);
}

export function parseJsonImport(jsonText) {
  const parsed = JSON.parse(String(jsonText || '{}'));
  if (!parsed || typeof parsed !== 'object') {
    throw new Error('Import file is not a valid JSON object.');
  }
  if (parsed.schema && parsed.schema !== SCHEMA_VERSION) {
    throw new Error(`Unsupported backup schema: ${parsed.schema}`);
  }
  return {
    records: parsed.records && typeof parsed.records === 'object' ? parsed.records : {},
    hubs: Array.isArray(parsed.hubs) ? parsed.hubs : [],
    rules: Array.isArray(parsed.rules) ? parsed.rules : [],
    settings: parsed.settings && typeof parsed.settings === 'object' ? parsed.settings : {}
  };
}

export function exportToNetscapeHtml(items) {
  const bySpace = new Map();
  for (const item of items) {
    const space = item.space || 'inbox';
    if (!bySpace.has(space)) bySpace.set(space, []);
    bySpace.get(space).push(item);
  }

  const lines = [
    '<!DOCTYPE NETSCAPE-Bookmark-file-1>',
    '<!-- This is an automatically generated file. -->',
    '<META HTTP-EQUIV="Content-Type" CONTENT="text/html; charset=UTF-8">',
    '<TITLE>Vela Bookmarks Export</TITLE>',
    '<H1>Vela Bookmarks — Knowledge Hub</H1>',
    '<DL><p>'
  ];

  for (const [space, list] of bySpace.entries()) {
    lines.push(`  <DT><H3>${escapeHtml(space.toUpperCase())}</H3>`);
    lines.push('  <DL><p>');
    for (const item of list) {
      const addDate = item.dateAdded ? Math.floor(item.dateAdded / 1000) : Math.floor(Date.now() / 1000);
      const tags = (item.tags || []).join(',');
      lines.push(
        `    <DT><A HREF="${escapeHtml(item.url)}" ADD_DATE="${addDate}" TAGS="${escapeHtml(tags)}">${escapeHtml(item.title || item.url)}</A>`
      );
      if (item.note) {
        lines.push(`    <DD>${escapeHtml(item.note)}`);
      }
    }
    lines.push('  </DL><p>');
  }

  lines.push('</DL><p>');
  return lines.join('\n');
}

export function exportToMarkdown(items, hubs = []) {
  const lines = [
    '# Vela Bookmarks — Knowledge Index',
    '',
    `Exported: ${new Date().toISOString()}`,
    `Total bookmarks: ${items.length}`,
    ''
  ];

  if (hubs.length > 0) {
    const byId = new Map(items.map((it) => [it.id, it]));
    lines.push('## Hubs (Maps of Content)', '');
    for (const hub of hubs) {
      lines.push(`### ${hub.title}`);
      if (hub.description) lines.push(hub.description);
      for (const id of hub.memberIds || []) {
        const item = byId.get(id);
        if (!item) continue;
        const alias = item.alias ? ` (\`bm ${item.alias}\`)` : '';
        lines.push(`- [${item.title}](${item.url})${alias}`);
      }
      lines.push('');
    }
  }

  const bySpace = new Map();
  for (const item of items) {
    const space = item.space || 'inbox';
    if (!bySpace.has(space)) bySpace.set(space, []);
    bySpace.get(space).push(item);
  }

  lines.push('## Spaces', '');
  for (const [space, list] of bySpace.entries()) {
    lines.push(`### ${space.charAt(0).toUpperCase() + space.slice(1)} (${list.length})`, '');
    for (const item of list) {
      const alias = item.alias ? ` | \`bm ${item.alias}\`` : '';
      const topics = (item.topics || []).length ? ` | ${item.topics.join(', ')}` : '';
      const note = item.note ? ` — ${item.note}` : '';
      lines.push(`- [${item.title}](${item.url})${alias}${topics}${note}`);
    }
    lines.push('');
  }

  return lines.join('\n');
}
