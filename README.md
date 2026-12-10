# VibeCoder AI

An autonomous coding agent: a real model-provider abstraction, a permissioned
tool system (filesystem + terminal + git), an agent loop that plans, calls
tools, observes results, and iterates against a real project directory — plus
a chat-based web UI and a CLI on top of the same core.

This is an npm-workspaces monorepo:

```
packages/
  core/   The agent engine + CLI (`vibecoder`). Framework-agnostic, publishable on its own.
  web/    A Next.js chat UI that talks to the same engine, with live tool-activity
          streaming and an approve/deny flow for destructive actions.
```

This is **Phases 1, 3–6 (+ a chat UI) of a larger product spec** (see
`ARCHITECTURE.md` for the full roadmap and what's *not* built yet — there is
no desktop IDE shell, no image generation, no browser automation, no
multi-agent orchestration). What's here is real and tested, not a mock.

## What actually works right now

**Core engine (`packages/core`):**
- Two real `ModelProvider` implementations, selected via `MODEL_PROVIDER`
  (or inferred automatically when only one provider's API key is set):
  - `AnthropicProvider` — real `messages.create` calls with tool-use, via
    `@anthropic-ai/sdk`.
  - `GoogleProvider` — real Gemini `generateContent` calls with tool-use
    (`functionDeclarations`/`functionCall`/`functionResponse`), via a direct
    `fetch` call to `generativelanguage.googleapis.com` (no SDK dependency;
    the request/response shape was confirmed against Google's current REST
    docs, not written from memory). Gemini doesn't attach an id to a
    function call the way Anthropic does, so this provider invents one
    (`gemini_call_N`) and resolves it back to a function name from
    conversation history when sending results back — everything above the
    `ModelProvider` interface (the agent loop, tools, CLI, web UI) is
    unaware of the difference.
  - **Live verification:** the translation logic has unit tests with no
    network involved, and the full agent loop has also been run once against
    the real Gemini API (`gemini-3.5-flash`) on a small task (read a file,
    write an uppercased copy): 5 tool-call round trips, `COMPLETED`, correct
    file on disk. That is one small run, not broad coverage — larger tasks,
    parallel tool calls and other models are untested. The build sandbox
    itself has no outbound access to Google's API, so live runs happen on
    your machine. Running it surfaced three real issues, all now handled: a
    retired `GOOGLE_MODEL` fails fast with a 404 naming its replacement (no
    silent fallback — fix the env var); transient 429/503 ("high demand")
    are retried with exponential backoff; and thinking models' opaque
    `thoughtSignature` is round-tripped (without it Gemini answers 400).
- Thirteen real tools: `read_file`, `write_file`, `edit_file`, `delete_file`,
  `list_directory`, `search_text`, `run_terminal`, `git_status`, `git_diff`,
  `git_log`, `git_branch`, `git_checkout`, `git_commit` — each permissioned
  (`READ`/`WRITE`/`EXECUTE`/`DESTRUCTIVE`), path-jailed to the workspace
  root, with protected-file patterns (`.env`, SSH keys, credentials, etc.)
  blocked unless explicitly overridden. `run_terminal` classifies every
  command as `SAFE`/`MODIFYING`/`DANGEROUS` and prompts for confirmation
  accordingly; the git tools run through a shell-free argv wrapper with no
  injection surface, and `git_checkout` refuses to switch branches over
  uncommitted changes.
- A real agent loop (`AgentLoop`): plan → tool call → observe → repeat, with
  loop protection, a max-steps ceiling, and **multi-turn conversation
  support** (`initialMessages` in, `finalMessages` out) so a conversation
  can continue across multiple calls instead of resetting each time.
- A repository index (`context/`): gitignore-aware scanner, real manifest
  parsing (Node, Flutter/Dart, Python, PHP/Laravel) for language/framework/
  package manager/commands, entry points, test directories, and read-only
  git state — fed into the agent's system prompt automatically.
- A git-backed checkpoint system (`git/checkpoint.ts`): snapshots the full
  working tree + index without touching them, so a bad run can be reverted.
- Real verification (`verify/`): actually runs the project's own detected
  test/build/lint commands and reports pass/fail by exit code — never by
  trusting the agent's own claim.
- A CLI (`vibecoder run|index|verify|checkpoint`) you can run today against
  any real directory on disk.
- 106 passing tests (`npm run test:core`).

**Web chat UI (`packages/web`), branded "Jami.ai":**
- A redesigned sidebar + chat layout (brand mark, settings, new-chat in a
  collapsible sidebar; a centered message column; a pill-shaped composer),
  a distinct violet/fuchsia/cyan "aurora" gradient theme, and small CSS
  animations (message entrance, a pulsing "thinking" indicator, an
  animated gradient on the brand mark and send button) — presentation
  layer only, no change to how the agent/tools/API routes work.
- A Next.js 14 chat page that streams the same agent's tool activity live
  (newline-delimited JSON over a plain `ReadableStream`, not polling).
- Multi-turn conversation, backed by the core engine's new
  `initialMessages`/`finalMessages` support.
- A real approve/deny flow for destructive actions: the server pauses the
  agent loop mid-tool-call and waits for the browser to answer, exactly
  mirroring the CLI's terminal confirmation but over HTTP.
- 10 passing tests for the framework-agnostic session/confirmation logic
  (`npm run test:web`); the API routes themselves were verified by real
  manual smoke testing (see `ARCHITECTURE.md`), not automated tests yet.
- **⚠️ Local development tool only.** No authentication, no sandboxing
  beyond what the core engine already does. Do not deploy this to a public
  URL — see the Security notes section below and `ARCHITECTURE.md`.

## What is not built (see ARCHITECTURE.md)

A desktop IDE shell (file explorer/editor/tabs), context compaction, image
generation, browser automation/visual QA, multi-agent orchestration, MCP
integration, a plugin system, packaging/installers, and (in the web UI) any
persistence beyond a single server process, auth, or a file/diff viewer.
These are documented as pending work, not implemented and disguised as
working.

## Setup

```bash
npm install                       # installs both packages (npm workspaces)
cp packages/core/.env.example packages/core/.env
# edit packages/core/.env: either
#   set ANTHROPIC_API_KEY and ANTHROPIC_MODEL, or
#   set GOOGLE_API_KEY and GOOGLE_MODEL (free tier: https://aistudio.google.com/apikey)
# set MODEL_PROVIDER only if you set both and want to pick one explicitly
# (this repo never hardcodes a default model id — check the provider's current model list)
npm run build:core
```

## Run the CLI

```bash
node packages/core/dist/src/index.js index --workspace ./some-project
```

Prints the project map with no model call. To actually run the agent:

```bash
node packages/core/dist/src/index.js run --workspace ./some-project \
  "Explain what this project does."
```

Or after `npm link` inside `packages/core` (installs the `vibecoder` bin):

```bash
vibecoder run --workspace ./some-project --max-steps 20 \
  "Find why the login API fails and fix it. Run the tests."

# pre-approve a permission level for the whole run (use with care)
vibecoder run --workspace . --auto-approve EXECUTE "Run the test suite."

# snapshot first, so a bad run can be undone
vibecoder run --workspace . --checkpoint "Refactor the auth module."
vibecoder checkpoint list --workspace .
vibecoder checkpoint revert --workspace . refs/vibecoder/checkpoints/<ref>

# actually verify the agent's work instead of trusting its final message
vibecoder run --workspace . --verify "Fix the failing login test."
vibecoder verify --workspace .   # or standalone, any time
```

## Run the web chat UI

```bash
cp packages/web/.env.example packages/web/.env.local
# edit packages/web/.env.local the same way as packages/core/.env above
npm run dev     # builds core, then starts Next.js at http://localhost:3000
```

Open `http://localhost:3000`, set a workspace path in the top bar (an
absolute path on the machine running the server), and chat. Visit only from
`localhost` — see the security note above.

## Test

```bash
npm test          # everything: core (106 tests) + web (10 tests)
npm run test:core
npm run test:web
```

`test:core` runs `tsc` then Node's built-in test runner against the compiled
output. `test:web` compiles just the framework-agnostic `lib/` modules the
same way (Next.js route handlers aren't unit-tested yet — see
ARCHITECTURE.md).

## Project layout

```
packages/core/src/
  providers/       ModelProvider interface + AnthropicProvider + GoogleProvider + createProvider (env-based selection)
  tools/           Tool interface, registry, path safety, fs/terminal/git tools
  agent/           AgentLoop (now multi-turn) + run/step/event types
  context/         Repository index: gitignore-aware walker, stack/command
                   detection, git state, project-map formatting
  git/             Shell-free git wrapper + checkpoint/revert system
  verify/          Real test/build/lint verification (exit-code based) +
                   best-effort summary parsing
  utils/           CLI confirmation prompt, activity logger
  index.ts         CLI entry point (`run`, `index`, `verify`, `checkpoint`)
  lib.ts           Library entry point for embedding (used by packages/web)
packages/core/test/  node:test suites (106 tests)

packages/web/
  app/             Next.js App Router: chat page + api/chat, api/confirm routes
  components/      ActivityLog, ConfirmBanner, SettingsBar, Composer
  lib/             sessionStore (in-memory conversations), confirmRegistry
                   (async bridge for approve/deny), wire protocol types
  test/            node:test suites for lib/ (10 tests)
```

## Security notes

- All filesystem tools resolve paths through `resolveSafePath`, which
  refuses anything outside the workspace root and refuses known sensitive
  filename patterns unless explicitly overridden.
- `run_terminal` output is passed through `redactSecrets` before being
  returned to the model or logged, to reduce the chance of an API key or
  private key ending up in context.
- The git tools run via argv arrays (`spawnSync`), never a shell string —
  no command-injection surface there, unlike `run_terminal`'s necessarily
  shell-based execution.
- Nothing in this repo stores or transmits credentials on your behalf
  beyond the API key you provide via environment variable to talk to
  Anthropic.
- **The web UI has no authentication or per-user isolation.** It trusts
  whatever workspace path the browser sends and lets the agent run shell
  commands there. Treat it like you'd treat a local dev server with a
  debugger attached — fine on `localhost`, not something to put behind a
  public URL without adding real auth first.
