import {
  ensureSpaceFolder,
  flashBadge,
  getStorageBundle,
  recordVisit,
  runTtlSweep,
  syncWithNativeBookmarks,
  updateActionBadge
} from '../shared/storage.js';
import { searchBookmarks } from '../shared/search-engine.js';
import { classifyBookmark } from '../shared/taxonomy.js';

const ALARM_TTL_SWEEP = 'km-ttl-sweep';

function escapeXml(text) {
  return String(text ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

async function setupMenus() {
  try {
    await chrome.contextMenus.removeAll();
    chrome.contextMenus.create({
      id: 'km-save-page',
      title: 'Save page to Vela Bookmarks Inbox',
      contexts: ['page']
    });
    chrome.contextMenus.create({
      id: 'km-save-link',
      title: 'Save link to Vela Bookmarks Inbox',
      contexts: ['link']
    });
    chrome.contextMenus.create({
      id: 'km-open-sidepanel',
      title: 'Open Vela Bookmarks Side Panel',
      contexts: ['page', 'action']
    });
  } catch (err) {
    console.error('Context menu setup failed:', err);
  }
}

async function ensureAlarm() {
  const existing = await chrome.alarms.get(ALARM_TTL_SWEEP);
  if (!existing) {
    chrome.alarms.create(ALARM_TTL_SWEEP, { periodInMinutes: 360 });
  }
}

chrome.runtime.onInstalled.addListener(async () => {
  try {
    await setupMenus();
    await ensureAlarm();
    await syncWithNativeBookmarks();
  } catch (err) {
    console.error('onInstalled failed:', err);
  }
});

chrome.runtime.onStartup.addListener(async () => {
  try {
    await ensureAlarm();
    await updateActionBadge();
  } catch (err) {
    console.error('onStartup failed:', err);
  }
});

chrome.alarms.onAlarm.addListener(async (alarm) => {
  if (alarm.name === ALARM_TTL_SWEEP) {
    try {
      await runTtlSweep();
    } catch (err) {
      console.error('TTL sweep failed:', err);
    }
  }
});

chrome.contextMenus.onClicked.addListener(async (info, tab) => {
  try {
    if (info.menuItemId === 'km-open-sidepanel') {
      if (tab?.windowId) {
        await chrome.sidePanel.open({ windowId: tab.windowId });
      }
      return;
    }

    const url = info.menuItemId === 'km-save-link' ? info.linkUrl : (info.pageUrl || tab?.url);
    const title = info.menuItemId === 'km-save-link'
      ? (info.selectionText || info.linkUrl || 'Saved link')
      : (tab?.title || url || 'Saved page');

    if (!url) return;

    const { rules } = await getStorageBundle();
    const cls = classifyBookmark({ title, url, folderPath: '' }, rules);
    const folderId = await ensureSpaceFolder(cls.space === 'inbox' ? 'Inbox' : cls.space);
    await chrome.bookmarks.create({
      parentId: folderId || '1',
      title,
      url
    });
    await syncWithNativeBookmarks();
    await flashBadge('OK', '#0f766e', 1800);
  } catch (err) {
    console.error('Context menu action failed:', err);
    await flashBadge('ERR', '#b91c1c', 2200);
  }
});

chrome.commands.onCommand.addListener(async (command) => {
  try {
    if (command === 'open-side-panel') {
      const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
      if (tab?.windowId) {
        await chrome.sidePanel.open({ windowId: tab.windowId });
      }
    } else if (command === 'open-manager') {
      await chrome.tabs.create({ url: chrome.runtime.getURL('manager/manager.html') });
    }
  } catch (err) {
    console.error('Command handler failed:', err);
  }
});

// Keep KM sidecar synced with native Chrome bookmark changes.
chrome.bookmarks.onCreated.addListener(async () => {
  await syncWithNativeBookmarks();
});
chrome.bookmarks.onChanged.addListener(async () => {
  await syncWithNativeBookmarks();
});
chrome.bookmarks.onMoved.addListener(async () => {
  await syncWithNativeBookmarks();
});
chrome.bookmarks.onRemoved.addListener(async () => {
  await syncWithNativeBookmarks();
});

// Omnibox go-link jump & instant faceted search (`bm <query>`).
chrome.omnibox.onInputChanged.addListener(async (text, suggest) => {
  try {
    const { records } = await getStorageBundle();
    const items = Object.values(records);
    const { results } = searchBookmarks(items, { query: text.trim() });
    const top = results.slice(0, 8);

    chrome.omnibox.setDefaultSuggestion({
      description: text.trim()
        ? `Search Vela Bookmarks for <match>${escapeXml(text.trim())}</match> (${results.length} matches)`
        : 'Type an alias, title, domain:example.com, or topic:cloud'
    });

    const suggestions = top.map((item) => {
      const aliasTag = item.alias ? `<match>[${escapeXml(item.alias)}]</match> ` : '';
      const spaceTag = `<dim>${escapeXml(item.space)}</dim>`;
      return {
        content: item.url,
        description: `${aliasTag}${escapeXml(item.title || item.domain)} &mdash; <url>${escapeXml(item.url)}</url> (${spaceTag})`
      };
    });
    suggest(suggestions);
  } catch (err) {
    console.error('Omnibox suggest failed:', err);
  }
});

chrome.omnibox.onInputEntered.addListener(async (text, disposition) => {
  try {
    const input = text.trim();
    let targetUrl = '';
    const { records } = await getStorageBundle();
    const items = Object.values(records);

    if (/^https?:\/\//i.test(input)) {
      targetUrl = input;
      const match = items.find((r) => r.url === input);
      if (match) await recordVisit(match.id);
    } else {
      const exactAlias = items.find((r) => r.alias && r.alias.toLowerCase() === input.toLowerCase());
      if (exactAlias) {
        targetUrl = exactAlias.url;
        await recordVisit(exactAlias.id);
      } else {
        const { results } = searchBookmarks(items, { query: input });
        if (results.length === 1) {
          targetUrl = results[0].url;
          await recordVisit(results[0].id);
        } else {
          const managerUrl = new URL(chrome.runtime.getURL('manager/manager.html'));
          if (input) managerUrl.searchParams.set('q', input);
          targetUrl = managerUrl.toString();
        }
      }
    }

    if (disposition === 'newForegroundTab') {
      await chrome.tabs.create({ url: targetUrl, active: true });
    } else if (disposition === 'newBackgroundTab') {
      await chrome.tabs.create({ url: targetUrl, active: false });
    } else {
      await chrome.tabs.update({ url: targetUrl });
    }
  } catch (err) {
    console.error('Omnibox enter failed:', err);
  }
});

// Bridge messages from popup, side panel, and manager.
chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
  (async () => {
    try {
      switch (message?.type) {
        case 'SYNC_NOW': {
          const res = await syncWithNativeBookmarks();
          sendResponse({ ok: true, count: Object.keys(res.records).length });
          break;
        }
        case 'RUN_TTL_SWEEP': {
          const res = await runTtlSweep();
          sendResponse({ ok: true, ...res });
          break;
        }
        case 'RECORD_VISIT': {
          if (message.bookmarkId) await recordVisit(message.bookmarkId);
          sendResponse({ ok: true });
          break;
        }
        case 'CAPTURE_ACTIVE_TAB': {
          const windowId = message.windowId || sender.tab?.windowId || undefined;
          const dataUrl = await chrome.tabs.captureVisibleTab(windowId, {
            format: 'jpeg',
            quality: 65
          });
          sendResponse({ ok: true, dataUrl });
          break;
        }
        case 'GET_BADGE_COUNTS': {
          const { records } = await getStorageBundle();
          const list = Object.values(records);
          sendResponse({
            ok: true,
            total: list.length,
            inbox: list.filter((r) => r.status === 'inbox').length,
            reviewDue: list.filter((r) => r.status === 'review_due').length,
            duplicates: list.filter((r) => r.isDuplicate).length
          });
          break;
        }
        default:
          sendResponse({ ok: false, error: 'Unknown message type.' });
      }
    } catch (err) {
      sendResponse({ ok: false, error: err?.message || String(err) });
    }
  })();
  return true;
});
