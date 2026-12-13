# Migration guide

## Locate the source

| Source | Destination | Typical Codex home defaults |
| --- | --- | --- |
| Native Windows | Native Windows | `%USERPROFILE%\.codex` → `%USERPROFILE%\.codex` |
| Native Windows | macOS | `%USERPROFILE%\.codex` → `~/.codex` |
| macOS | Native Windows | `~/.codex` → `%USERPROFILE%\.codex` |
| macOS | macOS | `~/.codex` → `~/.codex` |

Resolve `CODEX_HOME` in the environment that actually runs Codex. Check for a separate SQLite home (`CODEX_SQLITE_HOME`, `sqlite_home`, or a managed setting) and pass `--sqlite-home` when the state and history databases are stored elsewhere. With WSL, inspect the Linux runtime and path syntax explicitly. Use the helper from that runtime for a Linux-format source, or handle Windows and WSL profiles as separate sources. Record the versions of the Desktop app and app-server/CLI on both computers. Start the pilot with matching versions where possible.

Local and worktree chats run on the user's computer. A local project links Codex to one or more local folders and the CLI uses its working directory as the project. ChatGPT projects and Codex Cloud have their own account-backed flows. [Codex environments](https://learn.chatgpt.com/docs/environments/modes) · [Projects and chats](https://learn.chatgpt.com/docs/projects?surface=app)

## Move the project folders

Move each user-selected project root, including every relevant root of multi-folder projects. For Git projects, compare branch, commit and `git status --short` on both computers. Clone or copy the checkout and preserve staged and unstaged changes, local-only branches, and relevant untracked or ignored files. Copy a plain folder with a native filesystem tool. Check case collisions, names supported by the destination, file modes, symlinks, LFS, and submodules where applicable. When worktrees are linked to a different Git directory, re-create them at the destination and preserve their changes independently. Reinstall machine-specific dependencies and restore credentials directly on the destination when needed.

Create a UTF-8 `paths.json` for roots whose paths change. In this example the project files have already been moved to `/Users/ana/Projects/acme` on the Mac.

```json
[
  { "from": "C:\\Users\\Ana\\Projects\\acme", "to": "/Users/ana/Projects/acme" }
]
```

For Mac → Windows, `from` is a POSIX path and `to` is a Windows path with escaped backslashes. For same-OS moves, use the same path syntax in both fields. The helper chooses the longest matching source root, including explicit worktree exceptions, and preserves each mapped subdirectory relative to it.

## Export, verify and prepare

Handle migration data in a private folder outside the skill repository. Quit the source app completely and stop background Codex writers before export. Run these commands from the skill directory in a standalone terminal, or use the absolute path to the script. Replace the quoted placeholders with real paths and use an unused directory for every output.

```text
node scripts/migrate.mjs export --source "SOURCE_CODEX_HOME" --bundle "PRIVATE_BUNDLE"
node scripts/migrate.mjs verify --bundle "PRIVATE_BUNDLE"
node scripts/migrate.mjs prepare --bundle "PRIVATE_BUNDLE" --profile "NEW_STAGE_DIR" --map "PATHS_JSON"
```

Transfer the completed bundle directory as a unit and run `verify` on the destination. `--map` may be omitted when the source paths still exist on the same OS. `--sqlite-home` applies to `export`. Check `migration-report.json` in the staging directory and prepare a new staging copy when roots or rollouts needed by the user remain unresolved. Keep interrupted output directories separate and use fresh paths on retries.

The bundle includes active and archived rollouts, `session_index.jsonl` when present, local attachments, the recognized `state_*.sqlite` and `thread_history_*.sqlite` stores, and known desktop project settings. The helper checks SQLite on copies with any committed WAL data included. It keeps rollout bytes intact because paginated history can reference byte offsets, and adjusts recognized SQLite and desktop project paths in the staged copy. JSONL message content, saved command output, and historical attachment paths may still contain original paths. Direct Codex credential and configuration files, logs, remote-control enrollment records, caches, Git checkouts, and worktrees are outside the bundle. Transcripts and attachments can themselves contain secrets.

## Pilot and cut over

1. Open a shell from a moved project and point a separate Codex CLI process at the staged profile. For example, use `CODEX_HOME='/path/to/stage' codex --no-daemon resume --all` in a POSIX shell. On Windows, set `CODEX_HOME` only in a dedicated PowerShell process, run `codex --no-daemon resume --all`, then close that shell. Make sure a custom SQLite home or managed setting resolves to the same staged data. Sign in on the destination if requested. This CLI check covers retrieval and continuation. Check project grouping in Desktop with a disposable user/profile or during a reversible Desktop cutover.
2. When preparing for a Desktop cutover at a different final home, rerun `prepare` from the intact bundle with a fresh `--profile` directory and `--target-home "FINAL_CODEX_HOME"` so stored rollout paths will point to the deployed location. The helper only writes to `--profile`. Use the default SQLite layout within that final home, or handle a managed external SQLite home with its own backup and verified switch.
3. Close all destination Codex writers and preserve the original destination home as a separate verified backup. Keep credentials and client-specific setup with that original profile. With the destination path vacant, move the staged directory into its intended location. Open Codex, sign in on the destination if required, and check chat titles, recent and archived history, project roots and membership, and important subagent threads or attachments. Use a read-only continuation to check the new working directory. If something fails, close Codex, move the attempted profile aside, and put the original destination home back.

For a destination with important existing history, keep the current profile available and test a standalone migrated profile first. A whole-profile cutover switches which history the client opens. For selective transfer or a combined destination history, check the exact installed version for a supported import. If it is unavailable, keep the staged histories separate or use the client's conversation export or an owner-approved local transcript handoff to transfer context into a new chat. Existing threads and their original IDs remain available in their respective profiles.

If the database opens but chats or projects are missing, check the active home, archive view, project and worktree paths, and Desktop grouping on the intended version. Use `codex doctor` if present on that version, and compare the bundle integrity and the staging report. With legacy rollouts that have no matching SQLite thread row, the client can recover the old working directory from the transcript. Try `codex resume -C "NEW_PROJECT_ROOT" CHAT_ID` and check whether Desktop lets you reassign the chat to the moved project. Keep the bundle and both profiles available for recovery if an internal store or migration checksum is incompatible. The maintained app-server guide describes paginated history, and the feature request documents version-specific behavior observed in actual cross-machine moves. [Codex App Server](https://developers.openai.com/codex/app-server) · [Cross-platform migration discussion](https://github.com/openai/codex/issues/47087)
