---
name: codex-local-migration
description: Migrate local Codex chats, archived sessions, and desktop projects between Windows and macOS computers, including Windows to Windows and Mac to Mac. Use for moving or restoring local Codex history, relocating project folders, or preparing and verifying an offline Codex migration bundle.
---

# Migrate local Codex chats and projects

Use the [migration guide](references/migration.md) for export, project relocation, staging, verification, and rollback. The helper uses Node.js 24 or later. Run it from this skill's directory or use its absolute path. Its `--help` lists the commands.

1. Establish which computer is available, which direction the user wants, the effective Codex and SQLite homes, the desktop and CLI versions, and whether the destination already has local chats. Distinguish native Windows from WSL. Use supported product migration if the installed version offers it for the requested local data.
2. Record the local project roots and any linked worktrees that the user wants to keep. Move or re-create those folders first, preserving uncommitted changes and explicitly selected untracked files. Map old roots to existing destination roots. Migrate the chat state and project registrations with the staged workflow in the guide.
3. Use the helper's `export` for a whole local profile. Run it from a separate terminal after exiting writers, including Desktop, the CLI, the IDE extension, and any background app-server using that profile. Transfer the resulting private folder between the user's machines. Use `verify` on arrival and `prepare` to write to a new directory. Keep bundles, project copies, and recovery backups outside the public skill repository.
4. Review the report and use a disposable profile for the pilot. Verify a recent chat, an archived chat if present, the relevant project memberships, and representative worktrees or subagent history. Test continuation with a read-only request against the mapped folder. An intact bundle establishes file integrity, while reopening and continuing a chat establishes usability on that client version.
5. Before activating the staged profile, preserve the destination's original state under a separate name and confirm the intended cutover with the user if the destination profile already contains work. Keep both backups until the user verifies the migrated profile. The helper prepares a standalone profile. When existing destination history must stay in the same profile or the scope is one project, use a supported import if available and consult the guide for safe fallbacks.

Treat transcripts, databases, attachments, and project files as private data. Use the operator's own machines and chosen transfer location. Inspect only the metadata needed to diagnose failures. Report which chats and projects were verified, which paths remain unresolved, and where the rollback copy is.
