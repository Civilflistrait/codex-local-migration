import path from 'node:path';

function dialect(platform) {
  return platform === 'win32' ? path.win32 : path.posix;
}

export function relativeParts(paths, base, candidate) {
  const relative = paths.relative(base, candidate);
  if (relative === '') return [];
  const parts = relative.split(paths.sep);
  return paths.isAbsolute(relative) || parts[0] === '..' ? null : parts;
}

export function isPortableSegment(segment) {
  return segment && segment !== '.' && segment !== '..'
    && !/[<>:"/\\|?*\x00-\x1f]|[. ]$/.test(segment)
    && !/^(?:con|prn|aux|nul|com[1-9¹²³]|lpt[1-9¹²³])(?:\.|$)/i.test(segment);
}

function absolutePath(platform, value) {
  if (typeof value !== 'string' || value.includes('\0')) return null;
  if (platform !== 'win32') return path.posix.isAbsolute(value) ? path.posix.normalize(value) : null;
  const ordinary = value.replace(/^\\\\\?\\UNC\\/i, '\\\\').replace(/^\\\\\?\\/, '');
  if (!/^(?:[a-z]:[\\/]|[\\/]{2}[^\\/.?][^\\/]*[\\/][^\\/]+)/i.test(ordinary)) return null;
  return path.win32.normalize(ordinary);
}

export function workspaceMapper(sourcePlatform, mappings, unresolved, target) {
  const sourcePaths = dialect(sourcePlatform);
  const targetPaths = dialect(target.platform);
  if (!Array.isArray(mappings)) throw new Error('The project path map must be a JSON array.');
  const roots = mappings.map(mapping => {
    const from = absolutePath(sourcePlatform, mapping?.from);
    const to = absolutePath(target.platform, mapping?.to);
    if (!from || !to || !target.directoryExists(to)) {
      throw new Error('Every mapping needs a source absolute path and an existing destination directory.');
    }
    return { from, to };
  }).sort((a, b) => b.from.length - a.from.length);
  for (let i = 0; i < roots.length; i += 1) {
    if (roots.slice(i + 1).some(root => sourcePaths.relative(roots[i].from, root.from) === '')) {
      throw new Error('The project path map repeats a source path.');
    }
  }
  return value => {
    const original = absolutePath(sourcePlatform, value);
    if (!original) return value;
    for (const { from, to } of roots) {
      const parts = relativeParts(sourcePaths, from, original);
      if (parts === null) continue;
      const mapped = targetPaths.join(to, ...parts);
      if ((target.platform !== 'win32' || parts.every(isPortableSegment)) && target.directoryExists(mapped)) return mapped;
      unresolved.add(value);
      return value;
    }
    if (sourcePlatform !== target.platform || !target.directoryExists(original)) unresolved.add(value);
    return value;
  };
}

export function rolloutMapper(source, finalHome, rollouts, missing, targetPlatform) {
  const sourcePaths = dialect(source.platform);
  const targetPaths = dialect(targetPlatform);
  const lookup = value => source.platform === 'win32' ? value.toLowerCase() : value;
  const homes = [source.home, source.realHome].map(home => absolutePath(source.platform, home)).filter(Boolean);
  const byPath = new Map(rollouts.map(relative => [lookup(relative), relative]));
  const byName = new Map();
  for (const relative of rollouts) {
    const name = lookup(path.posix.basename(relative)).replace(/\.zst$/, '');
    const matches = byName.get(name) ?? [];
    matches.push(relative);
    byName.set(name, matches);
  }
  return value => {
    if (!value) return value;
    const original = absolutePath(source.platform, value);
    if (original) {
      for (const home of homes) {
        const parts = relativeParts(sourcePaths, home, original);
        if (parts === null) continue;
        const name = lookup(parts.join('/'));
        const alternate = name.endsWith('.zst') ? name.slice(0, -4) : name + '.zst';
        const file = byPath.get(name) ?? byPath.get(alternate);
        if (file) return targetPaths.join(finalHome, ...file.split('/'));
      }
      const matches = byName.get(lookup(sourcePaths.basename(original)).replace(/\.zst$/, ''));
      if (matches?.length === 1) return targetPaths.join(finalHome, ...matches[0].split('/'));
    }
    missing.add(value);
    return value;
  };
}
