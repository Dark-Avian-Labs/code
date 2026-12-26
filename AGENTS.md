# DAL Code

This fork builds two artifacts. A Windows x64 desktop installer, and a Linux x86_64 CLI archive that runs the server with no Node installed on the host. The web UI is inside both. Mobile, marketing, and the T3 Connect relay stay in the tree so upstream cherry-picks still apply. Do not build them.

Origin is Forgejo at `git.darkavianlabs.com/Dark-Avian-Labs/code`. CI lives in `.forgejo/workflows`. Pull requests run format, lint, typecheck, and the server, web, desktop, and package tests. A release is a manual dispatch of `release.yml` on the `build-t3` runner. It publishes one Forgejo release containing the Linux archive and the Windows installer.

## Permanent Fork Features

Keep these fork features, design changes, and bugfixes across upstream merges. Inspect a commit with `git show <hash>`.

### Config changes

- PR #4: Master Machine Config Setting (`50949e45a3`, `e7dc7614c3`)
- PR #14: Antigravity "Use AI Credits" Setting (`0878ac35ab`)
- PR #13: Cursor Cloud Agent Setup (`cf35f8002e`)

### Features

- PR #8: Popout preview window retains controls (`a6aa72da5b`)
- PR #14: Heatmap (`39d24cb8af`)
- PR #17, #20: Code Kitty (`a620f91a33`, `510c0acec9`)

### Rebranding and design

- PR #7, #20, #22: Use 2 SVG Logos to create all the branding icons and logos (`812b95a51c`, `1eb7f16f4d`, `983e757793`, `8565c15212`, `77129ab137`)
- PR #22: Change notification number to white circle (`d343957873`)
- PR #15: Chat UI redesign (`df7074b438`, `3f053d34ed`)
- PR #18: DAL Rebrand (`addc62ee0c`, `d939e614ac`, `f796549b73`, `cee4ddd4f6`)
- PR #19: Point URLs to DAL/code (`cb47750548`)

### Bugfixes (may be added upstream later)

- PR #16: Stop Hover from stealing enter when adding new Project (`ea2e852c2a`)
- PR #12: Quota Warnings from background agents marked runs complete (`ec1895a954`, `5ce5f66eaf`)
- Cursor usageAccess flag was ignored (`8483db7ccb`). No Forgejo PR. The v0.1.18 merge restored it in `de7a0208f9`.

## Terminology

- **you** = the agent reading this file. **user** = the person driving this fork. **agent** = a coding agent running inside DAL Code.
- Domain terms live in [00_glossary.md](docs/internals/00_glossary.md).

## The three ways to hurt yourself

1. **Killing by pattern.** Never `pkill -f`, `pgrep | kill`, or `kill` a PID you found by matching a name, path, or worktree string. Your own agent process has this worktree's path in its argv, and this machine runs several other dev servers at once. Kill only a PID you captured at spawn, or the owner of your port from `ss -H -ltnp` after confirming `/proc/<pid>/cwd` is your worktree.
2. **Writing to the live install.** `~/.t3/userdata` is the live DAL Code database. Reading or copying from it is fine. Never start a server against it, never open it read-write, never clean it up.
3. **Baking in origins.** Never set `VITE_HTTP_URL` or `VITE_WS_URL` for dev. Dev is single-origin and Vite proxies `/api`, `/ws`, `/oauth`, and `/.well-known`. Setting them bakes localhost into the bundle and breaks every remote browser.

## Where code lives

- `apps/server` is the WebSocket server and the `t3` CLI. Read [02_effect-services.md](docs/internals/02_effect-services.md).
- `apps/web` is the React UI. `apps/desktop` is the Electron shell around that UI and the server.
- `packages/contracts` holds the wire contracts. `packages/shared` and `packages/client-runtime` hold shared runtime code.
- `.repos/` is a vendored read-only reference. Never edit or import from it.

Read the matching page under [docs/internals](docs/internals) before changing that area.

## Dev servers

See [00_development.md](docs/operations/00_development.md).

- Wait while `.t3/setup-running` names a live PID. Do not run `vp i` concurrently. If no `.t3/setup-*` marker exists, run `vp i` yourself.
- Start dev servers from your own shell so they exit with your session. Stop them with your harness's own stop. `vp` does not forward SIGTERM to child Vite or server processes.
- Test data is a copy of `statev2.sqlite`, never a symlink, and never `state.sqlite`.

## Verifying

- `vp run check` formats, lints, and typechecks. Plain `vp lint` and `vp check` miss the Effect rules.
- Iterate with `vp test run <files>`. Add `-t "<name>"` for a large file.
- Before a push, `vp run check:changed` is enough. Do not run the whole test suite unless asked.
- User-visible web or desktop changes need one pass in a real client. Use the `test-t3-app` skill.

## Taste

- Complexity belongs at the adapter boundary. Orchestration stays pure. UI stays dumb.
- Server features are Effect services using `Effect.fn("Service.operation")` with thin transport handlers.
- Client mutations go through the RPC command helpers. The server stays authoritative.
- Inferred types over annotations.
- Default to no comment. Write one only for a constraint the code cannot show.
- React effects are only for synchronizing with external systems.
- No continuously repainting animations.
