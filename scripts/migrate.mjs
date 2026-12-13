import { createHash } from 'node:crypto';
import fs from 'node:fs';
import { homedir } from 'node:os';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';
import { isPortableSegment, relativeParts, rolloutMapper, workspaceMapper } from './paths.mjs';

const skillRoot = fs.realpathSync(fileURLToPath(new URL('../', import.meta.url)));
const manifestName = 'manifest.json';
const format = 'codex-local-migration-v1';
const desktopJson = '.codex-global-state.json';
const desktopDb = '.codex-global-state.sqlite';
const stateDb = /^state_\d+\.sqlite$/;
const historyDb = /^thread_history_\d+\.sqlite$/;
const rolloutFile = /\.jsonl(?:\.zst)?$/;
const historyFolders = ['sessions', 'archived_sessions', 'attachments'];
const desktopKeys = [
  'local-projects',
  'project-order',
  'project-appearances',
  'thread-project-assignments',
  'thread-project-membership-host-ids',
  'app-server-project-id-by-legacy-project-id-by-host',
  'sidebar-project-thread-orders',
  'thread-workspace-root-hints',
  'electron-saved-workspace-roots',
  'active-workspace-roots',
];

const usage = [
  'Run export in a separate terminal after every writer to the source profile has stopped.',
  'node migrate.mjs export --source CODEX_HOME --bundle NEW_DIR [--sqlite-home DIR]',
  'node migrate.mjs verify --bundle DIR',
  'node migrate.mjs prepare --bundle DIR --profile NEW_DIR [--map PATHS_JSON] [--target-home FINAL_CODEX_HOME]',
].join('\n');

function assert(condition, message) {
  if (!condition) throw new Error(message);
}

function readJson(file) {
  return JSON.parse(fs.readFileSync(file, 'utf8').replace(/^\uFEFF/, ''));
}

function writeJson(file, value) {
  fs.writeFileSync(file, JSON.stringify(value, null, 2) + '\n', { mode: 0o600 });
}

function openDirectory(value) {
  const dir = fs.realpathSync(value);
  assert(fs.statSync(dir).isDirectory(), 'Expected a directory: ' + value);
  return dir;
}

function createDirectory(value, protectedRoots) {
  const absolute = path.resolve(value);
  const dir = path.join(openDirectory(path.dirname(absolute)), path.basename(absolute));
  assert(!protectedRoots.some(root => relativeParts(path, root, dir) !== null),
    'Choose a new output directory outside the profiles, bundle and skill repository.');
  fs.mkdirSync(dir, { mode: 0o700 });
  return dir;
}

function regularFile(file) {
  const stat = fs.lstatSync(file, { throwIfNoEntry: false });
  if (stat) assert(stat.isFile(), 'Expected a regular file: ' + file);
  return stat;
}

function* treeFiles(root, relative = '') {
  const directory = path.join(root, relative);
  for (const name of fs.readdirSync(directory).sort()) {
    assert(isPortableSegment(name), 'File or directory name cannot move between platforms: ' + name);
    const child = relative ? relative + '/' + name : name;
    const stat = fs.lstatSync(path.join(root, child));
    if (stat.isDirectory()) yield* treeFiles(root, child);
    else {
      assert(stat.isFile(), 'Replace the link or special file with a regular file before migration: ' + child);
      yield child;
    }
  }
}

function isRollout(relative) {
  const folder = relative.split('/')[0];
  return (folder === 'sessions' || folder === 'archived_sessions') && rolloutFile.test(relative);
}

function isDatabase(relative) {
  return relative === desktopDb || stateDb.test(relative) || historyDb.test(relative);
}

function isPayload(relative) {
  return isRollout(relative) || relative.startsWith('attachments/')
    || relative === 'session_index.jsonl' || relative === desktopJson || isDatabase(relative);
}

function validateNames(files) {
  const seen = new Map();
  for (const file of files) {
    const parts = file.split('/');
    let prefix = '';
    for (const part of parts) {
      assert(isPortableSegment(part), 'Bundle contains a nonportable path.');
      prefix = prefix ? prefix + '/' + part : part;
      const key = prefix.normalize('NFC').toLowerCase();
      assert(!seen.has(key) || seen.get(key) === prefix, 'Bundle has a filename collision: ' + prefix);
      seen.set(key, prefix);
    }
  }
}

function collectSource(source, sqliteHome) {
  const files = new Map();
  function add(relative, base = source) {
    const absolute = path.join(base, relative);
    const stat = regularFile(absolute);
    if (stat) files.set(relative, { absolute, stat });
  }

  for (const folder of historyFolders) {
    const stat = fs.lstatSync(path.join(source, folder), { throwIfNoEntry: false });
    if (!stat) continue;
    assert(stat.isDirectory(), 'Use a profile with a regular ' + folder + ' directory.');
    for (const relative of treeFiles(source, folder)) {
      if (isPayload(relative)) add(relative);
    }
  }
  add('session_index.jsonl');
  add(desktopJson);
  for (const name of [desktopDb, ...fs.readdirSync(sqliteHome).filter(name => stateDb.test(name) || historyDb.test(name))]) {
    const base = name === desktopDb ? source : sqliteHome;
    add(name, base);
    if (files.has(name)) {
      add(name + '-wal', base);
      add(name + '-journal', base);
    }
  }
  validateNames(files.keys());
  assert([...files.keys()].some(name => isRollout(name) || stateDb.test(name) || historyDb.test(name)),
    'No Codex rollout or state database was found in the supplied paths.');
  return files;
}

function assertUnchanged(before, after) {
  assert(before.size === after.size, 'Source file inventory changed during export. Stop the writers and retry.');
  for (const [name, { stat }] of before) {
    const next = after.get(name)?.stat;
    assert(next && ['size', 'mtimeMs', 'ctimeMs', 'ino'].every(key => stat[key] === next[key]),
      'Source changed during export. Stop the writers and retry.');
  }
}

function copyFile(source, target, relative) {
  const file = path.join(target, relative);
  fs.mkdirSync(path.dirname(file), { recursive: true, mode: 0o700 });
  fs.copyFileSync(path.join(source, relative), file, fs.constants.COPYFILE_EXCL);
}

async function checksum(file) {
  const hash = createHash('sha256');
  let bytes = 0;
  for await (const chunk of fs.createReadStream(file)) {
    bytes += chunk.length;
    hash.update(chunk);
  }
  return { bytes, sha256: hash.digest('hex') };
}

function checkDatabase(db) {
  const results = db.prepare('PRAGMA quick_check').all();
  assert(results.length === 1 && results[0].quick_check === 'ok', 'SQLite integrity check failed.');
}

function editCopiedDatabase(file, edit) {
  const db = new DatabaseSync(file);
  try {
    db.exec('PRAGMA trusted_schema = OFF; PRAGMA secure_delete = ON;');
    checkDatabase(db);
    db.exec('BEGIN IMMEDIATE');
    const vacuum = edit(db);
    db.exec('COMMIT');
    db.exec('PRAGMA journal_mode = DELETE');
    if (vacuum) db.exec('VACUUM');
    checkDatabase(db);
  } finally {
    db.close();
  }
}

function columns(db, table) {
  return new Set(db.prepare('SELECT name FROM pragma_table_info(?)').all(table).map(row => row.name));
}

function records(value, transform) {
  if (!value || Array.isArray(value) || typeof value !== 'object') return value;
  return Object.fromEntries(Object.entries(value).map(([key, item]) => [key, transform(item)]));
}

function projectSettings(state, mapWorkspace = value => value) {
  assert(state && typeof state === 'object' && !Array.isArray(state), 'Unsupported desktop project settings.');
  const filtered = Object.fromEntries(desktopKeys.filter(key => Object.hasOwn(state, key)).map(key => [key, state[key]]));
  for (const key of ['local-projects', 'thread-project-assignments']) {
    if (!Object.hasOwn(filtered, key)) continue;
    filtered[key] = records(filtered[key], entry => {
      if (!entry || typeof entry !== 'object' || Array.isArray(entry)) return entry;
      const updated = { ...entry };
      for (const field of ['cwd', 'rootPath']) {
        if (typeof updated[field] === 'string') updated[field] = mapWorkspace(updated[field]);
      }
      if (Array.isArray(updated.rootPaths)) updated.rootPaths = updated.rootPaths.map(mapWorkspace);
      return updated;
    });
  }
  for (const key of ['electron-saved-workspace-roots', 'active-workspace-roots', 'project-order']) {
    if (Array.isArray(filtered[key])) filtered[key] = filtered[key].map(mapWorkspace);
  }
  if (Object.hasOwn(filtered, 'thread-workspace-root-hints')) {
    filtered['thread-workspace-root-hints'] = records(filtered['thread-workspace-root-hints'], mapWorkspace);
  }
  return filtered;
}

function editDesktopDb(db, mapWorkspace) {
  const schema = columns(db, 'settings');
  assert(['scope', 'key', 'value'].every(column => schema.has(column)), 'Unsupported desktop SQLite layout.');
  const placeholders = desktopKeys.map(() => '?').join(', ');
  db.prepare("DELETE FROM settings WHERE scope <> 'global' OR key NOT IN (" + placeholders + ')').run(...desktopKeys);
  const update = db.prepare("UPDATE settings SET value = ? WHERE scope = 'global' AND key = ?");
  for (const { key, value } of db.prepare("SELECT key, value FROM settings WHERE scope = 'global'").all()) {
    const settings = projectSettings({ [key]: JSON.parse(value) }, mapWorkspace);
    update.run(JSON.stringify(settings[key]), key);
  }
}

async function exportBundle(flags) {
  const source = openDirectory(flags.source);
  const sqliteHome = flags['sqlite-home'] ? openDirectory(flags['sqlite-home']) : source;
  const files = collectSource(source, sqliteHome);
  const bundle = createDirectory(flags.bundle, [source, sqliteHome, skillRoot]);
  for (const [relative, { absolute }] of files) {
    const destination = path.join(bundle, relative);
    fs.mkdirSync(path.dirname(destination), { recursive: true, mode: 0o700 });
    fs.copyFileSync(absolute, destination, fs.constants.COPYFILE_EXCL);
  }
  assertUnchanged(files, collectSource(source, sqliteHome));

  for (const relative of files.keys()) {
    const file = path.join(bundle, relative);
    if (relative === desktopJson) writeJson(file, projectSettings(readJson(file)));
    if (!isDatabase(relative)) continue;
    editCopiedDatabase(file, db => {
      if (relative === desktopDb) editDesktopDb(db);
      if (stateDb.test(relative) && columns(db, 'remote_control_enrollments').size) {
        db.exec('DELETE FROM remote_control_enrollments');
      }
      return !historyDb.test(relative);
    });
  }

  const entries = [];
  for (const relative of treeFiles(bundle)) {
    assert(isPayload(relative), 'An unexpected file remained after export: ' + relative);
    entries.push({ path: relative, ...await checksum(path.join(bundle, relative)) });
  }
  writeJson(path.join(bundle, manifestName), {
    format,
    source: { platform: process.platform, home: path.resolve(flags.source), realHome: source },
    files: entries,
  });
  console.log('Exported ' + entries.length + ' files. Keep this bundle private.');
}

async function verifyBundle(bundle) {
  assert(regularFile(path.join(bundle, manifestName)), 'Missing bundle manifest.');
  const manifest = readJson(path.join(bundle, manifestName));
  assert(manifest?.format === format && typeof manifest.source?.home === 'string'
    && typeof manifest.source?.realHome === 'string' && ['win32', 'darwin', 'linux'].includes(manifest.source?.platform)
    && Array.isArray(manifest.files) && manifest.files.length > 0, 'Unsupported or incomplete migration bundle.');
  const entries = new Map();
  for (const entry of manifest.files) {
    assert(typeof entry?.path === 'string' && !entries.has(entry.path) && isPayload(entry.path)
      && Number.isSafeInteger(entry.bytes) && entry.bytes >= 0
      && typeof entry.sha256 === 'string' && /^[a-f0-9]{64}$/.test(entry.sha256), 'Invalid manifest entry.');
    entries.set(entry.path, entry);
  }
  assert([...entries.keys()].some(name => isRollout(name) || stateDb.test(name) || historyDb.test(name)),
    'The bundle contains no Codex history or thread state.');
  validateNames(entries.keys());
  let count = 0;
  for (const relative of treeFiles(bundle)) {
    if (relative === manifestName) continue;
    const entry = entries.get(relative);
    assert(entry, 'Unexpected file in bundle: ' + relative);
    const digest = await checksum(path.join(bundle, relative));
    assert(digest.bytes === entry.bytes && digest.sha256 === entry.sha256, 'Checksum mismatch: ' + relative);
    count += 1;
  }
  assert(count === entries.size, 'Bundle is missing files listed in its manifest.');
  return manifest;
}

function directoryExists(value) {
  return fs.statSync(value, { throwIfNoEntry: false })?.isDirectory() === true;
}

function editThreadState(db, mapWorkspace, mapRollout) {
  const threadColumns = columns(db, 'threads');
  assert(threadColumns.has('cwd') && threadColumns.has('rollout_path'), 'Unsupported SQLite thread layout.');
  db.function('migration_workspace', mapWorkspace);
  db.function('migration_rollout', mapRollout);
  db.exec('UPDATE threads SET cwd = migration_workspace(cwd), rollout_path = migration_rollout(rollout_path)');
  const projectColumns = columns(db, 'project_roots');
  if (projectColumns.size) {
    assert(projectColumns.has('path'), 'Unsupported SQLite project root layout.');
    db.exec('UPDATE project_roots SET path = migration_workspace(path)');
  }
}

async function prepareProfile(flags) {
  const bundle = openDirectory(flags.bundle);
  const manifest = await verifyBundle(bundle);
  const unresolved = new Set();
  const missing = new Set();
  const mappings = flags.map ? readJson(flags.map) : [];
  const mapWorkspace = workspaceMapper(manifest.source.platform, mappings, unresolved,
    { platform: process.platform, directoryExists });
  const liveHome = path.resolve(process.env.CODEX_HOME || path.join(homedir(), '.codex'));
  const protectedRoots = [bundle, skillRoot, liveHome];
  if (directoryExists(liveHome)) protectedRoots.push(openDirectory(liveHome));
  if (flags['target-home']) {
    protectedRoots.push(path.resolve(flags['target-home']));
    if (directoryExists(flags['target-home'])) protectedRoots.push(openDirectory(flags['target-home']));
  }
  const staged = createDirectory(flags.profile, protectedRoots);
  const finalHome = flags['target-home'] ? path.resolve(flags['target-home']) : staged;
  const rollouts = manifest.files.map(file => file.path).filter(isRollout);
  const mapRollout = rolloutMapper(manifest.source, finalHome, rollouts, missing, process.platform);
  for (const { path: relative, bytes, sha256 } of manifest.files) {
    copyFile(bundle, staged, relative);
    const file = path.join(staged, relative);
    const digest = await checksum(file);
    assert(digest.bytes === bytes && digest.sha256 === sha256, 'Bundle changed during staging: ' + relative);
    if (relative === desktopJson) writeJson(file, projectSettings(readJson(file), mapWorkspace));
    if (relative === desktopDb) editCopiedDatabase(file, db => editDesktopDb(db, mapWorkspace));
    if (stateDb.test(relative)) editCopiedDatabase(file, db => editThreadState(db, mapWorkspace, mapRollout));
  }
  writeJson(path.join(staged, 'migration-report.json'), {
    finalHome,
    files: manifest.files.length,
    unresolvedWorkspacePaths: [...unresolved].sort(),
    unresolvedRolloutPaths: [...missing].sort(),
  });
  console.log('Prepared ' + manifest.files.length + ' files. Unresolved workspace paths: ' + unresolved.size
    + '. Unresolved rollout paths: ' + missing.size + '. See migration-report.json before activation.');
}

async function main() {
  const [command, ...args] = process.argv.slice(2);
  if (!command || command === '--help' || args.includes('--help')) {
    console.log(usage);
    return;
  }
  const commands = {
    export: { required: ['source', 'bundle'], optional: ['sqlite-home'], run: exportBundle },
    verify: { required: ['bundle'], optional: [], run: async flags => {
      const manifest = await verifyBundle(openDirectory(flags.bundle));
      console.log('Verified ' + manifest.files.length + ' files.');
    } },
    prepare: { required: ['bundle', 'profile'], optional: ['map', 'target-home'], run: prepareProfile },
  };
  assert(Object.hasOwn(commands, command), 'Unknown command. Run with --help.');
  const { required, optional, run } = commands[command];
  const options = Object.fromEntries([...required, ...optional].map(name => [name, { type: 'string' }]));
  const { values } = parseArgs({ args, options });
  for (const name of required) assert(values[name], 'Missing --' + name + '. Run with --help.');
  await run(values);
}

main().catch(error => {
  console.error('Migration failed: ' + error.message);
  process.exitCode = 1;
});
