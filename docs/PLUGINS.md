# Plugins and MCP

Ideaboard is built so new kinds of widget, and new things the AI and outside agents can do, are added as **plugins** rather than by editing the core.
The built-in widgets are themselves a plugin (`core`), using the same contract as any other.

A plugin has two halves:

| Half | Lives in | Provides |
|---|---|---|
| Frontend | `frontend/src/plugins/<plugin>/` | Kinds of desk item: editor, icon, toolbar button, menu actions, labels, what the AI reads, paste handling |
| Backend | `backend/src/ideaboard_core/plugins/<plugin>.py` | Validation of those items (pydantic models), and **tools**: actions available to the in-app AI and to outside agents over MCP |

The example plugin **Pros & cons** (`frontend/src/plugins/proscons/`, `backend/src/ideaboard_core/plugins/proscons.py`) shows the whole thing in about 150 lines.
A larger one, **Sketch** (`frontend/src/plugins/sketch/`, `backend/src/ideaboard_core/plugins/sketch.py`), is a drawing canvas for simple diagrams: it stores shapes rather than a picture, validates them with a discriminated union, gives the AI the words on the drawing plus shape counts (`details`), and makes its own rolled-up thumbnail.

---

## Adding a widget (frontend)

1. Create `frontend/src/plugins/<name>/` with three files:
   - `types.ts`: the item type, added to `DeskItemKinds` so the rest of the app knows it:
     ```ts
     import type { DeskItemBase } from '../../lib/types';
     export type PollItem = DeskItemBase & { kind: 'poll'; question: string; options: string[] };
     declare module '../../lib/types' {
       interface DeskItemKinds { poll: PollItem }
     }
     ```
   - `PollBody.tsx`: the editor shown inside the item, `({ item, onChange }: ItemBodyProps<'poll'>)`.
   - `index.ts`: the definition and the plugin:
     ```ts
     const poll: KindDefinition<'poll'> = {
       kind: 'poll', name: 'Poll', handleLabel: 'Poll', icon: PollIcon, width: 360,
       summary: (i) => i.question,                       // label: "Poll: <question>"
       toText: (i) => [i.question, ...i.options].join('\n'), // what the AI reads
       estimateHeight: (i) => 120 + i.options.length * 40,
       layoutOrder: 36, Body: PollBody,
       create: () => ({ kind: 'poll', question: '', options: ['', ''] }),
       toolbar: { label: 'Add poll', order: 46 },
     };
     export const pollPlugin: Plugin = { id: 'acme.poll', name: 'Polls', version: '1.0.0', kinds: [poll] };
     ```
2. List it in `frontend/src/plugins/index.ts`.

That is all. The toolbar button, desk frame, ⋯ menu, desk folders, tidy layout, accessible labels, item analysis and the Home assistant all pick the new kind up from its definition.

Optional parts of a definition: `frame` (background, card or flat, width), `menuActions` (extra ⋯ entries), and `fromPaste` (claim pasted text, e.g. a URL pattern, with a priority).

**Rolling up.** Any item can be rolled up to a slim strip showing its kind, its summary and its **essentials**: a few short facts the kind chooses, such as `essentials: (i) => [`${i.options.length} options`]`. Return what someone needs to recognize the item and see its state at a glance (progress, next due date, counts); the summary is already shown. `thumbnail` adds a small picture (it also opens larger on hover). Set `collapsible: false` for kinds that are already compact.

**Resizing.** People can drag any item's right edge (or focus it and use the arrow keys) to change its width; it is saved as the item's `width`, and `widthOf(item)` returns it. A kind's `width` is only the starting width, so bodies should fill the space they are given. Set `resizable: false` for kinds with a fixed width (desk folders). Without `essentials`, a rolled-up item shows its summary only.

Rules: plugins follow the same UI rules as the core (tokens, keyboard access, labels, loading/empty/error states). A plugin keeps its own tokens in its folder.

## Adding validation and tools (backend)

```python
class Poll(ItemModel):                       # extra fields are rejected
    kind: Literal["poll"]
    question: str = Field(default="", max_length=300)
    options: list[str] = Field(default_factory=list, max_length=20)

class VoteSummaryInput(BaseModel):
    idea_id: str

def _vote_summary(ctx: ToolContext, args: VoteSummaryInput) -> dict:
    items = ctx.repo.list_items(ctx.principal.user_id, args.idea_id)   # only what this person may see
    return {"polls": [i for i in items if i["kind"] == "poll"]}

def poll_plugin() -> Plugin:
    return Plugin(
        id="acme.poll", name="Polls", version="1.0.0",
        kinds=[KindSpec("poll", Poll, text_fields=("question", "options"))],
        tools=[ToolSpec("poll_summary", "Summarize polls", "Lists the polls on an idea.", VoteSummaryInput, _vote_summary)],
    )
```

List it in `default_registry()` in `plugins/registry.py`.

`KindSpec` also takes an optional `details(item) -> dict`: facts the text leaves out (counts, states), which `get_idea` returns to the AI with the item. Sketch uses it for its shape counts.

- **Validation:** every stored item is validated against its kind's model. Platform fields (position, author, review state) are handled by the platform, never by plugins.
- **Tools** have an access level: `read`, or `suggest` (adds pending items a person keeps or discards). There is no direct-write level, matching decision D3 in [MVP_PLAN.md](MVP_PLAN.md).
- **Data access** goes through the `Repository` interface. Every call is scoped to the calling person, so a tool cannot reach another person's ideas. Someone else's idea looks exactly like a missing one.

---

## MCP: two directions

> **Status:** not an MVP priority (decision D8). The design below is kept so the plugin and data choices made now leave room for it.

### 1. Agents use Ideaboard (Ideaboard as an MCP server)

`ideaboard_core/mcp.py` implements the Model Context Protocol over JSON-RPC 2.0 (Streamable HTTP, stateless).
**Its tools are exactly the plugins' tools**, so a plugin that adds a tool adds it to MCP as well. The in-app assistant (Claude on Bedrock, `ideaboard_core/assistant.py`) uses the same tools, currently the `read` ones.

| Tool | Access | What it does |
|---|---|---|
| `list_ideas` | read | The ideas the person can see, with tags and item counts |
| `get_idea` | read | One idea and the text of each item on its desk |
| `list_item_kinds` | read | JSON schema of every kind, so an agent can build valid suggestions |
| `suggest_item` | suggest | Adds an item as a pending suggestion; the person keeps or discards it |

- **Protocol:** `initialize` (version negotiation; the server's name is the product name), `ping`, `tools/list` (with read-only hints), and `tools/call`.
- **Errors:** bad arguments and missing ideas are returned as tool errors the agent can read. Unexpected failures are logged and reported without details.
- **Where it runs:** the `mcp` Lambda (`backend/functions/mcp/app.py`) answers `POST /mcp` behind the same Cognito JWT authorizer as the API.
- **Status:** built and tested, not deployed. The DynamoDB repository it needs now exists (`DeskStore`, M1) and the in-app assistant already uses the same read tools, so going live means wiring `DeskStore` into `backend/functions/mcp/app.py` and adding the route and OAuth pieces below. Until then the Lambda answers data calls with a clear "not connected" error.
- **Still to do for public agents (M7):**
  - OAuth discovery for MCP clients: protected-resource metadata (RFC 9728) pointing at Cognito.
  - Client registration: Cognito has no dynamic client registration, so either pre-registered clients or a small registration endpoint.
  - Per-tool rate limits.

### 2. Ideaboard's AI uses outside skills (Ideaboard as an MCP client)

So that the in-app assistant can draw on other services (a research tool, a CRM, a spreadsheet), an account can connect **MCP servers as skills**. Design, for M4:

- **Settings › Skills** lists the connected servers. Each connection stores the server URL, its OAuth tokens (encrypted with KMS, never sent to the browser) and the tools the account allows.
- **The `ai_worker` Lambda** is an MCP client. When the person asks something, it offers the model Ideaboard's own tools plus the allowed tools from connected skills.
- **Safety:**
  - Results from outside servers are untrusted data, fenced off from instructions.
  - Outside tools can only *read* for the AI. Anything the AI wants to change on a desk still arrives as a suggestion.
  - Every outside call is logged in the idea's Activity.
- **Plugins can ship skills:** a backend plugin can declare a recommended MCP server, which then appears in Settings › Skills for one-click connection.

---

## The product name

The public name is a setting, not code (decision D6):

| Where | Setting |
|---|---|
| Frontend | `VITE_APP_NAME`: default in `frontend/.env`, deployed value from the stack (`scripts/deploy_frontend.sh`) |
| Backend | `APP_NAME` Lambda environment variable, set from the stack |
| Infrastructure | `ideaboard:appName` in `infra/Pulumi.<stage>.yaml`; also used in Cognito's verification email |
| MCP | the server's name in `initialize` |

Internal identifiers (AWS resource names, the `ideaboard_core` package, storage keys, plugin ids like `ideaboard.proscons`) keep the code name `ideaboard`.
Renaming those would recreate cloud resources and need a data migration, and people never see them.
