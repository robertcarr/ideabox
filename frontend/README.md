# Ideaboard frontend: Desk prototype

The web app, built from the **Desk** direction (mockup B): each idea has its own tab, and the main view of an idea is a free-form desk.
It runs on its own (data in the browser) for local development, and against the API once deployed and signed in.
Other directions are kept in [../docs/POSSIBILITIES.md](../docs/POSSIBILITIES.md).

## Run it

```bash
cd frontend
npm install
npm run dev        # http://localhost:5173
```

| Script | What it does |
|---|---|
| `npm run dev` | Dev server with hot reload |
| `npm test` | Unit and component tests (Vitest + Testing Library, jsdom) |
| `npm run e2e` | Browser tests of desk dragging (Playwright). With a system Chromium: `CHROMIUM_PATH=/usr/bin/chromium npm run e2e` |
| `npm run typecheck` | TypeScript, no emit |
| `npm run lint` | oxlint |
| `npm run build` | Production build into `dist/` |

**Where data lives.** Once someone is signed in (a deployed build), ideas and desk items are saved on the server through the API (`lib/remoteApi.ts`). Without sign-in configured (local development and tests) the same code uses browser storage (`lib/api.ts`); hooks get whichever one applies from `useDataApi()`.

In browser storage, data lives in your browser's localStorage under `ideaboard:v1:*` (folder file contents in IndexedDB, `ideaboard-files`), seeded with three sample ideas on first load (including a *Parts budget* spreadsheet on the Solar backpack desk).
To start over, run `Object.keys(localStorage).filter(k => k.startsWith('ideaboard:')).forEach(k => localStorage.removeItem(k))` in the browser console and reload.

## What works

- **Idea tabs**: one tab per idea, plus Home. Use **+** to create an idea, click the title to rename it, and use the ⋯ button beside the views to delete it.
- **Tags**: add and remove tags on each idea.
- **Roll up** any card with the ⇕ button on its handle: it shrinks to its name and essentials (e.g. "1 of 3 done · Next: Order panel · Thu") and stays that way after a reload. Hover or focus a picture or link snapshot to see it larger.
- **Desk**:
  - add notes (rich text), sticky notes, to-do lists (with due dates), goals (with progress), reminders, spreadsheets, Google Sheet embeds, folders, website links and desk folders
  - paste anywhere outside a text field: an image becomes an image, cells copied from Excel or Sheets become a spreadsheet, a Google Sheets link becomes an embed, any other web address (starting with `http` or `www.`) becomes a website link, and other text becomes a sticky note
  - drop an image file on the desk
  - drag items by their handle; with the keyboard, focus the handle and use the arrow keys (Shift for bigger steps), or Delete to remove
  - undo a delete
- **Notes** and **Timeline** views: the same notes as one document, and every dated to-do or reminder in order.
- **Home**: open to-dos and reminders across all ideas, plus a card for each idea that shows suggestions waiting for review.
- **Assistant**: the bar at the bottom of the desk, with quick prompts (tidy, questions to to-dos, tags, timeline, summary).
- **Ask about one item**: every item (and every note in the Notes view) has a sparkle button.
  - One click opens a panel with quick actions (Give feedback, Expand on it, Find risks, Make to-dos) and a box for specific instructions.
  - Answers stay in the panel until you **Pin as note** or **Add to-dos**; both land next to the item.

## Home

- **Ask about your ideas:** a prompt at the top of Home that reads every idea.
  - Name an idea to get an analysis of it: what's on the desk, activity, open and overdue to-dos, open questions, and a next step.
  - It also answers what needs attention, what is due this week, which ideas are most active, and summaries or comparisons.
  - Answers link straight to the ideas they mention. It only reads; it never changes anything.
  - `src/lib/homeAssistant.ts` is a rule-based stand-in; the real model returns the same `HomeAnswer` shape.
- **Activity:** each idea card shows how active the idea is, worked out automatically.
  - Every change to an idea counts toward that day. The score weights recent days more, halving every 7 days, so ideas cool off on their own.
  - Levels are Very active, Active, Quiet and Dormant, each shown with an icon and a word, not colour alone.
  - Each card also shows this week's changes and the trend against last week, plus a 14-day bar sparkline with a tooltip per day. Screen readers get a table of the same numbers.
  - Cards are ordered most active first. The sparkline colours were checked with the dataviz palette validator (3:1 against the card).

## Plugins

Every widget comes from a plugin. The built-ins are the `core` plugin (`src/plugins/core/`), and **Pros & cons** (`src/plugins/proscons/`) is a worked example. See [../docs/PLUGINS.md](../docs/PLUGINS.md) to add one.

## Renaming the product

Set `VITE_APP_NAME` (the default, "Ideaboard", is in `vite.config.ts`). The page title, app bar, homepage, sign-in screen and messages all use it. For deployed sites, set `ideaboard:appName` on the Pulumi stack; the deploy script passes it through.

## Spreadsheets

- **Spreadsheet items** are small grids (up to 30 rows by 10 columns) stored with the desk, so the assistant can read them.
  - A cell starting with `=` is a formula. Formulas support `+ - * /`, parentheses, references such as `B2`, and `SUM`, `AVERAGE`, `MIN`, `MAX` and `COUNT` over ranges such as `B2:B5`.
  - Formulas are parsed by hand in `src/lib/sheet.ts` and never passed to `eval`.
  - Errors show in the cell (`#REF!`, `#DIV/0!`, `#CYCLE!`, …).
- **Google Sheet embeds** show a live sheet in an iframe.
  - Only `https://docs.google.com/spreadsheets/...` links are accepted, and the iframe URL is rebuilt from the sheet id, so a pasted link cannot point it anywhere else.
  - Normal sheets need the viewer to be signed in to Google with access. Some browsers block the sign-in cookies inside an iframe; *Open in Google Sheets* always works. Sheets that are *published to the web* work for anyone.
  - The assistant cannot read inside an embed. Doing so needs the Google Sheets API, which could use the same Google sign-in planned for Cognito, with an added Sheets scope.

## Folders

- A **folder item** shows its subfolders and files as a tree, built on MUI X `RichTreeView` (`@mui/x-tree-view`, MIT), which provides the tree semantics, focus and keyboard handling.
  - **Click a folder** to open or close it in place. **Click a file** to select it; **double-click** downloads it.
  - **Drag an image from the desk** (by its handle) onto a folder to file it there; drop it on a folder row to put it in that subfolder. It becomes a file in the folder and leaves the desk. Only images can be filed this way for now.
  - **New folder** and **Upload files** add to the selected folder, or the selected file's folder. The line "New items go in: …" shows where; **Use top level** resets it.
  - The bar under the tree acts on the selected item: **Download**, **Rename**, **Move…** (never into its own subfolders) and **Delete** (which confirms how many items go with a folder).
  - **Drag an image file out of the tree onto the desk** to turn it back into an image item there; it leaves the folder. With the keyboard, select it and use **Place on desk**. Other files (PDFs and so on) stay in the folder, with a message saying so.
  - **Drop files from your computer** onto a folder row to upload them there, or anywhere else on the widget to upload into the current target.
  - Moving entries between folders uses **Move…**. Dragging rows to move them is a paid (Pro) MUI X feature, so it is not included.
  - **Keyboard** (standard tree behaviour from MUI X): ↑/↓ move, → opens a folder or steps into it, ← closes it or steps out, Home/End, type a letter to jump. **F2** renames in place; **Delete** deletes (after confirming).
- Names are unique within a folder: a clash becomes `name (2).ext`.
- File contents are stored in the browser's IndexedDB (up to 25 MB per file in the prototype). The desk item stores only the tree and a key per file; in production those keys become S3 objects.
- Stored files that no folder refers to any more (for example, after a folder item is deleted from the desk) are cleaned up the next time the app starts, so a deleted folder item can still be undone within a session.
- The assistant sees file and folder names, not file contents.

## Desk folders

A **desk folder** is different from a folder item: it holds *desk items themselves*, to tidy the desk. It stores no files and does not nest.

- It shows as a folder icon with a name and a count. Click the icon to open or close the list of what is inside.
- **Put things in:** drag any desk item by its handle onto the icon (it highlights), or use **Put in …** in the item's ⋯ menu.
- **Take things out:** drag a row from the open list onto the desk (it lands where you drop it), use **Take out** (it lands beside the folder), or drag a row onto another desk folder.
- Deleting a desk folder puts everything it held back on the desk.
- An item inside only gets a `containerId`. Its notes, to-dos and reminders still appear in Notes, Timeline and Home, and the assistant's *tidy* leaves tucked-away items alone.

## Website links

- A **link item** shows a small snapshot of the page. Clicking the snapshot, or **Open**, opens the page in a new tab (`rel="noopener noreferrer"`).
- Only `http` and `https` addresses are accepted, and `example.com` becomes `https://example.com/`, so a link can never run script.
- **Privacy:** browsers cannot screenshot other sites, so snapshots come from WordPress.com's public *mShots* service. The addresses people add are sent to that service.
  - Set `VITE_LINK_SNAPSHOTS=off` (see `.env.example`) to stop that; links then show a plain card with the domain.
  - Production should replace this with our own Lambda (headless Chromium) that stores snapshots in S3.
- The assistant sees the address and title, not the page contents.

## The assistant's permission model

The assistant can do anything a person can, but never without consent:

- New content it creates lands on the desk as a **pending suggestion**, with a dashed outline, a reason, and Keep / Discard buttons.
- Changes to existing content (moving items, adding tags) are shown as a proposal with **Apply / Cancel**.

`src/lib/assistant.ts` (whole desk) and `src/lib/analyze.ts` (one item) are rule-based stand-ins so the prototype runs offline.
The real implementation will call an LLM from a Lambda, and it must return the same `AssistantResult` and `ItemAnalysis` shapes, because those shapes are what enforce the rules above.
Item analysis never changes anything by itself: the person chooses to pin the result.

## Code layout

```
src/
  theme/       design tokens (tokens.ts), the MUI theme, a11y helpers. No colours or sizes anywhere else.
  lib/         types, the mock API (api.ts), assistant, seed data, image scaling, defaults, labels
  hooks/       all data loading and mutations: useIdeas, useDesk, useAssistant, useDashboard, usePasteAndDrop
  components/
    shell/     top bar with idea tabs and the new-idea dialog
    home/      Home dashboard
    desk/      desk view, item frame (drag, keys, suggestion UI), toolbar, assistant bar
    items/     the body of each item kind, and the TipTap rich-text editor
```

Components hold no business logic, following the UI rules in ARCHITECTURE.md: they call hooks, and the hooks call `lib/api.ts`.
`api.ts` is async and shaped like the planned REST backend, so replacing localStorage with HTTP calls should not touch hooks or components.

## Known limits

- Single user: sharing, roles and invites are not built yet.
- Images are stored as data URLs inside items: in localStorage this fills up after a few large images, and the server refuses items over 350 KB. M2 moves images to S3.
- Folder file contents stay in this browser (IndexedDB) even when signed in, until M2.
- The desk has a fixed size (2400 × 1600). There is no zoom yet.
- The production bundle is about 1 MB (311 KB gzipped) and has not been code-split.
