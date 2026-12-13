# Codex Local Migration

Bring your local Codex chats to a new computer and reconnect them to their project folders. Move between **Windows and macOS** in either direction, between two Windows PCs, or between two Macs.

[Install](#install-in-codex) · [Example request](#use-the-skill) · [Migration guide](references/migration.md)

![A desktop and laptop connected by a blue ribbon carrying a project folder and two chat bubbles.](assets/readme-cover.webp)

## Install in Codex

From a Codex workspace, use the public GitHub repository’s owner and name in place of `OWNER/REPO`. The offline helper requires **Node.js 24 or later**.

```bash
npx skills add Civilflistrait/codex-local-migration -a codex
```

From a local checkout, use `.` in place of `OWNER/REPO`. Add `-g` to make the skill available across workspaces on that computer.

## Use the skill

> Use `$codex-local-migration` to move my local chats from this Windows PC to my Mac. I’ve copied my `acme` project to `/Users/ana/Projects/acme`. I want to keep the chats already on the Mac, too.

### How the move works

| Command | What happens |
| --- | --- |
| `export` | Close apps writing to the source profile. Bundle active and archived chats, attachments, SQLite history, and project links. |
| `verify` | On the new computer, check every transferred file against its SHA-256 checksum. |
| `prepare` | Move or clone your project folders with their local changes. Map their new paths in a separate Codex profile. |

Transfer the bundle privately because it contains chats and attachments. Codex storage varies by version, so open a restored chat in the destination client and check its working folder before switching. Keep the original profile for rollback. [Commands, path mapping and rollback](references/migration.md)

---

<details>
<summary><strong>Publishing on Skills.sh</strong></summary>

Publish this directory as a public GitHub repository with `SKILL.md` at its root. Keep the scripts, migration guide and README cover at their relative paths. Then check that the CLI lists `codex-local-migration`.

```bash
npx skills add OWNER/REPO --list
```

Share the install command once the skill is discoverable. Skills.sh can list it after an installation from the public repository is recorded through anonymous CLI telemetry. [Vercel publishing guide](https://vercel.com/kb/guide/agent-skills-creating-installing-and-sharing-reusable-agent-context)

</details>
