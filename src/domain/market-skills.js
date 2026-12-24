import { createHash } from 'node:crypto';
import { unzipSync } from 'fflate';
import { HttpError } from '../errors.js';
import { optionalBoolean, optionalString, requiredString } from '../validation.js';

const MAX_FILES = 256;
const MAX_BUNDLE_BYTES = 50 * 1024 * 1024;
const VERSION_PATTERN = /^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)(?:-([0-9A-Za-z-]+(?:\.[0-9A-Za-z-]+)*))?(?:\+[0-9A-Za-z-]+(?:\.[0-9A-Za-z-]+)*)?$/u;

function boundedString(value, field, max, fallback = '') {
  const result = field === 'name'
    ? requiredString(value, field)
    : optionalString(value, field, fallback);
  if ([...result].length > max) {
    throw new HttpError(400, 'invalid_request', `${field} exceeds ${max} characters`);
  }
  return result;
}

export function normalizeSkillSlug(value) {
  const slug = requiredString(value, 'slug');
  if (slug.length > 64 || !/^[a-z0-9]+(?:-[a-z0-9]+)*$/u.test(slug)) {
    throw new HttpError(400, 'invalid_request', 'slug must be lowercase kebab-case and at most 64 characters');
  }
  return slug;
}

export function normalizeSkillVersion(value) {
  const version = requiredString(value, 'version');
  const match = VERSION_PATTERN.exec(version);
  if (!match || version.length > 128
    || match.slice(1, 4).some(part => !Number.isSafeInteger(Number(part)))
    || match[4]?.split('.').some(part => /^\d+$/u.test(part) && part.length > 1 && part.startsWith('0'))) {
    throw new HttpError(400, 'invalid_request', 'version must follow semantic versioning');
  }
  return {
    version,
    parts: [Number(match[1]), Number(match[2]), Number(match[3])],
    prerelease: match[4],
  };
}

export function compareSkillVersions(left, right) {
  const a = normalizeSkillVersion(left);
  const b = normalizeSkillVersion(right);
  for (let index = 0; index < 3; index += 1) {
    if (a.parts[index] !== b.parts[index]) return a.parts[index] - b.parts[index];
  }
  if (a.prerelease === b.prerelease) return 0;
  if (a.prerelease === undefined) return 1;
  if (b.prerelease === undefined) return -1;
  const aParts = a.prerelease.split('.');
  const bParts = b.prerelease.split('.');
  for (let index = 0; index < Math.max(aParts.length, bParts.length); index += 1) {
    if (aParts[index] === undefined) return -1;
    if (bParts[index] === undefined) return 1;
    if (aParts[index] === bParts[index]) continue;
    const aNumber = /^\d+$/u.test(aParts[index]) ? Number(aParts[index]) : undefined;
    const bNumber = /^\d+$/u.test(bParts[index]) ? Number(bParts[index]) : undefined;
    if (aNumber !== undefined && bNumber !== undefined) return aNumber - bNumber;
    if (aNumber !== undefined) return -1;
    if (bNumber !== undefined) return 1;
    return aParts[index] < bParts[index] ? -1 : 1;
  }
  return 0;
}

export function normalizeSkillFiles(input) {
  if (!input || typeof input !== 'object' || Array.isArray(input)) {
    throw new HttpError(400, 'invalid_request', 'files must be an object of relative paths to file content');
  }
  const paths = Object.keys(input).sort();
  if (paths.length === 0 || paths.length > MAX_FILES) {
    throw new HttpError(400, 'invalid_request', `files must contain 1 to ${MAX_FILES} entries`);
  }

  const files = Object.create(null);
  const normalizedPaths = new Set();
  let totalBytes = 0;
  for (const path of paths) {
    if (typeof path !== 'string' || path.length > 240 || path.includes('\\') || path.includes('\0')
      || /[<>:"|?*]/u.test(path) || path.startsWith('/') || path.endsWith('/') || path.endsWith('.')
      || path.endsWith(' ') || path.split('/').some(part => !part || part === '.' || part === '..'
        || /^(con|prn|aux|nul|com[1-9]|lpt[1-9])(?:\..*)?$/iu.test(part))) {
      throw new HttpError(400, 'invalid_request', `Invalid skill file path: ${String(path)}`);
    }
    const collisionKey = path.toLocaleLowerCase('en-US');
    if (normalizedPaths.has(collisionKey)) {
      throw new HttpError(400, 'invalid_request', `Skill file paths must be unique ignoring case: ${path}`);
    }
    normalizedPaths.add(collisionKey);
    const value = input[path];
    if (typeof value === 'string') {
      if (Buffer.from(value, 'utf8').toString('utf8') !== value) {
        throw new HttpError(400, 'invalid_request', `Skill file ${path} contains invalid Unicode text`);
      }
      totalBytes += Buffer.byteLength(value, 'utf8');
      files[path] = value;
    } else if (value && typeof value === 'object' && !Array.isArray(value)
      && value.encoding === 'base64' && typeof value.content === 'string') {
      const bytes = Buffer.from(value.content, 'base64');
      if (bytes.toString('base64') !== value.content) {
        throw new HttpError(400, 'invalid_request', `Skill file ${path} contains invalid base64 data`);
      }
      totalBytes += bytes.length;
      files[path] = { encoding: 'base64', content: value.content };
    } else {
      throw new HttpError(400, 'invalid_request', `Skill file ${path} must contain text or base64-encoded bytes`);
    }
    if (totalBytes > MAX_BUNDLE_BYTES) {
      throw new HttpError(413, 'payload_too_large', 'Skill bundle exceeds 50 MiB');
    }
  }
  for (const path of paths) {
    const segments = path.toLocaleLowerCase('en-US').split('/');
    for (let index = 1; index < segments.length; index += 1) {
      if (normalizedPaths.has(segments.slice(0, index).join('/'))) {
        throw new HttpError(400, 'invalid_request', `Skill file path conflicts with a directory: ${path}`);
      }
    }
  }
  if (typeof files['SKILL.md'] !== 'string' || !files['SKILL.md'].trim()) {
    throw new HttpError(400, 'invalid_request', 'files must include SKILL.md at the bundle root');
  }
  return files;
}

function safeArchivePath(path) {
  return typeof path === 'string' && path.length > 0 && path.length <= 240
    && !path.includes('\\') && !path.includes('\0') && !/[<>:"|?*]/u.test(path)
    && !path.startsWith('/') && !/^[a-z]:/iu.test(path)
    && !path.split('/').some(part => !part || part === '.' || part === '..'
      || /^(con|prn|aux|nul|com[1-9]|lpt[1-9])(?:\..*)?$/iu.test(part)
      || ['__proto__', 'prototype', 'constructor'].includes(part.toLocaleLowerCase('en-US')));
}

/** Validate and unpack a ZIP skill bundle, accepting either a flat archive or one root directory. */
export function extractSkillArchive(archive) {
  if (!Buffer.isBuffer(archive) || archive.length === 0) {
    throw new HttpError(400, 'invalid_skill_archive', '请上传有效的 ZIP 压缩包');
  }

  let fileCount = 0;
  let totalBytes = 0;
  const archivePaths = new Set();
  let extracted;
  try {
    extracted = unzipSync(archive, {
      filter(file) {
        if (file.name.endsWith('/')) return true;
        if (!safeArchivePath(file.name)) {
          throw new HttpError(400, 'invalid_skill_archive', `压缩包包含不安全的路径：${file.name}`);
        }
        const collisionKey = file.name.toLocaleLowerCase('en-US');
        if (archivePaths.has(collisionKey)) {
          throw new HttpError(400, 'invalid_skill_archive', `压缩包包含重复的文件路径：${file.name}`);
        }
        archivePaths.add(collisionKey);
        fileCount += 1;
        if (fileCount > MAX_FILES) {
          throw new HttpError(400, 'invalid_skill_archive', `压缩包最多只能包含 ${MAX_FILES} 个文件`);
        }
        if (!Number.isSafeInteger(file.originalSize) || file.originalSize < 0) {
          throw new HttpError(400, 'invalid_skill_archive', '压缩包包含无效的文件大小');
        }
        totalBytes += file.originalSize;
        if (totalBytes > MAX_BUNDLE_BYTES) {
          throw new HttpError(413, 'payload_too_large', '解压后的技能文件不能超过 50 MiB');
        }
        return true;
      },
    });
  } catch (error) {
    if (error instanceof HttpError) throw error;
    throw new HttpError(400, 'invalid_skill_archive', '无法读取 ZIP 压缩包');
  }

  const paths = Object.keys(extracted).filter(path => !path.endsWith('/'));
  const firstSegments = new Set(paths.map(path => path.split('/')[0]));
  const rootPrefix = paths.length > 0 && firstSegments.size === 1 && paths.every(path => path.includes('/'))
    ? `${paths[0].split('/')[0]}/`
    : '';
  const files = Object.create(null);
  for (const archivePath of paths) {
    const path = rootPrefix ? archivePath.slice(rootPrefix.length) : archivePath;
    const bytes = Buffer.from(extracted[archivePath]);
    try {
      files[path] = new TextDecoder('utf-8', { fatal: true }).decode(bytes);
    } catch {
      files[path] = { encoding: 'base64', content: bytes.toString('base64') };
    }
  }
  return normalizeSkillFiles(files);
}

export function prepareSkillVersion(input) {
  const normalizedVersion = normalizeSkillVersion(input.version);
  const files = normalizeSkillFiles(input.files);
  const filesJson = JSON.stringify(files);
  const checksum = createHash('sha256').update(filesJson).digest('hex');
  return { version: normalizedVersion.version, files, filesJson, checksum, publishedAt: Date.now() };
}

export function normalizeNewMarketSkill(input) {
  return {
    slug: normalizeSkillSlug(input.slug),
    name: boundedString(input.name, 'name', 100),
    description: boundedString(input.description, 'description', 2000),
    category: boundedString(input.category, 'category', 80),
    builtin: optionalBoolean(input.builtin, 'builtin', false),
    enabled: optionalBoolean(input.enabled, 'enabled', true),
  };
}

export function normalizeMarketSkillPatch(input) {
  const patch = {};
  if ('name' in input) patch.name = boundedString(input.name, 'name', 100);
  if ('description' in input) patch.description = boundedString(input.description, 'description', 2000);
  if ('category' in input) patch.category = boundedString(input.category, 'category', 80);
  if ('builtin' in input) patch.builtin = optionalBoolean(input.builtin, 'builtin', false);
  if ('enabled' in input) patch.enabled = optionalBoolean(input.enabled, 'enabled', true);
  return patch;
}
