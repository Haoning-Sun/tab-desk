const bookmarksDate = new Intl.DateTimeFormat('zh-CN', {
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
  hour: '2-digit',
  minute: '2-digit',
  hourCycle: 'h23',
});

function siteLabel(url, isWeb) {
  if (isWeb) return new URL(url).hostname.replace(/^www\./i, '');
  if (url.startsWith('file:')) return '本地文件';
  if (url.startsWith('chrome-extension:')) return 'Chrome 扩展';
  return 'Chrome';
}

function describeTab(tab) {
  const url = tab.url || tab.pendingUrl || '';
  const isNewTab = /^(chrome:\/\/newtab\/?|chrome-extension:\/\/[^/]+\/newtab\.html)$/.test(url);
  const isWeb = /^https?:\/\//i.test(url);
  const title = isNewTab ? '新标签页' : tab.title?.trim() || url || '未命名标签页';
  const address = isNewTab ? 'Chrome 新标签页' : url.replace(/^https?:\/\//i, '');
  return {
    ...tab,
    title,
    url,
    address,
    site: isNewTab ? 'Chrome' : siteLabel(url, isWeb),
    webUrl: isWeb ? url : '',
    searchText: (title + ' ' + url).toLocaleLowerCase(),
  };
}

export async function currentTab() {
  const tab = await chrome.tabs.getCurrent();
  if (!tab) throw new Error('无法识别当前标签页');
  return tab;
}

export async function listTabs(currentId) {
  const tabs = await chrome.tabs.query({ windowType: 'normal' });
  return tabs.filter(tab => tab.id !== currentId && !tab.incognito).map(describeTab);
}

export function watchTabs(refresh) {
  for (const event of [
    chrome.tabs.onCreated, chrome.tabs.onRemoved, chrome.tabs.onMoved,
    chrome.tabs.onAttached, chrome.tabs.onDetached, chrome.tabs.onReplaced,
  ]) {
    event.addListener(refresh);
  }
  chrome.tabs.onUpdated.addListener((_id, change) => {
    if ('title' in change || 'url' in change || 'pinned' in change || 'favIconUrl' in change) refresh();
  });
}

export async function activateTab(tab) {
  const activated = await chrome.tabs.update(tab.id, { active: true });
  await chrome.windows.update(activated.windowId, { focused: true });
}

export async function togglePin(tab) {
  const latest = await chrome.tabs.get(tab.id);
  return chrome.tabs.update(tab.id, { pinned: !latest.pinned });
}

async function settle(items, operation) {
  const results = await Promise.allSettled(items.map(operation));
  return results.filter(result => result.status === 'fulfilled').length;
}

export function closeTabs(tabs) {
  return settle(tabs, tab => chrome.tabs.remove(tab.id));
}

export async function saveBookmarks(tabs) {
  const eligible = tabs.filter(tab => tab.webUrl);
  const title = '页间 · ' + bookmarksDate.format(new Date());
  const folder = await chrome.bookmarks.create({ title });
  const saved = await settle(eligible, tab => chrome.bookmarks.create({
    parentId: folder.id,
    title: tab.title,
    url: tab.webUrl,
  }));
  if (!saved) {
    await chrome.bookmarks.remove(folder.id).catch(() => {});
  }
  return { title, saved, skipped: tabs.length - eligible.length, failed: eligible.length - saved };
}

export function faviconUrl(url) {
  const icon = new URL(chrome.runtime.getURL('/_favicon/'));
  icon.searchParams.set('pageUrl', url);
  icon.searchParams.set('size', '32');
  return icon.href;
}
