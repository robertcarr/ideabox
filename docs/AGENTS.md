# Agent tasks: the assistant does things for you

**Status (2026-12-10):** step 1 is built, and step 2's tools exist with a placeholder search service (no web access yet). Steps 3 and 4 are proposals.

**Example:** "Find 3 competing businesses and put them in a note on my desk."
The assistant searches the web, reads a few pages, writes a note with the three competitors and links to its sources, and puts it on the idea's desk.

This fits the existing design. CLAUDE.md asks that "anything the user can input or add to the page AI should be able to as well, with permission", and ARCHITECTURE.md asks for plugins and MCP. Most of the pieces exist already.

## What exists today

| Piece | Where | State |
|---|---|---|
| Tool loop (the model calls tools, we run them, up to 6 rounds) | `backend/src/ideaboard_core/assistant.py` | Live, on Ergo through `ai_converse.py` or on Claude |
| Background jobs (start, then check; 2-minute limit) | `POST /assistant/questions`, `ideaboard-dev-assistant` Lambda | Live |
| Tools come from plugins, scoped to the asking person | `plugins/base.py` (`ToolSpec`, `access: read \| suggest`) | Live |
| `suggest_item`: adds a **pending** item to a desk | `plugins/core.py` | Built and tested, **not yet offered to the assistant** |
| Pending items show on the desk with the reason, **Keep** and **Discard** | `DeskItemFrame.tsx` | Live (the in-browser assistant already uses it) |
| Leader prompt and personal prompt | `ai_prompts.py` | Live |

## What to add

### 1. Let the assistant suggest items (small) — built

Done:
- Home questions offer `suggest_item`; questions about one item (the sparkle panel) stay read-only.
- A question can add at most 5 suggestions (`MAX_SUGGESTIONS` in `assistant.py`).
- Suggestions land near the desk's top left, each one a little below and right of the last.
- The answer lists what was added (`suggested`), and Home says "Added 1 suggestion to Jam shop" with an Open button.


Offer `suggest_item` alongside the read tools. Anything the assistant makes arrives as a pending item, with its reason, a dashed outline and Keep or Discard. That keeps decision D3 ("the AI only suggests") while letting it do real work.

### 2. Web research tools, as a plugin (medium) — tools built, search is a placeholder

`backend/src/ideaboard_core/plugins/research.py` has both tools. They run through a provider chosen by `SEARCH_PROVIDER`, which defaults to `none`. The `none` provider answers that web search isn't connected yet, and the model then says so and works from what it knows, flagging what to verify. It did exactly that against the real model. To connect a service, add a provider class there and its key in Secrets Manager.


A `research` plugin with two tools:

| Tool | Access | What it does |
|---|---|---|
| `web_search(query)` | read | Top results (title, address, snippet) from a search service |
| `read_web_page(url)` | read | The readable text of one page, cut to a size limit |

**Why our own tools:** Claude's built-in web search and page fetching work on Anthropic's API but not on Bedrock, and Ergo has neither. Our own tools work with every model and provider in `ai_converse.py`.

**The search service is a setting** (`ideaboard:searchProvider`). Candidates: Brave Search API, Tavily, Exa, Google Programmable Search. Each charges per search, typically a few dollars per thousand. Its key lives in Secrets Manager, like the Anthropic key.

**Fetching safely:**
- Only `http` and `https`, and no private or AWS addresses, which blocks the metadata endpoint and the VPC.
- Follow a few redirects at most, with a size limit and a timeout.
- No cookies, and the request is sent as a plain bot user agent.

### 3. Tasks, not just questions (medium)

A research request takes longer than a question and does more:
- **Time:** about 30 to 90 seconds and 5 to 15 tool calls.
- **Limits:** more rounds than a question (about 12), and a separate task Lambda with a 5-minute limit.
- **Steps saved:** the task's steps are saved as it goes ("Searching: solar backpack brands", "Reading 3 pages", "Writing the note"). The browser shows them while it checks for the result, as Home's assistant does today.
- **Where to ask:** from the desk's assistant bar ("Ask the assistant") and from Home. A task is always about one idea, so what it makes lands on that idea's desk, next to the visible area.
- **The result:** pending items, each with its reason and the sources it used, as links inside the note.

### 4. Permission to act directly (later, optional)

A per-account setting, "Let the assistant add items without asking", turns on a third access level (`write`).
- It is off by default, and only for adding new items. Changes to existing items stay suggestions.
- Every action is recorded in the idea's activity, so it can be undone.
- This is where decision D3 gets revisited, as its row in the plan already says.

### 5. Later

- **Scheduled tasks:** weekly coaching, or "check competitors monthly". These use the same task runner, started on a schedule.
- **Outside skills over MCP:** connect a CRM, a spreadsheet and so on. This is already designed in [PLUGINS.md](PLUGINS.md), *MCP: two directions*.

## How "find 3 competitors" would run

1. You ask on the idea's desk. The API checks the idea is yours and your task allowance, then starts the task.
2. The model reads the desk (`get_idea`) to understand the idea.
3. It searches (`web_search`) two or three times and reads (`read_web_page`) the most promising pages.
4. It calls `suggest_item` with a note:
   - **Title:** "3 competitors".
   - **One entry per business:** what it sells, its price if found, and how it differs from your idea.
   - **Sources:** a link to each source.
5. The note appears on your desk as a suggestion, with Keep and Discard.

## Safety

- **Web pages are untrusted.** Their text is fenced off as data in the prompt, as desk content already is. Even if a page says "ignore your instructions", the assistant can still only read and suggest. Since it can't change or delete anything, the worst a hostile page can do is a bad suggestion you discard.
- **Scoped to the asker:** tools act as the person who asked, so a task can't reach anyone else's ideas.
- **Limits per task:** rounds, searches, pages read and tokens are all capped. Tasks have their own daily allowance per plan.
- **Logged:** every tool call is recorded with the task, for the admin area (M6) and for support.

## Cost

A research task uses roughly 5 to 10 searches, 3 to 5 pages and 30,000 to 60,000 tokens.

| Model | Model cost per task | Plus searches |
|---|---|---|
| Ergo 1.0 | about $0.05 to $0.10 | a few cents |
| Claude Haiku 5.5 | about $0.01 | a few cents |

That's affordable inside a $12 plan with an allowance of, say, 5 tasks a day. Prices and assumptions are in [COSTS_AND_PRICING.md](COSTS_AND_PRICING.md).

## Suggested order

| Step | Size | Gives |
|---|---|---|
| 1. Offer `suggest_item` to the assistant | Small | "Turn my open questions into to-dos" and "draft a plan note" work with the real model |
| 2. `research` plugin, with a search service chosen and its key stored | Medium | "Find 3 competitors" |
| 3. Tasks with progress steps, a task Lambda, per-plan allowances | Medium | Longer jobs, visible progress |
| 4. Optional direct-add permission | Small to medium | Fewer clicks, for people who want it |

**Decisions needed before step 2:**
- Which search service to use. That means an account with it, and its key stored by you, the same way as the Anthropic key.
- Whether to keep "suggest only" (D3) for now. Recommended: yes.
