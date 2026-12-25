# Tab Desk

Tab Desk turns Chrome's new tab page into a workspace for finding, switching between, and organizing open tabs across windows.

![Tab Desk showing example tabs grouped by window](assets/screenshot.png)

## Install

1. Download and unzip this repository, or clone it locally.
2. Open `chrome://extensions/` in Chrome and enable **Developer mode**.
3. Click **Load unpacked** and select the directory containing `manifest.json`.
4. Open a new tab. If Chrome asks whether to keep the new tab page, choose **Keep it**.

Keep the extension directory on disk. Chrome loads the extension from that location.

## Use

- Browse open tabs as cards grouped by window. Click a window heading to collapse or expand its cards.
- Use **All**, **Current window**, and **Duplicates** to filter tabs. Duplicates are identified by their complete URL, including query parameters and fragments.
- Open search with the magnifying glass or `/`. Search by title or URL, press the down arrow to enter the results, or press Enter to switch to the first match. Escape closes search.
- Click a site's icon to select a tab. Hover over a card, or focus it with the keyboard, to pin or close it.
- Select one or more cards to reveal the batch toolbar. You can select the matching tabs in one window, select all visible tabs, save selected pages as bookmarks, or close them. Changing the filter or search clears the selection. Closing multiple tabs requires confirmation.
- **Bookmark** creates a dated folder under **Other Bookmarks** for selected HTTP and HTTPS pages. Browser-internal pages and other URL types are skipped.
- To reopen a closed tab, use Chrome's `⌘⇧T` shortcut on macOS or `Ctrl+Shift+T` on Windows and Linux.

## Compatibility and permissions

Tab Desk requires Chrome 109 or later. Incognito windows use Chrome's own new tab page.

The extension processes tab titles, URLs, and icons locally. It has no server, account, or analytics. Chrome's bookmark sync settings still apply.

- `tabs` reads and manages open tabs.
- `bookmarks` saves selected web pages.
- `favicon` displays website icons.

If another extension controls the new tab page, disable the conflicting extension in Chrome's extension manager.

## License

[MIT License](LICENSE)
