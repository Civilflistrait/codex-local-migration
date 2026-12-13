<h1 align="center">Codex Local Migration</h1>

<p align="center">Pick up a local Codex conversation on a new Windows PC or Mac, with its history and the right project folder.</p>

<p align="center">
  <a href="#supported-moves">Supported moves</a> ·
  <a href="#get-started">Get started</a> ·
  <a href="#move-your-profile">Migration steps</a> ·
  <a href="#try-the-restored-profile">Try the restored profile</a>
</p>

![A desktop and laptop connected by a blue ribbon carrying a project folder and two chat bubbles.](assets/readme-cover.webp)

```sh
npx skills add Civilflistrait/codex-local-migration -a codex
```

If you change computers halfway through a bug fix, the old chat can tell you which fixes you already tried and why you chose the next one. Codex saves that conversation in a local profile and records where the project lives. This skill helps you take the history with you and reconnect the chat to the checkout on your new computer.

## Supported moves

The same project can change drive letters on Windows, home folders on macOS, or path syntax when you switch systems. These four examples follow a repository called `atlas` from its old folder to its new one.

| Route | Example project move |
| --- | --- |
| **Windows → Windows** | Move from a laptop to a desktop with a separate development drive.<br>`C:\work\atlas` → `D:\repos\atlas` |
| **Windows → macOS** | Reopen a Windows project chat against a checkout in your Mac home folder.<br>`C:\work\atlas` → `/Users/ana/dev/atlas` |
| **macOS → Windows** | Continue a chat from your Mac using the repository on a Windows drive.<br>`/Users/ana/dev/atlas` → `D:\repos\atlas` |
| **macOS → macOS** | Move to a new Mac where the account name and project directory have changed.<br>`/Users/ana/dev/atlas` → `/Users/lee/src/atlas` |

If both computers run the same OS and the project already exists at the same absolute path, the helper can reuse that path directly. The Windows examples use native Windows paths. For Codex running inside WSL, use the profile and paths of that Linux environment. [Storage locations and WSL](references/migration.md#locate-the-source)

## What comes with you

- **Conversation history** includes active and archived session files, the session index when present, and the recognized SQLite stores that newer Codex versions use for conversation turns. Locally stored attachments travel in the same bundle.
- **Project registrations and chat links** tell Codex which conversations belong to each project. During restore, the helper updates recognized working-directory and session-file paths. A chat opened from a project subfolder can point back to that same subfolder inside the new checkout.
- **Your working folders** travel separately. Copy each folder, or clone its repository and bring over any local-only branches, uncommitted edits and untracked files you want to keep. Re-create linked Git worktrees you still use. [Moving project folders](references/migration.md#move-the-project-folders)

One export contains the history of the **whole local Codex profile**, which can span several projects. The helper works offline. Transfer the bundle privately because conversations and attachments can contain sensitive material. Sign in to Codex on the destination with your own credentials.

## Get started

The helper requires **Node.js 24 or later**. Have the skill folder available on both computers so you can run its scripts at either end. To use the skill in Codex, run this command from a local checkout of this repository.

```sh
npx skills add Civilflistrait/codex-local-migration -a codex
```

To install directly from GitHub, use this repository’s URL in place of `.`. Add `-g` to make the skill available in all your Codex workspaces on that computer.

In a Codex chat, describe the two machines and where your projects will live. Mention any history you already use on the destination.

> Use `$codex-local-migration` to move my local chats from my Mac to my Windows PC. I’ve copied `atlas` from `/Users/ana/dev/atlas` to `D:\repos\atlas`. The PC already has chats I use. Help me try the restored copy before I switch profiles.

## Move your profile

Run the `node` commands from the skill directory that contains `SKILL.md` and `scripts/`. Choose the export command for your old computer and the restore commands for your new one. For **macOS → Windows**, for instance, export in Terminal on the Mac and restore in PowerShell on the PC. Start with matching Codex versions when possible because the on-disk history format varies by release.

### 1. Export on the old computer

Close Codex Desktop, CLI sessions, IDE extensions and any background Codex process that writes to the source profile. Run the export from a separate terminal. The examples use the default Codex home. Substitute the actual directory if you use a custom `CODEX_HOME`, and pass `--sqlite-home` if the state and history databases live elsewhere.

<details>
<summary><strong>Windows source · PowerShell</strong></summary>

```powershell
node scripts/migrate.mjs export `
  --source "$env:USERPROFILE\.codex" `
  --bundle "$env:USERPROFILE\codex-transfer"
```

</details>

<details>
<summary><strong>macOS source · Terminal</strong></summary>

```sh
node scripts/migrate.mjs export \
  --source "$HOME/.codex" \
  --bundle "$HOME/codex-transfer"
```

</details>

Use a fresh output directory outside the skill repository and the Codex profile. When the export finishes, copy the entire `codex-transfer` folder, including its `manifest.json`, to your home directory on the new computer.

### 2. Put the projects in place

On the new computer, open each copied or cloned project and confirm that the files you expect are there. For Git projects, check the branch and `git status --short`, especially if you had work in progress.

For folders whose paths changed, create `paths.json` in your home directory, alongside the bundle. This is the map for the **macOS → Windows** example above.

```json
[
  { "from": "/Users/ana/dev/atlas", "to": "D:\\repos\\atlas" }
]
```

Use one entry per changed project root. `from` is the old absolute path and `to` is an existing directory on the destination. Windows backslashes are doubled inside JSON strings. A more specific mapping can redirect a nested worktree to its own folder.

### 3. Verify and prepare on the new computer

`verify` checks the transferred files against the SHA-256 checksums in the manifest. After it succeeds, `prepare` writes the restored history to a **new, separate profile**. The examples call it `codex-trial`. Omit `--map` when all project paths already match on the same OS.

<details>
<summary><strong>Windows destination · PowerShell</strong></summary>

```powershell
node scripts/migrate.mjs verify --bundle "$env:USERPROFILE\codex-transfer"
```

```powershell
node scripts/migrate.mjs prepare `
  --bundle "$env:USERPROFILE\codex-transfer" `
  --map "$env:USERPROFILE\paths.json" `
  --profile "$env:USERPROFILE\codex-trial"
```

</details>

<details>
<summary><strong>macOS destination · Terminal</strong></summary>

```sh
node scripts/migrate.mjs verify --bundle "$HOME/codex-transfer"
```

```sh
node scripts/migrate.mjs prepare \
  --bundle "$HOME/codex-transfer" \
  --map "$HOME/paths.json" \
  --profile "$HOME/codex-trial"
```

</details>

Open `migration-report.json` in the trial profile. If it lists a project you need under `unresolvedWorkspacePaths`, check that the destination folder exists, correct its mapping and prepare a fresh trial directory. For an entry under `unresolvedRolloutPaths`, check the corresponding active or archived session file in the source profile before relying on that chat.

## Try the restored profile

Open a terminal in a moved project directory. For a standard installation, the following commands open the Codex CLI against the trial profile. If your installation enforces a separate SQLite directory, make sure the trial uses its own database copy first. [Custom storage and profile activation](references/migration.md#pilot-and-cut-over)

On **Windows**, use a fresh PowerShell window and close it when the trial is over.

```powershell
$env:CODEX_HOME = "$env:USERPROFILE\codex-trial"
codex --no-daemon resume --all
```

On **macOS**, set the profile for a single CLI invocation.

```sh
CODEX_HOME="$HOME/codex-trial" codex --no-daemon resume --all
```

Pick a familiar chat, read its last exchange and ask a read-only question about a file in the moved project. To check Desktop, use the reversible profile switch below. Then open the project in Desktop and confirm that the chat appears under it. Try an archived conversation or a historical attachment if you rely on those.

### Switch profiles and roll back

If the destination already has chats, its original profile and the restored profile hold separate histories. You can try the imported chats before choosing which profile to open by default. Combining individual chats depends on the import features available in your Codex version.

To make the migrated copy your default, run `prepare` again into a fresh directory with `--target-home` set to the **final** Codex home. This records the paths the client will use after the switch.

- To **switch**, close destination Codex processes, move the original profile to a backup location and put the prepared copy in its place. If you have a separate SQLite home, back it up as well and point Codex at the matching restored databases.
- To **roll back**, close Codex, move the migrated profile aside and restore the original profile and any separate database directory to their former paths. [Full activation and rollback instructions](references/migration.md#pilot-and-cut-over)
