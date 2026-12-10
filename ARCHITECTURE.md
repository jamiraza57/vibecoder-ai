# Architecture

## Layers

```
CLI (src/index.ts)
   │
   ▼
AgentLoop (src/agent/AgentLoop.ts)
   │            │
   ▼            ▼
ModelProvider   ToolRegistry
(src/providers) (src/tools)
```

- **ModelProvider** is the only interface the agent loop talks to. It has two
  implementations today — `AnthropicProvider` and `GoogleProvider` (Gemini) —
  selected at runtime by `createProviderFromEnv()` (`src/providers/createProvider.ts`)
  from `MODEL_PROVIDER`/`ANTHROPIC_API_KEY`/`GOOGLE_API_KEY`. Adding a third
  provider (OpenAI/local) means implementing the same three methods (`chat`,
  `supportsTools`, `supportsVision`) and adding one branch to that factory —
  the loop and CLI don't change.
- **ToolRegistry** holds `Tool` objects (name, JSON schema, permission level,
  `execute()`). The loop asks the registry for Anthropic-shaped tool
  definitions and, for each `tool_use` block the model returns, looks the tool
  up by name and executes it against a `ToolContext` (workspace root, a
  `confirm()` callback, and a set of pre-approved permission levels).
- **AgentLoop** is a plain state machine: send messages → get a response → if
  it contains tool calls, execute them and feed results back as the next
  user turn → repeat until the model responds with text and no tool calls, a
  loop-protection trip, or the step ceiling. Every step and tool call is
  recorded on the returned `AgentRun`.

## Why no framework/agent-SDK dependency

The loop, tool registry, and provider interface are ~600 lines of plain
TypeScript with a single external dependency (`@anthropic-ai/sdk`). That's
deliberate: the full product this is Phase 1 of needs to swap models,
sandbox tool execution more strictly, and add many more tools without being
constrained by someone else's agent framework's assumptions.

## Status against the original product spec

The original spec (see the task that produced this repo) describes a full
desktop IDE product — Electron shell, Monaco editor, repository indexer,
context engine with compaction, git integration, checkpoints, visual QA,
browser automation, image generation, multi-agent orchestration, MCP/plugin
systems, and packaged installers for three platforms. That is a multi-month
project. This repo is the foundation phases only:

| Phase (from spec) | Status |
|---|---|
| 1. Foundation / project setup | **Done** — this repo (now an npm-workspaces monorepo: packages/core + packages/web) |
| 2. Editor (file explorer, tabs, terminal UI) | **Partial** — a chat-based web UI exists (packages/web) with live tool-activity streaming and an approval flow, but there is no file explorer, code editor, tabs, or embedded terminal view; it's a chat surface, not an IDE workbench |
| 3. Agent (model abstraction, loop, tool registry, fs/terminal tools) | **Done** |
| 4. Context (repository scanner, indexing, project memory) | **Done** — scanner + stack/command detection + git state; no persisted "project memory" across runs yet, and no context compaction (see below) |
| 5. Git integration, checkpoints, revert | **Done** — status/diff/log/branch/checkout/commit tools + a git-backed checkpoint/revert system |
| 6. Verification (dedicated test/build/diagnostics tooling beyond `run_terminal`) | **Done** — structured verify orchestrator with real pass/fail (exit code) + best-effort summary parsing for common test runners |
| 7. Browser tools, preview, screenshots, visual QA | Not started |
| 8. Image generation/editing, asset management | Not started |
| 9. MCP, plugins, multi-agent, local models, model routing | **Partial** — a second real `ModelProvider` (`GoogleProvider`, Gemini) now exists alongside Anthropic, selected via `MODEL_PROVIDER`/env; MCP, plugins, multi-agent orchestration, and local models are still not started |
| 10. Production hardening, packaging, installers | Not started |

### What "Phase 3 done" means concretely

- Agent state machine: `EXECUTING → (tool calls) → EXECUTING → ... → COMPLETED / FAILED`.
  `CANCELLED` and `WAITING_FOR_PERMISSION` states are defined in
  `agent/types.ts` for forward compatibility but the CLI's synchronous
  confirm-prompt currently makes `WAITING_FOR_PERMISSION` a blocking function
  call rather than a distinct externally-observable state — a UI-driven
  version (e.g. a desktop app) would want to actually pause and emit that
  state instead.
- Loop protection: implemented as identical-consecutive-call detection
  (`maxRepeatedIdenticalCalls`), not the more elaborate "repeated-error
  detection" the spec also mentions — that would need to hash/compare error
  content across non-identical calls, which isn't built yet.
- Permission system: three levels are enforced (ask every time / this call is
  pre-approved for the session via `--auto-approve` / declined). There's no
  "always allow, persisted across runs" storage — nothing here persists
  settings between CLI invocations yet, since there's no settings store
  (Phase 1 also doesn't include the SQLite-backed storage layer the spec
  describes in section 60).

### What "Phase 4 done" means concretely

- `buildProjectMap(workspaceRoot)` (src/context/projectIndex.ts) walks the
  workspace respecting a real `.gitignore` (common-subset parser — plain
  names, `*` globs, trailing-slash dir-only entries, leading-slash anchors;
  no negation or `**`) plus always-ignored noise dirs (`node_modules`,
  `.git`, `dist`, build output, etc.), and returns language counts by file
  extension, detected package manager(s) and framework(s) from real manifest
  parsing (package.json, pubspec.yaml, requirements.txt/pyproject.toml,
  composer.json), known test/build/lint commands with their source, entry
  points, test directories, the largest top-level directories, and read-only
  git state (branch, dirty flag + changed-file count, last commit subject).
- `vibecoder index --workspace <path>` prints this without calling any
  model — useful on its own, and it's what `vibecoder run` calls first to
  prepend a project summary to the agent's system prompt (see
  `AgentLoop`'s `projectContext` option), so the agent starts each run
  already knowing the stack and test/build commands instead of discovering
  them via tool calls every time.
- Framework/dependency detection is manifest-based pattern matching (specific
  dependency names → specific frameworks), not a general-purpose static
  analyzer — it will miss unusual or nonstandard project layouts, and it
  only recognizes the ecosystems explicitly coded in `src/context/detect.ts`
  (Node/npm-yarn-pnpm, Flutter/Dart, Python/pip, PHP/Composer).
- What's still missing from the original "Context Engine" spec (section 14):
  no symbol/import graph, no per-file relevance ranking against the current
  task, and no context compaction (section 15) — a very long run still
  accumulates full message history for its duration. Both are real
  follow-on work, not implemented here.

### What "Phase 5 done" means concretely

- Six real git tools, all built on a shell-free `execGit` wrapper (argv
  arrays via `spawnSync`, no string interpolation — unlike `run_terminal`,
  there's no command-injection surface here at all): `git_status`,
  `git_diff`, `git_log`, `git_branch` (list only), `git_checkout`,
  `git_commit`.
- `git_checkout` enforces the spec's "never destroy existing uncommitted
  work" rule directly: it runs `git status --porcelain` first and refuses
  to switch branches at all if the tree is dirty, rather than trying to be
  clever about what's safe to carry over.
- `git_commit` never amends or force-anything; it stages either specific
  paths or everything (`git add -A`) and fails cleanly (not silently) if
  there's nothing staged after that.
- Checkpoint system (`src/git/checkpoint.ts`): `createCheckpoint` snapshots
  the full working tree + index (including untracked files) as a git commit
  object via `git stash create`, then points a ref under
  `refs/vibecoder/checkpoints/<timestamp>-<label>` at it with `update-ref` —
  deliberately never `git stash push`, so creating a checkpoint cannot
  itself alter the working tree, the index, or HEAD. `revertToCheckpoint`
  applies it back with `git stash apply` (merges rather than force-resets,
  so it can conflict if things have moved on further — surfaced as a failed
  result, not swallowed). `vibecoder checkpoint create/list/revert` exposes
  this from the CLI, and `vibecoder run --checkpoint` snapshots
  automatically before a run starts.
- These are not exposed to the model as agent tools in this phase —
  checkpointing is operator-controlled (via the CLI flag/commands) rather
  than something the agent decides to do mid-task. That's a deliberate scope
  cut, not an oversight: giving the agent its own checkpoint/revert tool
  calls is reasonable future work but adds a decision surface (when should
  the agent checkpoint? revert on its own initiative?) that's safer to
  design deliberately than to add as a rushed extra tool here.
- `git_branch` is list-only; branch creation happens through
  `git_checkout`'s `create` flag and there is no branch-deletion tool at all
  yet, matching the spec's "never destroy history automatically" posture
  (deletion, if added, should get the same explicit-confirmation treatment
  as `delete_file`).

### What "Phase 6 done" means concretely

- `runVerification(workspaceRoot, projectMap, opts)` (src/verify/verify.ts)
  runs every command the repository index already detected for
  test/build/lint and reports, per command: exit-code-based pass/fail
  (never inferred from output text), duration, a best-effort summary line
  (regex heuristics for Jest/Mocha/pytest/Flutter/Go — see
  src/verify/summarize.ts), and on failure, the last ~3000 chars of
  stderr/stdout.
- vibecoder verify --workspace <path> runs this standalone with no model
  call — a real "quality gate" check you can run any time.
- vibecoder run --verify runs it after the agent loop finishes and reports
  the real outcome regardless of what the agent's own final message
  claimed — this is a structural enforcement of spec section 76 ("No Fake
  Success"), not just a system-prompt instruction the model could ignore.
  If verification fails, the CLI exits non-zero and prints an explicit
  warning not to treat the run as a verified success.
- What's still missing: this is command-level verification (did npm test
  exit 0), not per-test-case structured results — there's no unified
  "N tests, M failed, which ones" data model across frameworks, only the
  regex-summarized text. A real structured parser (e.g. JUnit XML, Jest
  --json) per framework is meaningfully more work and isn't done here.
  There's also no build/diagnostics parser (e.g. turning tsc/eslint output
  into structured file:line:message diagnostics) — output is surfaced as
  text, not parsed into a diagnostics list.

### What the web chat UI (packages/web) actually is

- A real Next.js 14 App Router app: a chat page (app/page.tsx) that POSTs to
  app/api/chat/route.ts, which runs the exact same AgentLoop /
  buildDefaultRegistry / AnthropicProvider from packages/core — no separate
  reimplementation, no mocked responses.
- Multi-turn conversation: AgentLoop.run now accepts initialMessages and
  returns finalMessages; the web app keeps a process-local in-memory
  session (lib/sessionStore.ts) keyed by a browser-generated session id, so
  each new chat message continues the same conversation instead of
  starting the agent fresh every time. This is a real behavior change to
  AgentLoop itself (also used by, and tested via, the CLI path) — not
  something bolted on only in the web layer.
- Streaming: /api/chat returns a newline-delimited-JSON stream (not SSE,
  not polling) built on a plain ReadableStream; the browser reads it with
  response.body.getReader() and renders tool calls/results as they happen,
  matching the CLI's activity-log feel in the browser.
- Approval flow for destructive actions: since a web request can't block on
  a terminal prompt the way the CLI's confirmOnTerminal does, ctx.confirm
  in the web path resolves a Promise registered in lib/confirmRegistry.ts;
  the server emits a confirm_request event over the same open stream, the
  browser shows Approve/Deny buttons, and posting to /api/confirm resolves
  that pending promise — which un-blocks the already-running
  AgentLoop.run call. This is a real async bridge, not a fake
  "always approve" shortcut.
- Security posture — read this before running it anywhere but your own
  machine: this app has no authentication, no per-user isolation, and the
  workspace path is whatever the browser sends. Anyone who can reach the
  page can point the agent at any directory the server process can access
  and have it run shell commands there. It is built and intended as a
  local development tool (npm run dev, visited from localhost) — do not
  deploy it to a public URL without adding real authentication and
  narrowing what workspace paths are permitted. The UI shows a standing
  warning banner for this reason; that banner is a reminder, not a
  security control.
- What's not done: no persistence across server restarts (session store is
  an in-memory Map, documented as such in lib/sessionStore.ts), no
  multi-instance/serverless support (same reason), no way to browse/pick a
  workspace directory from the UI (you type an absolute path), no file
  viewer/diff viewer in the UI (tool results are just text in the activity
  log), and route-handler-level tests aren't set up — only the two
  framework-agnostic modules (confirmRegistry, sessionStore) have real
  unit tests (10 of them); /api/chat and /api/confirm are verified by
  manual smoke testing (see below), not automated tests.
- Manual verification performed: built the app for real (next build, types
  pass in strict mode across the client/server/shared boundary), started
  the built server, and hit /api/chat with curl — it made an actual HTTPS
  call to Anthropic's API (confirmed by getting a real 401 invalid x-api-key
  back from a dummy key) and correctly streamed that failure back as a
  run_complete/FAILED NDJSON event; also verified /api/chat's 400 on
  missing fields and /api/confirm's 400/404 paths. Not verified: an actual
  successful agent run end-to-end with a real API key, since none is
  available in the environment this was built in — do that first before
  relying on it.

### Known limitations to flag honestly

- `run_terminal`'s risk classifier is regex-based heuristics, not a sandbox.
  It reduces accidental destructive actions; it is not a security boundary
  against an adversarial or compromised model output. Don't run this against
  untrusted tasks with `--auto-approve DESTRUCTIVE`.
- No context compaction: long tasks accumulate the full message history in
  memory for the run's duration. For very long-running tasks this will hit
  the model's context window before it hits `maxSteps`. Compaction (spec
  section 15) is not implemented.
- No repository indexing/project map (spec sections 13–14): the agent only
  knows what it reads via tools during the run; there's no upfront "here's
  the architecture of this repo" context injection.
- Live end-to-end testing against the real Anthropic API was not performed in
  the environment this repo was built in (no API key available there). The
  automated test suite (95 tests in packages/core, 10 in packages/web) covers
  every piece of logic that doesn't require a live model call (path safety,
  command classification, edit semantics, delete confirmation, registry
  behavior, and the full loop's control flow via a scripted fake provider).
  Verify the live path with your own key before relying on it:
  `vibecoder run --workspace <dir> "<simple task>"`.
- `GoogleProvider` (Gemini) was built against Google's current
  `generateContent` REST docs (not the newer, differently-shaped
  "Interactions API" that some Gemini docs pages now describe) and has 19
  passing unit tests for request/response translation in both directions —
  but, same as above, no live call to `generativelanguage.googleapis.com`
  was made from the environment this was built in: it has no outbound
  network access to that host (allowlisted hosts only). The first real
  network test happens wherever you actually run this. It surfaced one real
  issue immediately: the model id you set `GOOGLE_MODEL` to can go stale —
  Google retires Gemini model ids over time, and `GoogleProvider` has no
  fallback or auto-detection, by design (same reasoning as `AnthropicProvider`:
  no hardcoded default, since a stale hardcoded one is worse than a loud
  config error). A retired model returns a 404 whose message names its
  replacement — that's authoritative; check it before guessing from a docs
  page, whose code samples use rotating placeholder names (`gemini-4-argon`,
  `gemini-4-hydrogen`, etc.) that are not meant to be copied literally.
  Separately, Google's own `generateContent` reference page is now titled
  "(Legacy)" with a "Migrate to Interactions API" link in its nav (seen as
  of a Nov 2026 doc snapshot) — the endpoint still works for a valid model
  id, so this isn't an immediate break, but a future migration to the
  Interactions API is a real possibility, not implemented here. Also
  confirmed live: Gemini returns a 503 ("this model is currently
  experiencing high demand") under load, and a 429 when rate-limited —
  both transient, not configuration errors. `GoogleProvider.chat()` retries
  both automatically (exponential backoff with jitter, 4 retries by
  default, every value configurable via constructor options and injectable
  for tests) and only gives up and throws after exhausting retries; any
  other status (a 404 for a retired model, a 400 for a bad request, etc.)
  fails immediately with no retry, since retrying a non-transient error
  just delays a bug report. `AnthropicProvider` has no equivalent retry
  logic yet — this exists only on the Gemini side, added in response to a
  real 503 hit during live testing, not pre-emptively. Live testing
  with `gemini-3.5-flash` (a thinking model) also surfaced a real bug in this
  provider: thinking models attach an opaque `thoughtSignature` to a
  `functionCall` part, and Gemini answers 400 ("Function call ... is missing a
  thought_signature") if the next request's history doesn't return it
  unchanged in the same part. It is now captured in `fromGeminiResponse`,
  carried as an optional `thoughtSignature` field on the shared `TextBlock`/
  `ToolUseBlock` types (ignored by Anthropic), and written back by
  `toGeminiContents`. Only the first of a parallel batch carries one, and
  none is ever invented. Covered by unit tests, including a full round trip.
  One other
  Gemini-specific quirk worth knowing: unlike Anthropic, Gemini's `functionCall` parts carry
  no call id, only a function name — `GoogleProvider` invents a synthetic id
  per call and resolves a `tool_result` back to a function name by scanning
  conversation history, so this is transparent to everything above the
  `ModelProvider` interface, but if the same tool is called twice in one
  turn, name-based (not id-based) matching is a theoretically weaker
  guarantee than Anthropic's id-based matching — not observed to cause a
  problem in testing, but noted here rather than left silent.
