import { faviconUrl } from './browser.js';

const SVG = 'http://www.w3.org/2000/svg';
const tiles = new Map();
const sections = new Map();

function element(tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
}

function icon(name) {
  const svg = document.createElementNS(SVG, 'svg');
  const use = document.createElementNS(SVG, 'use');
  svg.classList.add('icon');
  svg.setAttribute('aria-hidden', 'true');
  use.setAttribute('href', '#i-' + name);
  svg.append(use);
  return svg;
}

function button(className, action) {
  const node = element('button', className);
  node.type = 'button';
  if (action) node.dataset.action = action;
  return node;
}

function createTile(id) {
  const node = element('div', 'tile');
  node.dataset.tabId = id;
  node.setAttribute('role', 'listitem');

  const open = button('open-tab', 'open');
  const title = element('span', 'tab-title');
  const site = element('span', 'site-name');
  open.append(title, site);

  const select = button('tab-select', 'select');
  const favicon = element('span', 'favicon');
  const check = icon('check');
  check.classList.add('selection-check');
  select.append(favicon, check);

  const pin = button('icon-button pin-tab', 'pin');
  pin.append(icon('pin'));
  const close = button('icon-button close-tab', 'close');
  close.title = 'Close tab';
  close.append(icon('close'));
  const actions = element('span', 'tab-actions');
  actions.append(pin, close);
  node.append(open, select, actions);
  return { node, open, title, site, select, favicon, pin, close };
}

function updateFavicon(container, tab) {
  container.replaceChildren(icon('globe'));
  if (!tab.webUrl) return;

  const image = element('img');
  image.alt = '';
  image.loading = 'lazy';
  image.addEventListener('load', () => { image.dataset.loaded = ''; }, { once: true });
  image.addEventListener('error', () => { image.remove(); }, { once: true });
  image.src = faviconUrl(tab.webUrl);
  container.append(image);
}

function updateTile(tile, tab, windowName) {
  if (tile.tab?.site !== tab.site) {
    let tone = 0;
    for (const letter of tab.site) tone = (tone * 31 + letter.charCodeAt(0)) % 5;
    tile.node.dataset.tone = tone;
    tile.site.textContent = tab.site;
  }
  if (tile.tab?.webUrl !== tab.webUrl || tile.tab?.favIconUrl !== tab.favIconUrl) {
    updateFavicon(tile.favicon, tab);
  }
  if (tile.tab?.title !== tab.title) {
    tile.title.textContent = tab.title;
    tile.pin.setAttribute('aria-label', 'Pin tab: ' + tab.title);
    tile.close.setAttribute('aria-label', 'Close tab: ' + tab.title);
    tile.select.setAttribute('aria-label', 'Select tab: ' + tab.title);
  }
  if (tile.tab?.pinned !== tab.pinned) {
    tile.pin.title = tab.pinned ? 'Unpin tab' : 'Pin tab';
    tile.pin.setAttribute('aria-pressed', String(tab.pinned));
  }
  if (tile.tab?.title !== tab.title || tile.tab?.address !== tab.address || tile.windowName !== windowName) {
    tile.open.title = [tab.title, tab.address, windowName].filter(Boolean).join('\n');
  }
  tile.tab = tab;
  tile.windowName = windowName;
}

function createSection(id) {
  const node = element('section', 'window-group');
  const header = element('div', 'window-header');
  const heading = element('h2', 'window-title');
  const toggle = button('window-toggle', 'toggle-window');
  const select = button('button window-select', 'select-window');
  const name = element('span');
  const count = element('span', 'count');
  const chevron = icon('chevron');
  chevron.classList.add('chevron');
  toggle.append(icon('window'), name, count, chevron);
  heading.append(toggle);
  header.append(heading, select);
  const deck = element('div', 'deck');
  deck.id = 'window-' + id;
  deck.setAttribute('role', 'list');
  toggle.setAttribute('aria-controls', deck.id);
  toggle.dataset.windowId = id;
  select.dataset.windowId = id;
  node.append(header, deck);
  return { node, deck, toggle, select, name, count };
}

function updateSection(section, group) {
  if (section.name.textContent !== group.name) {
    section.name.textContent = group.name;
    section.deck.setAttribute('aria-label', group.name + ' tabs');
  }
  const count = String(group.tabs.length);
  if (section.count.textContent !== count) section.count.textContent = count;
  section.toggle.setAttribute('aria-label', group.name + ', ' + count + (count === '1' ? ' tab' : ' tabs'));
  section.toggle.setAttribute('aria-expanded', String(!group.collapsed));
  section.deck.hidden = group.collapsed;
  section.group = group;
}

// Only cards that enter, leave or move are attached again. Keep unchanged targets stable during Chrome tab events.
function reconcile(parent, children) {
  const nextChildren = new Set(children);
  for (const child of [...parent.children]) {
    if (!nextChildren.has(child)) child.remove();
  }

  let cursor = parent.firstElementChild;
  for (const child of children) {
    if (child === cursor) cursor = cursor.nextElementSibling;
    else parent.insertBefore(child, cursor);
  }
}

export function renderSelection(selected) {
  const selecting = selected.size > 0;
  for (const tile of tiles.values()) {
    const checked = selected.has(tile.tab.id);
    tile.node.toggleAttribute('data-selected', checked);
    tile.select.setAttribute('aria-pressed', String(checked));
    tile.select.title = checked ? 'Deselect' : 'Select tab';
    tile.open.setAttribute('aria-label', (selecting ? 'Select tab: ' : 'Switch to: ') + tile.tab.title);
    if (selecting) tile.open.setAttribute('aria-pressed', String(checked));
    else tile.open.removeAttribute('aria-pressed');
  }
  for (const { group, select } of sections.values()) {
    const allSelected = group.tabs.every(tab => selected.has(tab.id));
    select.hidden = !selecting || group.collapsed;
    select.textContent = allSelected ? 'Deselect all' : 'Select window';
    select.setAttribute('aria-label', allSelected ? 'Deselect all: ' + group.name : 'Select: ' + group.name);
  }
}

export function renderTabs(container, groups, selected, fallbackFocus) {
  const focused = document.activeElement;
  const activeTile = container.contains(focused) && focused.closest('.tile');
  const oldTiles = activeTile ? [...container.querySelectorAll('.deck:not([hidden]) .tile')] : [];
  const oldIndex = oldTiles.indexOf(activeTile);
  const keptSections = new Set();
  const keptTiles = new Set();
  const orderedSections = [];
  for (const group of groups) {
    const section = sections.get(group.id) || createSection(group.id);
    sections.set(group.id, section);
    keptSections.add(group.id);
    updateSection(section, group);
    const orderedTiles = [];
    for (const tab of group.tabs) {
      const tile = tiles.get(tab.id) || createTile(tab.id);
      tiles.set(tab.id, tile);
      keptTiles.add(tab.id);
      updateTile(tile, tab, group.name);
      orderedTiles.push(tile.node);
    }
    reconcile(section.deck, orderedTiles);
    orderedSections.push(section.node);
  }
  reconcile(container, orderedSections);
  for (const id of sections.keys()) if (!keptSections.has(id)) sections.delete(id);
  for (const id of tiles.keys()) if (!keptTiles.has(id)) tiles.delete(id);
  renderSelection(selected);

  if (focused === document.activeElement) return;
  const currentSection = sections.get(Number(focused?.dataset.windowId));
  if (currentSection) {
    const control = focused.dataset.action === 'select-window' && !currentSection.select.hidden
      ? currentSection.select : currentSection.toggle;
    control.focus({ preventScroll: true });
  } else if (activeTile) {
    if (focused.isConnected && !focused.closest('[hidden]')) {
      focused.focus({ preventScroll: true });
      return;
    }
    const visibleTiles = container.querySelectorAll('.deck:not([hidden]) .tile');
    const next = visibleTiles[Math.min(oldIndex, visibleTiles.length - 1)]
      ?.querySelector('[data-action="' + focused.dataset.action + '"]');
    (next || fallbackFocus).focus({ preventScroll: true });
  }
}
