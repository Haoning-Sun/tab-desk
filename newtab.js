import { activateTab, closeTabs, currentTab, listTabs, saveBookmarks, togglePin, watchTabs } from './browser.js';
import { renderSelection, renderTabs } from './tabs-view.js';
import { buildTabView, selectTabs } from './tab-model.js';

const byId = id => document.getElementById(id);
const search = byId('search');
const results = byId('results');
const selectAll = byId('select-all');
const searchPanel = byId('search-panel');
const searchToggle = byId('search-toggle');
const searchIcon = searchToggle.querySelector('use');
const bulk = byId('bulk');
const save = byId('save');
const closeSelected = byId('close-selected');
const dialog = byId('confirm');
const emptyAction = byId('empty-action');
const filters = [...document.querySelectorAll('[data-scope]')];
const workspace = document.querySelector('.workspace');
const undoShortcut = navigator.platform.startsWith('Mac') ? '⌘ + ⇧ + T' : 'Ctrl + Shift + T';

const state = {
  context: null,
  tabs: [],
  visible: [],
  selected: new Set(),
  collapsed: new Set(),
  scope: 'all',
  busy: false,
  ready: false,
};
let refreshTimer;
let refreshVersion = 0;
let noticeTimer;
let pendingClose = [];

function announce(message) {
  clearTimeout(noticeTimer);
  byId('notice').textContent = message;
  noticeTimer = setTimeout(() => { byId('notice').textContent = ''; }, 6500);
}

function showEmpty(title, detail = '', actionLabel = '') {
  byId('empty').hidden = !title;
  byId('empty-title').textContent = title;
  byId('empty-detail').textContent = detail;
  emptyAction.textContent = actionLabel;
  emptyAction.hidden = !actionLabel;
}

function selectedTabs() {
  return state.visible.filter(tab => state.selected.has(tab.id));
}

function renderControls() {
  const selected = selectedTabs();
  const count = selected.length;
  const hasWebPages = selected.some(tab => tab.webUrl);
  document.body.toggleAttribute('data-selecting', count > 0);
  bulk.hidden = count === 0;
  const selectionLabel = byId('selection-label');
  const selectionText = '已选 ' + count;
  if (selectionLabel.textContent !== selectionText) selectionLabel.textContent = selectionText;
  selectAll.disabled = !state.visible.length;
  selectAll.textContent = count && count === state.visible.length ? '取消全选' : '全选可见';
  save.disabled = state.busy || !hasWebPages;
  save.title = '将所选网页保存到“其他书签”的新文件夹，仅支持 HTTP 和 HTTPS 网页';
  closeSelected.disabled = state.busy || count === 0;
}

function syncSelection() {
  renderSelection(state.selected);
  renderControls();
}

function clearSelection(restoreFocus = false) {
  const anchor = restoreFocus && results.querySelector('.tile[data-selected] .tab-select');
  state.selected.clear();
  syncSelection();
  if (restoreFocus) (anchor || searchToggle).focus();
}

function selectTile(tab, checked) {
  if (checked) state.selected.add(tab.id);
  else state.selected.delete(tab.id);
  syncSelection();
}

function render() {
  if (!state.ready) return;
  const query = search.value.trim();
  const { counts, groups, visible } = buildTabView(state.tabs, {
    currentWindow: state.context.windowId,
    scope: state.scope,
    query,
    collapsed: state.collapsed,
  });
  for (const filter of filters) {
    filter.setAttribute('aria-pressed', String(filter.dataset.scope === state.scope));
    const count = filter.querySelector('.count');
    count.hidden = false;
    count.textContent = counts[filter.dataset.scope];
  }

  state.visible = visible;
  state.selected = new Set(visible.filter(tab => state.selected.has(tab.id)).map(tab => tab.id));

  renderTabs(results, groups, state.selected, searchToggle);
  renderControls();

  const matches = counts[state.scope];
  const status = byId('results-status');
  const statusText = '显示 ' + visible.length + ' 个标签页' +
    (visible.length < matches ? '，另有 ' + (matches - visible.length) + ' 个已折叠' : '');
  if (status.textContent !== statusText) status.textContent = statusText;

  if (matches) {
    showEmpty('');
  } else if (query) {
    showEmpty('没有匹配的标签页', '试试其他标题或网址。', '清空搜索');
  } else if (state.scope === 'duplicates') {
    showEmpty('没有重复网页', '完整网址相同的网页会显示在这里。');
  } else {
    showEmpty('这里还没有其他标签页', '打开网页后，就能在这里切换和整理。');
  }
}

async function refresh() {
  const version = ++refreshVersion;
  try {
    state.context ??= await currentTab();
    const tabs = await listTabs(state.context.id);
    if (version !== refreshVersion) return;
    state.tabs = tabs;
    state.ready = true;
    workspace.setAttribute('aria-busy', 'false');
    render();
  } catch (error) {
    if (version !== refreshVersion) return;
    console.error(error);
    workspace.setAttribute('aria-busy', 'false');
    if (state.ready) {
      announce('无法刷新标签页。请重新加载此页后重试。');
    } else {
      showEmpty('读取失败', '请在 Chrome 中通过新标签页打开此扩展。', '重试');
    }
  }
}

function scheduleRefresh() {
  clearTimeout(refreshTimer);
  refreshTimer = setTimeout(refresh, 75);
}

async function runAction(operation) {
  if (state.busy) return;
  const bulkHadFocus = bulk.contains(document.activeElement);
  state.busy = true;
  renderControls();
  try {
    await operation();
  } catch (error) {
    console.error(error);
    announce('操作未完成，标签页或书签可能已变更。请重试。');
  } finally {
    clearTimeout(refreshTimer);
    await refresh();
    state.busy = false;
    renderControls();
    if (bulkHadFocus && document.activeElement === document.body && document.hasFocus()) {
      (bulk.hidden ? searchToggle : selectAll).focus({ preventScroll: true });
    }
  }
}

function remove(tabs) {
  return runAction(async () => {
    const closed = await closeTabs(tabs);
    const remaining = tabs.length - closed;
    const summary = closed ? '已关闭 ' + closed + ' 个标签页。' : '';
    const detail = remaining
      ? '有 ' + remaining + ' 个标签页未能关闭，请检查它们是否仍然打开。'
      : '可按 ' + undoShortcut + ' 重新打开。';
    announce(summary + detail);
  });
}

function updateQuery() {
  state.selected.clear();
  state.collapsed.clear();
  render();
  window.scrollTo(0, 0);
}

function setSearchOpen(open) {
  searchPanel.hidden = !open;
  searchPanel.parentElement.toggleAttribute('data-open', open);
  searchToggle.setAttribute('aria-expanded', String(open));
  searchToggle.setAttribute('aria-label', open ? '关闭搜索' : '搜索标签页');
  searchToggle.title = open ? '关闭搜索（Esc）' : '搜索标签页（/）';
  searchIcon.setAttribute('href', open ? '#i-close' : '#i-search');
  if (open) {
    search.focus();
  } else {
    if (search.value) {
      search.value = '';
      updateQuery();
    }
    searchToggle.focus();
  }
}

searchToggle.addEventListener('click', () => setSearchOpen(searchPanel.hidden));
search.addEventListener('input', updateQuery);
search.addEventListener('keydown', event => {
  if (event.isComposing || event.keyCode === 229) return;
  if (event.key === 'Escape') {
    event.preventDefault();
    setSearchOpen(false);
  }
  if (event.key === 'ArrowDown' && state.visible.length) {
    event.preventDefault();
    results.querySelector('.deck:not([hidden]) .open-tab')?.focus();
  }
  if (event.key === 'Enter' && !event.repeat && search.value.trim() && state.visible.length) {
    event.preventDefault();
    actOnTab(state.visible[0]);
  }
});

document.addEventListener('keydown', event => {
  if (event.defaultPrevented || event.isComposing || dialog.open) return;
  if (event.key === 'Escape') {
    if (state.selected.size) {
      event.preventDefault();
      clearSelection(bulk.contains(document.activeElement) || document.activeElement.matches('.window-select'));
    } else if (!searchPanel.hidden) {
      event.preventDefault();
      setSearchOpen(false);
    }
  }
  if (event.key === '/' && !event.metaKey && !event.ctrlKey && !event.altKey &&
      !event.target.closest('input, textarea, [contenteditable]')) {
    event.preventDefault();
    setSearchOpen(true);
  }
});

for (const filter of filters) {
  filter.addEventListener('click', () => {
    if (state.scope === filter.dataset.scope) return;
    state.scope = filter.dataset.scope;
    updateQuery();
  });
}

emptyAction.addEventListener('click', () => {
  if (!state.ready) {
    refresh();
    return;
  }
  search.value = '';
  search.focus();
  updateQuery();
});

byId('exit-selection').addEventListener('click', () => clearSelection(true));

selectAll.addEventListener('click', () => {
  if (state.selected.size === state.visible.length) {
    clearSelection(true);
    return;
  }
  selectTabs(state.selected, state.visible);
  syncSelection();
});

function tabForControl(control) {
  const id = Number(control.closest('.tile').dataset.tabId);
  return state.visible.find(tab => tab.id === id);
}

function actOnTab(tab) {
  if (state.selected.size) selectTile(tab, !state.selected.has(tab.id));
  else runAction(() => activateTab(tab));
}

results.addEventListener('keydown', event => {
  if (event.target.dataset.action !== 'open' ||
      !['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown'].includes(event.key)) return;
  const columns = getComputedStyle(event.target.closest('.deck')).gridTemplateColumns.split(' ').length;
  const offset = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -columns, ArrowDown: columns }[event.key];
  const tiles = [...results.querySelectorAll('.deck:not([hidden]) .tile')];
  const index = tiles.indexOf(event.target.closest('.tile'));
  const next = tiles[index + offset]?.querySelector('.open-tab');
  if (!next) return;
  event.preventDefault();
  next.focus();
});

results.addEventListener('click', event => {
  const button = event.target.closest('button[data-action]');
  if (!button || state.busy) return;
  const action = button.dataset.action;
  if (action === 'toggle-window' || action === 'select-window') {
    const id = Number(button.dataset.windowId);
    if (action === 'select-window') {
      selectTabs(state.selected, state.visible.filter(tab => tab.windowId === id));
      const section = button.closest('.window-header');
      syncSelection();
      if (!state.selected.size) section.querySelector('.window-toggle').focus({ preventScroll: true });
    } else {
      const headerTop = button.getBoundingClientRect().top;
      if (state.collapsed.has(id)) state.collapsed.delete(id);
      else state.collapsed.add(id);
      render();
      const shift = button.getBoundingClientRect().top - headerTop;
      if (Math.abs(shift) > 1) window.scrollBy(0, shift);
    }
    return;
  }
  const tab = tabForControl(button);
  if (!tab) return;
  switch (action) {
    case 'open':
      actOnTab(tab);
      break;
    case 'select':
      selectTile(tab, !state.selected.has(tab.id));
      break;
    case 'pin':
      runAction(() => togglePin(tab));
      break;
    case 'close':
      remove([tab]);
      break;
  }
});

save.addEventListener('click', () => {
  const tabs = selectedTabs();
  runAction(async () => {
    const { title, saved, skipped, failed } = await saveBookmarks(tabs);
    const summary = saved ? '已存入“其他书签”中的“' + title + '”。' : '';
    const skippedMessage = skipped ? '跳过 ' + skipped + ' 个浏览器内部页面或其他非网页标签。' : '';
    const error = failed ? '有 ' + failed + ' 个网页保存失败。' : '';
    announce(summary + skippedMessage + error);
  });
});

closeSelected.addEventListener('click', () => {
  const tabs = selectedTabs();
  if (tabs.length <= 1) {
    if (tabs.length) remove(tabs);
    return;
  }
  const pinned = tabs.filter(tab => tab.pinned).length;
  pendingClose = tabs;
  byId('confirm-detail').textContent = '将关闭 ' + tabs.length + ' 个标签页。' +
    (pinned ? '其中 ' + pinned + ' 个已固定。' : '');
  dialog.returnValue = '';
  dialog.showModal();
});

dialog.querySelector('form').addEventListener('submit', event => {
  event.preventDefault();
  const tabs = pendingClose;
  pendingClose = [];
  const confirmed = event.submitter?.value === 'close';
  dialog.close(confirmed ? 'close' : 'cancel');
  if (confirmed && tabs.length) remove(tabs);
});

dialog.addEventListener('cancel', () => { pendingClose = []; });

watchTabs(scheduleRefresh);
refresh();
