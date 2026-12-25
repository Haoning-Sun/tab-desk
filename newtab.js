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
  const selectionText = count + ' selected';
  if (selectionLabel.textContent !== selectionText) selectionLabel.textContent = selectionText;
  selectAll.disabled = !state.visible.length;
  selectAll.textContent = count && count === state.visible.length ? 'Deselect all' : 'Select visible';
  save.disabled = state.busy || !hasWebPages;
  save.title = 'Save selected HTTP and HTTPS pages to a new folder in Other Bookmarks';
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
  const statusText = visible.length + ' tabs shown' +
    (visible.length < matches ? ', ' + (matches - visible.length) + ' collapsed' : '');
  if (status.textContent !== statusText) status.textContent = statusText;

  if (matches) {
    showEmpty('');
  } else if (query) {
    showEmpty('No matching tabs', 'Try another title or URL.', 'Clear search');
  } else if (state.scope === 'duplicates') {
    showEmpty('No duplicate pages', 'Pages with identical URLs will appear here.');
  } else {
    showEmpty('No other tabs here', 'Open a page to find and organize it here.');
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
      announce('Unable to refresh tabs. Reload this page and try again.');
    } else {
      showEmpty('Could not load tabs', 'Open this extension as a new tab in Chrome.', 'Retry');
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
    announce('Could not complete the action. Tabs or bookmarks may have changed. Try again.');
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
    const summary = closed ? 'Closed ' + closed + (closed === 1 ? ' tab. ' : ' tabs. ') : '';
    const detail = remaining
      ? remaining + (remaining === 1 ? ' tab could not be closed.' : ' tabs could not be closed.')
      : 'Press ' + undoShortcut + ' to reopen closed tabs.';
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
  searchToggle.setAttribute('aria-label', open ? 'Close search' : 'Search tabs');
  searchToggle.title = open ? 'Close search (Esc)' : 'Search tabs (/)';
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
    const summary = saved ? 'Saved to “' + title + '” in Other Bookmarks. ' : '';
    const skippedMessage = skipped ? 'Skipped ' + skipped + (skipped === 1 ? ' non-web tab. ' : ' non-web tabs. ') : '';
    const error = failed ? failed + (failed === 1 ? ' page could not be saved.' : ' pages could not be saved.') : '';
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
  byId('confirm-detail').textContent = 'This will close ' + tabs.length + ' tabs. ' +
    (pinned ? pinned + (pinned === 1 ? ' pinned tab is included.' : ' pinned tabs are included.') : '');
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
