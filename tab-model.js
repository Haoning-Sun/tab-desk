function duplicateUrls(tabs) {
  const seen = new Set();
  const duplicates = new Set();
  for (const { webUrl } of tabs) {
    if (!webUrl) continue;
    if (seen.has(webUrl)) duplicates.add(webUrl);
    seen.add(webUrl);
  }
  return duplicates;
}

export function buildTabView(tabs, { currentWindow, scope, query, collapsed }) {
  const windows = [currentWindow, ...new Set(tabs.map(tab => tab.windowId).filter(id => id !== currentWindow))];
  const duplicate = duplicateUrls(tabs);
  const terms = query.toLocaleLowerCase().split(/\s+/).filter(Boolean);
  const matching = tabs.filter(tab => terms.every(term => tab.searchText.includes(term)));
  const scopes = {
    all: matching,
    current: matching.filter(tab => tab.windowId === currentWindow),
    duplicates: matching.filter(tab => duplicate.has(tab.webUrl)),
  };
  const counts = Object.fromEntries(Object.entries(scopes).map(([key, list]) => [key, list.length]));

  const byWindow = new Map(windows.map(id => [id, []]));
  for (const tab of scopes[scope]) byWindow.get(tab.windowId).push(tab);
  const groups = windows.map((id, index) => ({
    id,
    name: index ? 'Window ' + (index + 1) : 'Current window',
    tabs: byWindow.get(id).sort((a, b) => a.index - b.index),
    collapsed: collapsed.has(id),
  })).filter(group => group.tabs.length);
  return {
    counts,
    groups,
    visible: groups.flatMap(group => group.collapsed ? [] : group.tabs),
  };
}

export function selectTabs(selected, tabs) {
  const allSelected = tabs.every(tab => selected.has(tab.id));
  for (const { id } of tabs) {
    if (allSelected) selected.delete(id);
    else selected.add(id);
  }
}
