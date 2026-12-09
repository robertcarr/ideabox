# UI possibilities

Design directions we explored but did not choose, kept here so their good ideas are not lost.
The chosen direction is **B · Desk**: the scrapboard is the main view of each idea. It is being prototyped in `frontend/`.

All three mockups live on one canvas: [Ideaboard UI mockups](https://claude.ai/artifact/SDPYDbMTerepfHaiu2bwHx).
Each one shows the same sample idea ("Solar backpack") so they can be compared directly.

---

## A · Workbench (document-first)

[View mockup](https://claude.ai/artifact/SDPYDbMTerepfHaiu2bwHx#artboard-Main)

**Layout.** Browser-style idea tabs across the top. Under the idea title and tags is a segmented switch: Notes, Scrapboard, Timeline, Activity.
The Notes view has three columns:
- left: Goals (with progress bars), To-dos (with due dates), Reminders
- centre: a rich-text editor with a formatting toolbar and pasted images inline
- right: an Assistant panel

**Look.** Light and neutral (off-white ground, white cards), indigo accent, Inter body with Space Grotesk headings. It is the closest of the three to stock MUI.

**AI.** A side panel of suggestion cards, each labelled with what it would change (Timeline, Tags, To-do) and with an Accept and a Dismiss button. A labelled "Ask about this idea" field sits under the cards. The header reads "Can suggest · asks before editing".

**Strengths**
- Familiar. Writing is front and centre, which suits text-heavy ideas such as business plans.
- Goals, to-dos and reminders stay visible next to the note.
- The suggestion cards say what kind of change they make, so the permission model is easy to understand.

**Weaknesses**
- The scrapboard is hidden behind a sub-tab, which undersells the "visualized desk" in ARCHITECTURE.md.
- Three columns get cramped below laptop width.

**Worth borrowing into Desk**
- Suggestion cards labelled by type (Timeline, Tags, To-do) with Accept and Dismiss.
- The "asks before editing" line, as a standing statement of what the AI may do.
- A Notes view built around a full rich-text editor, as the alternative to the desk.

---

## C · Studio (split view, dark)

[View mockup](https://claude.ai/artifact/SDPYDbMTerepfHaiu2bwHx#artboard-Studio)

**Layout.** Ideas are vertical tabs in a left sidebar, which also holds search, "+ New idea", and an "Up next, all ideas" list of to-dos across every idea.
The main area puts Notes and the Scrapboard side by side (the scrapboard as a tidy grid, with an "Open full desk" button). Under them, a horizontal Timeline of milestones sits beside a combined To-dos and reminders list.

**Look.** Dark theme, amber primary accent and cyan secondary accent, IBM Plex Sans with IBM Plex Mono for labels, dates and `#tags`.

**AI.** Inline rather than in a panel:
- an "Assistant draft, not yet in your note" block inside the note, with Insert and Skip
- a dashed milestone on the timeline marked "Suggested by assistant"
- an "Analyze with AI" button in the header

**Strengths**
- Everything about an idea is visible at once.
- The sidebar scales to many ideas better than horizontal tabs.
- "Up next, all ideas" gives a mini dashboard on every screen.
- Inline drafts keep AI output where it would land.

**Weaknesses**
- Dense. The scrapboard is a small grid, not a free-form desk.
- Dark-only would need a light theme as well.

**Worth borrowing into Desk**
- Vertical idea tabs as an option once someone has more than about six ideas.
- The "Up next, all ideas" list, either in the Home dashboard or as a collapsible panel.
- Showing AI suggestions in place (dashed or outlined) until someone accepts them. Desk already does this with its dashed "Suggested by assistant" items.
- A timeline strip as a view or overlay for dated items.
- A monospace style for dates and tags.

---

## Open questions

- Home dashboard: none of the three mockups designs it as its own screen yet. Directions A and C both suggest ways to surface to-dos and events across ideas.
- Brand colour: ARCHITECTURE.md mentions a "brand terracotta", but that rule looks carried over from another project. Confirm the real brand colour before finalising the theme.
