import { createHash } from 'node:crypto';
import { lstatSync, readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

const REPORT_VERSION = 1;
const MAX_DEPTH = 8;
const SURFACES = ['web', 'ios', 'marketing'];
const SURFACE_BASE = {
  web: 'web',
  ios: 'ios',
  marketing: 'marketing-site',
};
const ASSET_EXTENSIONS = new Set(['.svg', '.png', '.ico', '.webp', '.jpg', '.jpeg', '.gif']);
const SKIP_DIRS = new Set([
  '.git',
  '.gradle',
  '.next',
  '.nuxt',
  '.turbo',
  'DerivedData',
  'Pods',
  'build',
  'coverage',
  'dist',
  'node_modules',
  'target',
]);

function toPosix(value) {
  return value.split(path.sep).join('/');
}

function isInside(root, fullPath) {
  const relative = path.relative(root, fullPath);
  return relative === '' || (!relative.startsWith('..') && !path.isAbsolute(relative));
}

function isSafeRel(relative) {
  if (typeof relative !== 'string' || relative.length === 0) return false;
  if (path.isAbsolute(relative)) return false;
  const normalized = path.posix.normalize(relative);
  return normalized !== '..' && !normalized.startsWith('../');
}

function isAllowedSurfacePath(surface, relative) {
  const prefix = `${SURFACE_BASE[surface]}/`;
  return isSafeRel(relative) && relative.startsWith(prefix);
}

function stripQuery(value) {
  return String(value).split('#')[0].split('?')[0];
}

function lineNumberAt(text, index) {
  let line = 1;
  for (let i = 0; i < index && i < text.length; i += 1) {
    if (text.charCodeAt(i) === 10) line += 1;
  }
  return line;
}

function decodeHtml(value) {
  const named = {
    amp: '&',
    apos: "'",
    gt: '>',
    lt: '<',
    nbsp: ' ',
    quot: '"',
  };
  return String(value).replace(/&(#x?[0-9a-fA-F]+|[a-zA-Z][a-zA-Z0-9]+);/g, (match, body) => {
    if (body.startsWith('#')) {
      const hex = body[1] && body[1].toLowerCase() === 'x';
      const digits = body.slice(hex ? 2 : 1);
      const codePoint = Number.parseInt(digits, hex ? 16 : 10);
      if (Number.isFinite(codePoint)) {
        try {
          return String.fromCodePoint(codePoint);
        } catch {
          return match;
        }
      }
      return match;
    }
    return named[body] ?? match;
  });
}

function parseAttributes(tagText) {
  const attributes = {};
  const regex = /([a-zA-Z_:][-a-zA-Z0-9_:.]*)\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'=<>`]+))/g;
  let match = regex.exec(tagText);
  while (match) {
    const name = match[1].toLowerCase();
    const value = match[2] ?? match[3] ?? match[4] ?? '';
    attributes[name] = decodeHtml(value);
    match = regex.exec(tagText);
  }
  return attributes;
}

function isRelevantFile(relative, surface) {
  const base = path.posix.basename(relative).toLowerCase();
  const ext = path.posix.extname(relative).toLowerCase();
  const lowerRelative = relative.toLowerCase();

  if (surface === 'marketing' && (ext === '.html' || ext === '.htm' || ext === '.astro')) return true;
  if (surface === 'web' && (ext === '.html' || ext === '.htm')) return true;
  if (base === 'index.html' || base === 'index.htm' || base === 'index.astro') return true;
  if (base === 'package.json' || base === 'info.plist' || base === 'project.pbxproj') return true;
  if (base === 'contents.json' && lowerRelative.includes('appicon.appiconset')) return true;
  if (/^(manifest|site)\.(json|webmanifest)$/i.test(base)) return true;
  if (/^(favicon|logo|brand|apple-touch-icon|og[-_]?image|icon|app-icon)([-._][a-z0-9._@-]+)?\.(svg|png|ico|webp|jpe?g|gif)$/i.test(base)) return true;
  return false;
}

function classifyKind(relative) {
  const ext = path.posix.extname(relative).toLowerCase();
  if (ext === '.html' || ext === '.htm') return 'html';
  if (ext === '.astro') return 'astro';
  if (ext === '.json' || ext === '.webmanifest') return 'json';
  if (ext === '.plist') return 'plist';
  if (ext === '.pbxproj') return 'pbxproj';
  if (ASSET_EXTENSIONS.has(ext)) return 'asset';
  return 'text';
}

function assetRole(relative) {
  const base = path.posix.basename(relative).toLowerCase();
  if (/og[-_]?image/.test(base)) return 'og-image';
  if (/apple-touch/.test(base)) return 'apple-touch-icon';
  if (/favicon/.test(base)) return 'favicon';
  if (/logo|brand/.test(base)) return 'logo';
  if (/icon|appicon/.test(base)) return 'app-icon';
  return 'asset';
}

function classifyRole(relative) {
  const base = path.posix.basename(relative).toLowerCase();
  const ext = path.posix.extname(relative).toLowerCase();
  const lowerRelative = relative.toLowerCase();

  if (base === 'index.html' || base === 'index.htm' || base === 'index.astro') return 'document';
  if (base === 'package.json') return 'package';
  if (base === 'info.plist') return 'info';
  if (base === 'project.pbxproj') return 'project';
  if (base === 'contents.json') return lowerRelative.includes('appicon.appiconset') ? 'app-icon-set' : 'contents';
  if (/manifest|webmanifest/.test(base)) return 'manifest';
  if (ASSET_EXTENSIONS.has(ext)) return assetRole(relative);
  return 'file';
}

function walkDirectory(root, dir, depth, surface, found) {
  if (depth > MAX_DEPTH) return;

  let entries;
  try {
    entries = readdirSync(dir, { withFileTypes: true });
  } catch {
    return;
  }

  entries.sort((a, b) => a.name.localeCompare(b.name));
  for (const entry of entries) {
    if (entry.isSymbolicLink()) continue;

    const fullPath = path.join(dir, entry.name);
    if (!isInside(root, fullPath)) continue;

    if (entry.isDirectory()) {
      if (SKIP_DIRS.has(entry.name)) continue;
      walkDirectory(root, fullPath, depth + 1, surface, found);
    } else if (entry.isFile()) {
      const relative = toPosix(path.relative(root, fullPath));
      if (!isRelevantFile(relative, surface)) continue;
      found.set(relative, {
        path: relative,
        surface,
        kind: classifyKind(relative),
        role: classifyRole(relative),
      });
    }
  }
}

function discoverFiles(root) {
  const found = new Map();
  for (const surface of SURFACES) {
    walkDirectory(root, path.join(root, SURFACE_BASE[surface]), 0, surface, found);
  }
  return [...found.values()].sort((a, b) => a.path.localeCompare(b.path));
}

function extractHtmlEvidence(relative, text, surface) {
  const fields = [];
  const references = [];

  const titleMatch = /<title\b[^>]*>([\s\S]*?)<\/title>/i.exec(text);
  if (titleMatch) {
    const value = decodeHtml(titleMatch[1]).trim();
    const line = lineNumberAt(text, titleMatch.index);
    // The product document title carries the app name. A marketing title can
    // carry a suffix, so the brand name there comes from og:site_name.
    fields.push({ key: 'title', value, role: surface === 'web' ? 'name' : 'title', line });
  }

  const metaRegex = /<meta\b[^>]*>/gi;
  let metaMatch = metaRegex.exec(text);
  while (metaMatch) {
    const attributes = parseAttributes(metaMatch[0]);
    const key = (attributes.property || attributes.name || '').toLowerCase();
    const value = attributes.content;
    if (key && value !== undefined) {
      const line = lineNumberAt(text, metaMatch.index);
      const role = key === 'og:site_name'
        || key === 'application-name'
        || key === 'apple-mobile-web-app-title'
        ? 'name'
        : 'metadata';
      fields.push({ key, value, role, line });
      if (key === 'og:image' || key === 'twitter:image' || key === 'og:logo') {
        references.push({ key, value, line });
      }
    }
    metaMatch = metaRegex.exec(text);
  }

  const linkRegex = /<link\b[^>]*>/gi;
  let linkMatch = linkRegex.exec(text);
  while (linkMatch) {
    const attributes = parseAttributes(linkMatch[0]);
    const rel = (attributes.rel || '').toLowerCase();
    const href = attributes.href;
    const relParts = rel.split(/\s+/).filter(Boolean);
    const isIcon = relParts.includes('icon') || relParts.includes('apple-touch-icon');
    const isManifest = relParts.includes('manifest');
    if (href && (isIcon || isManifest)) {
      const line = lineNumberAt(text, linkMatch.index);
      fields.push({
        key: `link:${rel}`,
        value: href,
        role: isManifest ? 'manifest-reference' : 'icon-reference',
        line,
      });
      references.push({ key: `link:${rel}`, value: href, line });
    }
    linkMatch = linkRegex.exec(text);
  }

  const imageRegex = /<img\b[^>]*>/gi;
  let imageMatch = imageRegex.exec(text);
  while (imageMatch) {
    const attributes = parseAttributes(imageMatch[0]);
    const src = attributes.src;
    const alt = attributes.alt || '';
    if (src && (/logo|brand/i.test(src) || /logo|brand/i.test(alt))) {
      const line = lineNumberAt(text, imageMatch.index);
      if (alt) {
        fields.push({ key: 'img:alt', value: alt, role: 'name', line });
      }
      references.push({ key: 'img:src', value: src, line });
    }
    imageMatch = imageRegex.exec(text);
  }

  return { fields, references, parseError: null };
}

function extractPlistEvidence(relative, text) {
  const fields = [];
  const regex = /<key>\s*([^<]+?)\s*<\/key>\s*<(string|integer|real|date)\b[^>]*>([\s\S]*?)<\/\2>/gi;
  let match = regex.exec(text);
  while (match) {
    const key = match[1].trim();
    const value = decodeHtml(match[3]).trim();
    const role = key === 'CFBundleDisplayName' || key === 'CFBundleName' ? 'name' : 'metadata';
    fields.push({
      key,
      value,
      role,
      line: lineNumberAt(text, match.index),
    });
    match = regex.exec(text);
  }
  return { fields, references: [], parseError: null };
}

function extractPbxprojEvidence(relative, text) {
  const fields = [];
  const seen = new Set();
  const wanted = [
    { name: 'INFOPLIST_KEY_CFBundleDisplayName', role: 'name' },
    { name: 'INFOPLIST_KEY_CFBundleName', role: 'name' },
    { name: 'ASSETCATALOG_COMPILER_APPICON_NAME', role: 'app-icon' },
    { name: 'PRODUCT_BUNDLE_IDENTIFIER', role: 'metadata' },
  ];

  for (const item of wanted) {
    const regex = new RegExp(`^[\\t ]*${item.name}\\s*=\\s*("([^"]*)"|([^;\\n]*))\\s*;`, 'gm');
    let match = regex.exec(text);
    while (match) {
      const value = (match[2] ?? match[3] ?? '').trim();
      if (value) {
        const id = `${item.name}=${value}`;
        if (!seen.has(id)) {
          seen.add(id);
          fields.push({
            key: item.name,
            value,
            role: item.role,
            line: lineNumberAt(text, match.index),
          });
        }
      }
      match = regex.exec(text);
    }
  }

  return { fields, references: [], parseError: null };
}

function extractJsonEvidence(relative, text) {
  let data;
  try {
    data = JSON.parse(text);
  } catch (error) {
    return { fields: [], references: [], parseError: error.message };
  }

  const fields = [];
  const references = [];
  const base = path.posix.basename(relative).toLowerCase();
  const lowerRelative = relative.toLowerCase();

  function add(key, value, role, jsonKey) {
    if (value === undefined || value === null || value === '') return;
    fields.push({ key, value: String(value), role, jsonKey });
  }

  if (base === 'package.json') {
    add('name', data.name, 'metadata', 'name');
    add('version', data.version, 'metadata', 'version');
    add('description', data.description, 'metadata', 'description');
  }

  if (base === 'manifest.json' || base === 'manifest.webmanifest' || base === 'site.webmanifest' || base === 'site.json') {
    add('name', data.name, 'name', 'name');
    add('short_name', data.short_name, 'name', 'short_name');
    add('description', data.description, 'metadata', 'description');
    add('theme_color', data.theme_color, 'metadata', 'theme_color');
    add('background_color', data.background_color, 'metadata', 'background_color');

    if (Array.isArray(data.icons)) {
      data.icons.forEach((icon, index) => {
        if (typeof icon === 'string') {
          add('icons.src', icon, 'icon-reference', `icons[${index}]`);
          references.push({ key: `icons[${index}]`, value: icon, jsonKey: `icons[${index}]` });
          return;
        }
        if (icon && typeof icon.src === 'string') {
          add('icons.src', icon.src, 'icon-reference', `icons[${index}].src`);
          references.push({ key: `icons[${index}].src`, value: icon.src, jsonKey: `icons[${index}].src` });
        }
        if (icon && icon.sizes) add('icons.sizes', icon.sizes, 'metadata', `icons[${index}].sizes`);
        if (icon && icon.type) add('icons.type', icon.type, 'metadata', `icons[${index}].type`);
      });
    }
  }

  if (base === 'contents.json' && lowerRelative.includes('appicon.appiconset') && Array.isArray(data.images)) {
    data.images.forEach((image, index) => {
      if (image && typeof image.filename === 'string') {
        add('images.filename', image.filename, 'app-icon-image', `images[${index}].filename`);
        references.push({
          key: `images[${index}].filename`,
          value: image.filename,
          jsonKey: `images[${index}].filename`,
        });
      }
      if (image && image.size) add('images.size', image.size, 'metadata', `images[${index}].size`);
      if (image && image.idiom) add('images.idiom', image.idiom, 'metadata', `images[${index}].idiom`);
    });
  }

  return { fields, references, parseError: null };
}

function extractAstroEvidence(relative, text) {
  const fields = [];
  const references = [];
  const patterns = [
    { key: 'title', role: 'title', regex: /^\s*title\s*:\s*['"`]([^'"`]+)['"`]/m },
    { key: 'og:title', role: 'metadata', regex: /^\s*ogTitle\s*:\s*['"`]([^'"`]+)['"`]/m },
    { key: 'og:image', role: 'metadata', regex: /^\s*ogImage\s*:\s*['"`]([^'"`]+)['"`]/m, reference: true },
    { key: 'description', role: 'metadata', regex: /^\s*description\s*:\s*['"`]([^'"`]+)['"`]/m },
    { key: 'name', role: 'name', regex: /^\s*(?:siteName|brandName)\s*:\s*['"`]([^'"`]+)['"`]/m },
  ];

  for (const pattern of patterns) {
    const match = pattern.regex.exec(text);
    if (!match) continue;
    const line = lineNumberAt(text, match.index);
    fields.push({ key: pattern.key, value: match[1].trim(), role: pattern.role, line });
    if (pattern.reference) {
      references.push({ key: pattern.key, value: match[1].trim(), line });
    }
  }

  return { fields, references, parseError: null };
}

function safeExists(root, relative) {
  if (!isSafeRel(relative)) return false;
  try {
    return lstatSync(path.join(root, relative)).isFile();
  } catch {
    return false;
  }
}

function resolveReference({ root, discovered, surface, sourceRel, value }) {
  const clean = stripQuery(value).trim();
  if (!clean || clean.startsWith('#')) return { status: 'ignored', candidates: [] };
  if (/^(?:[a-z][a-z0-9+.-]*:)?\/\//i.test(clean) || /^(?:data|mailto|tel):/i.test(clean)) {
    return { status: 'external', candidates: [] };
  }

  const rawCandidates = [];
  if (clean.startsWith('/')) {
    const rest = clean.replace(/^\/+/, '');
    const bases = surface === 'marketing'
      ? ['marketing-site/public', 'marketing-site', 'marketing-site/src']
      : surface === 'web'
        ? ['web/public', 'web', 'web/src']
        : ['ios'];
    for (const base of bases) rawCandidates.push(`${base}/${rest}`);
  } else {
    rawCandidates.push(path.posix.join(path.posix.dirname(sourceRel), clean));
  }

  const candidates = [];
  for (const rawCandidate of rawCandidates) {
    const normalized = path.posix.normalize(rawCandidate);
    if (!isAllowedSurfacePath(surface, normalized)) continue;
    if (!candidates.includes(normalized)) candidates.push(normalized);
  }

  if (candidates.length === 0) return { status: 'invalid', candidates: [] };

  const found = candidates.find((candidate) => discovered.has(candidate) || safeExists(root, candidate));
  return found
    ? { status: 'found', path: found, candidates }
    : { status: 'missing', candidates };
}

function roleFromReference(key, value) {
  const lowerKey = String(key).toLowerCase();
  const lowerValue = String(value || '').toLowerCase();
  if (lowerKey.includes('apple-touch') || lowerValue.includes('apple-touch')) return 'apple-touch-icon';
  if (lowerValue.includes('favicon') || lowerKey.includes('favicon')) return 'favicon';
  if (lowerValue.includes('logo') || lowerKey.includes('logo') || lowerKey.includes('img')) return 'logo';
  if (lowerKey.includes('filename')) return 'app-icon-image';
  if (lowerKey.includes('og') || lowerKey.includes('twitter') || lowerValue.includes('og-image')) return 'og-image';
  if (lowerKey.includes('icons') || lowerKey.includes('icon')) return 'app-icon';
  return 'asset';
}

function sourceRef(item) {
  const result = { path: item.source || item.path };
  if (item.line) result.line = item.line;
  if (item.jsonKey) result.jsonKey = item.jsonKey;
  return result;
}

function buildHashComparisons(assets) {
  const byRole = new Map();
  for (const asset of assets) {
    for (const role of asset.roles) {
      if (!byRole.has(role)) byRole.set(role, []);
      byRole.get(role).push(asset);
    }
  }

  return [...byRole.entries()]
    .filter(([, list]) => list.length > 1)
    .map(([role, list]) => ({
      role,
      assets: list
        .map((asset) => ({
          path: asset.path,
          surface: asset.surface,
          format: asset.format,
          sha256: asset.sha256,
        }))
        .sort((a, b) => a.path.localeCompare(b.path)),
      note: 'Hashes are evidence only. Different bytes do not prove a wrong logo.',
    }))
    .sort((a, b) => a.role.localeCompare(b.role));
}

export function auditBrandConsistency({ root = process.cwd() } = {}) {
  const absoluteRoot = path.resolve(root);
  const files = discoverFiles(absoluteRoot);
  const discovered = new Set(files.map((file) => file.path));
  const sources = [];
  const referenceRecords = [];
  const findings = [];
  const missing = [];
  const assetsByPath = new Map();

  function addFinding(finding) {
    findings.push(finding);
  }

  function addMissing(surface, role, message) {
    missing.push({ surface, role, message });
    addFinding({
      code: 'EVIDENCE_MISSING',
      severity: 'warning',
      surface,
      message,
      sources: [],
    });
  }

  function addAsset(relative, surface, role, sourcePath, location) {
    if (!isSafeRel(relative)) return;

    const existing = assetsByPath.get(relative);
    if (existing) {
      if (role && !existing.roles.includes(role)) existing.roles.push(role);
      if (sourcePath && !existing.sources.some((source) => source.path === sourcePath && source.location === location)) {
        existing.sources.push({ path: sourcePath, location: location || null });
      }
      return;
    }

    let buffer;
    try {
      buffer = readFileSync(path.join(absoluteRoot, relative));
    } catch {
      addFinding({
        code: 'ASSET_UNREADABLE',
        severity: 'warning',
        surface,
        message: `Cannot read asset ${relative}.`,
        sources: [{ path: relative }],
      });
      return;
    }

    const extension = path.posix.extname(relative).toLowerCase();
    assetsByPath.set(relative, {
      path: relative,
      surface,
      assetClass: surface === 'marketing' ? 'marketing' : 'product',
      format: extension.replace(/^\./, ''),
      bytes: buffer.length,
      sha256: createHash('sha256').update(buffer).digest('hex'),
      roles: [role || 'asset'],
      sources: [{ path: sourcePath || relative, location: location || null }],
    });
  }

  for (const file of files) {
    if (file.kind === 'asset') {
      addAsset(file.path, file.surface, file.role, file.path, null);
      continue;
    }

    let text;
    try {
      text = readFileSync(path.join(absoluteRoot, file.path), 'utf8');
    } catch {
      addFinding({
        code: 'SOURCE_UNREADABLE',
        severity: 'warning',
        surface: file.surface,
        message: `Cannot read ${file.path}.`,
        sources: [{ path: file.path }],
      });
      continue;
    }

    let parsed = { fields: [], references: [], parseError: null };
    if (file.kind === 'html') parsed = extractHtmlEvidence(file.path, text, file.surface);
    else if (file.kind === 'plist') parsed = extractPlistEvidence(file.path, text);
    else if (file.kind === 'pbxproj') parsed = extractPbxprojEvidence(file.path, text);
    else if (file.kind === 'json') parsed = extractJsonEvidence(file.path, text);
    else if (file.kind === 'astro') parsed = extractAstroEvidence(file.path, text);

    const source = {
      path: file.path,
      surface: file.surface,
      kind: file.kind,
      role: file.role,
      fields: parsed.fields,
      parseError: parsed.parseError || null,
    };

    if (source.parseError) {
      addFinding({
        code: 'JSON_PARSE_ERROR',
        severity: 'warning',
        surface: file.surface,
        message: `Cannot parse ${file.path}: ${source.parseError}`,
        sources: [{ path: file.path }],
      });
    }

    for (const reference of parsed.references) {
      referenceRecords.push({
        ...reference,
        source: file.path,
        surface: file.surface,
      });
    }

    sources.push(source);
  }

  const resolvedReferences = [];
  for (const reference of referenceRecords) {
    const result = resolveReference({
      root: absoluteRoot,
      discovered,
      surface: reference.surface,
      sourceRel: reference.source,
      value: reference.value,
    });

    const record = {
      source: reference.source,
      surface: reference.surface,
      key: reference.key,
      value: reference.value,
      location: reference.line ? `line ${reference.line}` : reference.jsonKey || null,
      status: result.status,
    };

    if (result.status === 'found') {
      record.path = result.path;
      const extension = path.posix.extname(result.path).toLowerCase();
      if (ASSET_EXTENSIONS.has(extension)) {
        addAsset(
          result.path,
          reference.surface,
          roleFromReference(reference.key, reference.value),
          reference.source,
          record.location,
        );
      }
    } else if (result.status === 'missing') {
      record.candidates = result.candidates;
      addFinding({
        code: 'REFERENCE_MISSING',
        severity: 'warning',
        surface: reference.surface,
        message: `${reference.key} points to "${reference.value}" but no file was found.`,
        sources: [sourceRef(reference)],
      });
    } else if (result.status === 'invalid') {
      addFinding({
        code: 'REFERENCE_INVALID',
        severity: 'warning',
        surface: reference.surface,
        message: `${reference.key} points outside the allowed ${reference.surface} paths: "${reference.value}".`,
        sources: [sourceRef(reference)],
      });
    }

    resolvedReferences.push(record);
  }

  const nameEvidence = [];
  for (const source of sources) {
    for (const field of source.fields) {
      if (field.role !== 'name') continue;
      nameEvidence.push({
        surface: source.surface,
        source: source.path,
        key: field.key,
        value: field.value,
        line: field.line,
        jsonKey: field.jsonKey,
      });
    }
  }

  for (const surface of SURFACES) {
    if (!nameEvidence.some((evidence) => evidence.surface === surface)) {
      addMissing(surface, 'name', `No visible name evidence for ${surface}.`);
    }
  }

  const marketingFields = sources
    .filter((source) => source.surface === 'marketing')
    .flatMap((source) => source.fields.map((field) => ({ ...field, source: source.path, surface: source.surface })));

  const ogKeys = new Set(marketingFields.filter((field) => field.key.startsWith('og:')).map((field) => field.key));
  for (const key of ['og:title', 'og:image']) {
    if (!ogKeys.has(key)) addMissing('marketing', key, `Marketing metadata is missing ${key}.`);
  }
  if (!marketingFields.some((field) => field.key === 'title')) {
    addMissing('marketing', 'title', 'Marketing page title is missing.');
  }

  const assets = [...assetsByPath.values()]
    .map((asset) => ({
      ...asset,
      roles: [...new Set(asset.roles)].sort(),
      sources: asset.sources.sort((a, b) => `${a.path}:${a.location || ''}`.localeCompare(`${b.path}:${b.location || ''}`)),
    }))
    .sort((a, b) => a.path.localeCompare(b.path));

  const assetRoles = new Map();
  for (const asset of assets) {
    if (!assetRoles.has(asset.surface)) assetRoles.set(asset.surface, new Set());
    for (const role of asset.roles) assetRoles.get(asset.surface).add(role);
  }

  const sourceRoles = new Map();
  for (const source of sources) {
    if (!sourceRoles.has(source.surface)) sourceRoles.set(source.surface, new Set());
    sourceRoles.get(source.surface).add(source.role);
  }

  function hasRole(surface, roles) {
    return roles.some((role) => assetRoles.get(surface)?.has(role) || sourceRoles.get(surface)?.has(role));
  }

  if (!hasRole('web', ['favicon', 'app-icon', 'apple-touch-icon'])) {
    addMissing('web', 'icon', 'No web favicon or app icon evidence was found.');
  }
  if (!hasRole('ios', ['app-icon', 'app-icon-image', 'app-icon-set'])) {
    addMissing('ios', 'app-icon', 'No iOS app icon evidence was found.');
  }
  if (!hasRole('marketing', ['logo', 'favicon'])) {
    addMissing('marketing', 'brand-asset', 'No marketing logo or favicon evidence was found.');
  }

  const normalizeName = (value) => String(value).trim().replace(/\s+/g, ' ').toLocaleLowerCase('en-US');
  const nameGroups = new Map();
  for (const evidence of nameEvidence) {
    const normalized = normalizeName(evidence.value);
    if (!nameGroups.has(normalized)) nameGroups.set(normalized, []);
    nameGroups.get(normalized).push(evidence);
  }

  if (nameGroups.size > 1) {
    const details = nameEvidence.map((evidence) => `${evidence.surface} "${evidence.value}"`).join('; ');
    addFinding({
      code: 'NAME_MISMATCH',
      severity: 'warning',
      message: `Visible name evidence differs across surfaces: ${details}.`,
      sources: nameEvidence.map((evidence) => sourceRef(evidence)),
    });
  } else if (nameGroups.size === 1) {
    const exactValues = new Set(nameEvidence.map((evidence) => String(evidence.value).trim()));
    if (exactValues.size > 1) {
      addFinding({
        code: 'NAME_CASE_DIFFERS',
        severity: 'info',
        message: `Visible name evidence differs only by case or spacing: ${[...exactValues].map((value) => `"${value}"`).join(', ')}.`,
        sources: nameEvidence.map((evidence) => sourceRef(evidence)),
      });
    }
  }

  const marketingTitle = marketingFields.find((field) => field.key === 'title');
  const marketingOgTitle = marketingFields.find((field) => field.key === 'og:title');
  if (marketingTitle && marketingOgTitle && normalizeName(marketingTitle.value) !== normalizeName(marketingOgTitle.value)) {
    addFinding({
      code: 'MARKETING_TITLE_OG_MISMATCH',
      severity: 'warning',
      message: `Marketing title "${marketingTitle.value}" differs from og:title "${marketingOgTitle.value}".`,
      sources: [
        sourceRef({ source: marketingTitle.source, line: marketingTitle.line, jsonKey: marketingTitle.jsonKey }),
        sourceRef({ source: marketingOgTitle.source, line: marketingOgTitle.line, jsonKey: marketingOgTitle.jsonKey }),
      ],
    });
  }

  const comparisons = buildHashComparisons(assets);
  for (const comparison of comparisons) {
    const hashes = new Set(comparison.assets.map((asset) => asset.sha256));
    if (hashes.size > 1) {
      addFinding({
        code: 'ASSET_HASH_DIFFERS',
        severity: 'info',
        message: `Comparable ${comparison.role} assets have different hashes. This is evidence only; it does not show a wrong logo.`,
        sources: comparison.assets.map((asset) => ({ path: asset.path })),
      });
    }
  }

  const sortedSources = sources.sort((a, b) => a.path.localeCompare(b.path));
  const sortedReferences = resolvedReferences.sort((a, b) => `${a.source}:${a.key}:${a.value}`.localeCompare(`${b.source}:${b.key}:${b.value}`));
  const sortedMissing = missing.sort((a, b) => `${a.surface}:${a.role}`.localeCompare(`${b.surface}:${b.role}`));
  const sortedFindings = findings.sort((a, b) => `${a.code}:${a.surface || ''}:${a.message}`.localeCompare(`${b.code}:${b.surface || ''}:${b.message}`));

  const surfaceSummary = {};
  for (const surface of SURFACES) {
    const surfaceSources = sortedSources.filter((source) => source.surface === surface);
    const surfaceAssets = assets.filter((asset) => asset.surface === surface);
    surfaceSummary[surface] = {
      sourceCount: surfaceSources.length,
      sources: surfaceSources.map((source) => source.path),
      assetCount: surfaceAssets.length,
      assets: surfaceAssets.map((asset) => asset.path),
      names: [...new Set(nameEvidence.filter((evidence) => evidence.surface === surface).map((evidence) => evidence.value))].sort(),
      missing: sortedMissing.filter((item) => item.surface === surface).map((item) => item.role),
    };
  }

  return {
    tool: 'brand-consistency-audit',
    version: REPORT_VERSION,
    root: '.',
    readOnly: true,
    surfaces: surfaceSummary,
    sources: sortedSources,
    assets,
    references: sortedReferences,
    comparisons,
    missing: sortedMissing,
    findings: sortedFindings,
    summary: {
      filesDiscovered: files.length,
      filesRead: sortedSources.length,
      assetsHashed: assets.length,
      referencesChecked: sortedReferences.length,
      missingEvidence: sortedMissing.length,
      findingCount: sortedFindings.length,
      warningCount: sortedFindings.filter((finding) => finding.severity === 'warning').length,
    },
  };
}

function main() {
  const argv = process.argv.slice(2);
  let root = process.cwd();

  for (let index = 0; index < argv.length; index += 1) {
    const arg = argv[index];
    if (arg === '--root') {
      const value = argv[index + 1];
      if (!value) {
        process.stderr.write('--root needs a directory\n');
        process.exitCode = 2;
        return;
      }
      root = value;
      index += 1;
    } else if (arg === '--help' || arg === '-h') {
      process.stdout.write('Usage: node audit-brand-consistency.mjs [--root <dir>]\n');
      return;
    } else {
      process.stderr.write(`Unknown argument: ${arg}\n`);
      process.exitCode = 2;
      return;
    }
  }

  const report = auditBrandConsistency({ root });
  process.stdout.write(`${JSON.stringify(report, null, 2)}\n`);
}

if (process.argv[1] && pathToFileURL(path.resolve(process.argv[1])).href === import.meta.url) {
  main();
}
