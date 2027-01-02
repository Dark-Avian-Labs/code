# DAL Code

This fork builds two artifacts. A Windows x64 desktop installer, and a Linux x86_64 CLI archive that runs the server with no Node installed on the host. The web UI is inside both. Mobile, marketing, and the T3 Connect relay stay in the tree so upstream cherry-picks still apply. Do not build them.

Origin is Forgejo at `git.darkavianlabs.com/Dark-Avian-Labs/code`. CI lives in `.forgejo/workflows`. Pull requests run format, lint, typecheck, and the server, web, desktop, and package tests. A release is a manual dispatch of `release.yml` on the `build-t3` runner. It publishes one Forgejo release containing the Linux archive and the Windows installer.

## Permanent Fork Features

Keep these fork features, design changes, and bugfixes across upstream merges. Inspect a commit with `git show <hash>`.

### Config changes

- PR #4: Master Machine Config Setting (`50949e45a3`, `e7dc7614c3`). Keep `msg("settings master inherit copy new machine")` in `apps/web/src/components/settings/settingsSearch.ts`, keep `<SettingsMasterRow>` inside the `Environments` section of `ConnectionsSettings.tsx`, keep the settings master lines in `docs/internals/01_architecture.md` and `docs/user/project-settings.md`, and add any new host-only `ServerSettings` fields (such as `telemetryTier`, `telemetryTierUpdatedAt`) to `SKIP_SETTING_KEYS` in `packages/shared/src/masterSettingsInherit.ts`.
- PR #14: Antigravity "Use AI Credits" Setting (`0878ac35ab`). Wired across `packages/contracts/src/settings.ts`, `packages/client-runtime/src/providerSettingsForm.ts`, `apps/server/src/provider/antigravityAuthSupport.ts`, and `apps/server/src/provider/Drivers/AntigravityDriver.ts` (`prepareSpawn`).
- PR #13: Cursor Cloud Agent Setup (`cf35f8002e`). Keep `.cursor/environment.json`, `.cursor/install.sh`, and `.cursor/start.sh`.
- PR #29: Per-bar usage limit colors without initials badge (`6ab0aa9948`). Keep `usageColors` separate from `accentColor` across `packages/contracts/src/{providerInstance,providerUsageLimits,server}.ts`, `packages/shared/src/{usageLimits,masterSettingsInherit}.ts`, `packages/client-runtime/src/{providerInstanceSaves,providerInstanceSettings}.ts`, `apps/server/src/provider/{ProviderInstanceRegistry,ProviderRegistry}.ts`, and web pickers/displays (`ProviderInstanceDetail.tsx`, `ProviderAccentColorPicker.tsx`, `UsageLimits.tsx`, `UsageLimitsPooled.tsx`, `ComposerUsageLimits.tsx`, and `apps/web/src/fork/{UsageLimitsHover,usageHoverRows}.tsx`).
- PR #31: Optional Windows 11 window backdrop materials (`8273c90c8c`). Keep the opt-in `Off` / `Mica` / `Mica Alt` / `Acrylic` setting for Windows 11 22H2+ across `apps/desktop/src/window/{DesktopWindow,windowMaterialSupport}.ts`, `apps/desktop/src/ipc/methods/clientSettings.ts`, `apps/desktop/src/preload.ts`, `packages/contracts/src/{ipc,settings}.ts`, `apps/web/src/{appInit.tsx,hooks/useTheme.ts,index.css}` (`html[data-window-material]` scoped translucent chrome), and `AppearanceSettingsPanel.tsx`.

### Features

- PR #8, #26: Popout preview window retains controls (`a6aa72da5b`, `f10dcdd17f`). In `apps/desktop/src/window/DesktopWindow.ts`, keep `PREVIEW_POPOUT_FRAME_PREFIX` (`"t3-preview-popout:"`) with `640x400` size, `320x220` min size, and `alwaysOnTop: true`, alongside PR #26's custom titlebar (`getWindowTitleBarOptions`, `syncMacosWindowButtons`, `syncWindowAppearance`). In `apps/web/src/browser/ServerBrowserSurface.tsx`, keep error overlays inside the `flex-1` body so they do not cover the titlebar drag region. Keep the `Pop out` bullet in `docs/user/browser.md`.
- PR #14, #31: Heatmap (`39d24cb8af`, `027e853de5`). Keep `apps/web/src/fork/ContributionHeatmap.tsx` and `UsageLimitsHover.tsx` mounted in `SidebarChrome.tsx`. Keep the helper named `apps/web/src/fork/contributionHeatmap.logic.ts` so Windows case-insensitive imports do not resolve it before `ContributionHeatmap.tsx`.
- PR #17, #20, #25, #30: Code Kitty (`a620f91a33`, `510c0acec9`, `8a942188f6`, `5e64b3fd44`). Keep `apps/web/src/fork/CodeKitty.tsx`'s `<SidebarMenuItem>` on `min-w-0 *:max-w-full` to match `SidebarUtilityItem` at narrow sidebar widths, keep `Infinity` iterations in `rest()` in `apps/web/src/fork/kitty.ts` (covered by `kitty.browser.test.ts`), and verify all DOM selectors in `apps/web/src/fork/kitty.ts` still exist in the rendered tree.
- PR #32: Searchable icon/color picker and cleaner subagent panel tabs (`c89eb3ed70`). Keep `apps/web/src/components/settings/{IconBrowser,IconColorPicker,ProjectIconPickerDialog}.tsx`, `apps/web/src/iconColorStore.ts`, `apps/web/src/components/{RightPanelTabs,ThreadGroupDialog}.tsx`, and `apps/web/src/components/chat/{SideThreadPane,SubagentProviderIcon,useSideThreadTabActions}.tsx`.
- PR #33: Delayed Discord webhook notifications (`88e31368e0`). Keep `apps/server/src/notifications/DiscordNotifications.ts` started in `apps/server/src/server.ts`, redacted webhook secret storage in `apps/server/src/settingsSecrets.ts`, `discordNotifications` in `SKIP_SETTING_KEYS` in `packages/shared/src/masterSettingsInherit.ts`, contracts in `packages/contracts/src/{settings,rpc,server,environment,clientRpcPermissions}.ts`, and `<DiscordNotificationSettings />` mounted in `GeneralSettingsPanel` in `SettingsPanels.tsx`.
- PR #35: Fork-only project and thread group icons (`638468cf3d`, `175ca8b40f`). Keep Phosphor duotone controls, recolorable Fluent High Contrast emoji, Devicon, Simple Icons, Lobe Icons and custom uploads in the PR #32 picker and `apps/web/src/lib/{projectIconPacks.tsx,lobeIcons.ts}`. Preserve the `pack` and `upload` variants and server-stored colors in `packages/contracts/src/project.ts`, group icon equality in `packages/contracts/src/orchestrationV2.ts`, and the legacy local shade fallback in `apps/web/src/iconColorStore.ts`. Keep mobile monogram fallbacks for both new variants. Keep the MIT `packageOverrides` for `@iconify-json/devicon`, `@iconify-json/fluent-emoji-high-contrast`, `@iconify-json/ph`, and `@lobehub/icons-static-svg` in `third-party-licenses.config.json` and the workspace manifest test in `scripts/lib/third-party-licenses.test.ts`.

### Rebranding and design

- PR #7, #20, #22: Use 2 SVG Logos to create all the branding icons and logos (`812b95a51c`, `1eb7f16f4d`, `983e757793`, `8565c15212`, `77129ab137`). Keep `...iconOption` on `showConnectingSplash` in `apps/desktop/src/window/DesktopWindow.ts` so Windows and Linux show the DAL Code icon during startup.
- PR #22: Change notification number to white circle (`d343957873`). Keep `bridge ? "white" : "#e5484d"` and `bridge ? "black" : "white"` in `apps/web/src/threadNotifications.ts`.
- PR #15: Chat UI redesign (`df7074b438`, `3f053d34ed`).
  - `selectConversationRows` in `apps/web/src/components/chat/threadSelections.ts` keeps only `user_message` and `user_input_request`. Keep `selectErrorRows` for `errorAlreadyInTimeline` and `selectSecretRequestRows` for `pendingSecretRequests` in `ChatView.tsx` (otherwise pending secret requests are hidden from both the timeline and composer pill, and duplicate error banners never suppress).
  - Keep `PendingSecretRequestForm` mounted with `hidden={isCollapsed}` in `ComposerActivityPill.tsx` so collapsing a docked secret card preserves unsent input.
  - Keep `!embeddedInTray` guards on `@xl/composer-surface:ml-auto` controls and hints in `BranchToolbar.tsx`.
  - Keep `isCompactConfirmationToast` in `apps/web/src/components/ui/toast.logic.ts` excluding error toasts that render a `copyText` button.
- PR #18: DAL Rebrand (`addc62ee0c`, `d939e614ac`, `f796549b73`, `cee4ddd4f6`).
  - Telemetry and legal opt-out: `apps/server/src/telemetry/AnalyticsService.ts` defaults `T3CODE_TELEMETRY_HOST` to `""` and blocks empty or `t3.codes` hosts in both `record` and `postEvents`. Keep `PRIVACY_POLICY_URL = ""` in `apps/web/src/legalLinks.ts`, guard links in `SettingsPanels.tsx` and `TelemetrySettings.tsx`, keep `WelcomePage.tsx` stating DAL Code does not send usage data to T3 Tools, and keep `T3CODE_CLERK_*` and `T3CODE_RELAY_URL` commented out in `.env.example`.
  - Desktop and build metadata: `apps/desktop/src/app/DesktopEnvironment.ts` omits the `(Beta)` suffix from `displayName`. `apps/desktop/src/window/DesktopFrontendPages.ts` leaves `GUIDE` and `TERMS` empty, renders no T3 Tools liability link or text, and `DesktopFrontendPicker.ts` guards non-empty URLs. Keep `maintainer`, `homepage`, and `author` in `scripts/build-desktop-artifact.ts` pointed at DAL / Lutz.
  - Copy and packaging: keep `InstallT3Commands.tsx` warning users off `t3.codes` installers, keep `"This DAL Code home is unavailable"` in desktop app/pool errors, keep `"DAL team"` feedback copy in server, web, and `client-runtime`, and keep `"DAL Code"` in `native/browser-secret/main.c`, `native/hyprland-snap-shot/src/ipc.rs`, `native/kde-snap-shot/src/main.rs`, `packaging/aur/*/PKGBUILD`, `.devcontainer/on-create.sh`, `docs/user/{cli,custom-frontends,faq}.md`, and `docs/operations/02_connect-setup.md`.
- PR #19: Point URLs to DAL/code (`cb47750548`).
- PR #34: Notched two-piece modals and prompt cards (`6eebac6c04`). Keep `apps/web/src/components/ui/notched-surface{,.geometry}.ts(x)`, `--notched-*` tokens and `[data-notched-footer]` styles in `apps/web/src/index.css`, `data-variant` on `Button` in `apps/web/src/components/ui/button.tsx`, `NotchedBackdrop` in `apps/web/src/components/ui/alert-dialog.tsx`, and `NotchedSurface` on docked composer cards (`ComposerActivityPill.tsx`, `SecretRequestCard.tsx`) and pending inline timeline request cards (`HandoffRequestCard.tsx`, `FeedbackRequestCard.tsx`, `LinkRequestCard.tsx`, `McpSignInCard.tsx`, `TimelinePendingApprovalRow.tsx`, `ChildThreadApprovals.tsx`).

### Dot matrix usage and machine load

- PR #36 (`1593487d88`). Keep `LimitDots` in `apps/web/src/components/usage/UsageLimits.tsx` shared by `UsageLimitsPooled.tsx` and `apps/web/src/fork/UsageLimitsHover.tsx`. Active dots use provider or window colors, inactive dots use muted gray at 25% opacity. Preserve per-account segments in `usageHoverRows.ts` and the used/remaining preference. The sidebar hover shows labels and bars only. Keep visible percentages and reset times on the Usage page.
- Keep stacked cost and token dots, orange hover highlighting and the accessible data table in `UsageProviderChart.tsx`. Preserve the five-row CPU, memory and disk gauges in `apps/web/src/components/chat/ThreadDetailsMachineLoad.tsx`, with current percentages, pressure warnings and capacity details in tooltips. Keep `@fontsource-variable/geist-pixel` imported in `apps/web/src/main.tsx` and `--font-pixel` / `--font-pixel--font-variation-settings` (`"ELSH" 40`) in `apps/web/src/index.css`.

### Bugfixes (may be added upstream later)

- PR #36 (`17087bd3ae`). Keep `forceRender` on `CommandDialogBackdrop` in `apps/web/src/components/ui/command.tsx`. Base UI otherwise skips nested backdrops, allowing clicks through to Settings. `AppRouteModal.browser.test.tsx` covers outside clicks and Escape dismissing only the file picker.
- PR #16, #27: Stop Hover from stealing enter when adding new Project (`ea2e852c2a`, `1005c13591`). Keep `keepHighlight={autoHighlightsFirstRow}` on `<CommandPaletteContent>` and live `highlight.getState().value` checks in `handleKeyDown` in `apps/web/src/components/CommandPalette.tsx` (covered by `CommandPalette.composition.browser.test.tsx`).
- PR #12: Quota Warnings from background agents marked runs complete (`ec1895a954`, `5ce5f66eaf`). Keep `deferredReplyFailure` in `packages/provider-acp/src/server/adapter.ts` in parity with the main prompt-settlement `keepsRunningCommands` / `keepsBackgroundWork` path so a wake quota failure does not restart the runtime or fail still-running commands.
- Cursor usageAccess flag was ignored (`8483db7ccb`). No Forgejo PR. The v0.1.18 merge restored it in `de7a0208f9`. Keep `withUsageAccess` wrapping both `readCursorUsageLimits` call sites in `packages/provider-cursor/src/server/driver.ts`.

### Upstream merge checklist

After resolving merge conflicts, run these checks before opening the merge PR:

1. `vp run icons:check`, `node scripts/i18n-check.ts`, and `vp test run scripts/lib/third-party-licenses.test.ts`.
2. Grep for reverted upstream values outside `.repos/`, `apps/mobile*`, and `apps/marketing`: `ingest.t3.codes`, `t3.codes/privacy-policy`, `t3.codes/terms-of-service`, `t3.codes/install`, `"Feedback for the T3 team"`, `"This T3 home is unavailable"`, and `"DAL Code (Beta)"` (excluding intentional migration or installer match lists).
3. Inspect `CommandPalette.tsx` for `keepHighlight={autoHighlightsFirstRow}`, `ChatView.tsx` for `selectErrorRows` and `selectSecretRequestRows`, `DesktopWindow.ts` for `PREVIEW_POPOUT_FRAME_PREFIX` and splash `...iconOption`, and `packages/provider-acp/src/server/adapter.ts` for `deferredReplyFailure` + `keepsRunningCommands`.
4. Confirm `apps/web/src/components/settings/settingsSearch.ts` still matches `"settings master"` and `packages/shared/src/masterSettingsInherit.ts` skips any new host-only `ServerSettings` keys.
5. Verify `DiscordNotifications.layer` in `apps/server/src/server.ts`, `discordNotifications` in `SKIP_SETTING_KEYS`, `html[data-window-material]` in `apps/web/src/index.css`, `NotchedBackdrop` in `alert-dialog.tsx`, and that `apps/web/src/fork/contributionHeatmap.logic.ts` keeps its `.logic.ts` suffix.
6. Run `vp test run apps/server/src/provider/AgentContextBudget.test.ts`. PR #35 raised `mcpToolListJsonBytes` in `apps/server/src/provider/agentContextBudget.json` from 65,351 to 65,893 bytes (+542) because `t3_project_update` and `t3_thread_group` include the icon schema. If upstream changes the tools, verify the fork’s icon fields survived and use the measured size of the merged tool list. Do not blindly restore either branch’s budget.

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
