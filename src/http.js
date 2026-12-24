import Busboy from 'busboy';
import { HttpError } from './errors.js';

const DEFAULT_MAX_BODY_BYTES = 1024 * 1024;

/** Send a JSON response. */
export function sendJson(res, status, body) {
  const payload = JSON.stringify(body);
  res.writeHead(status, {
    'content-type': 'application/json; charset=utf-8',
    'content-length': Buffer.byteLength(payload),
  });
  res.end(payload);
}

/** Send an HTML response. */
export function sendHtml(res, status, html) {
  sendText(res, status, html, 'text/html; charset=utf-8');
}

/** Send a text response with an explicit content type. */
export function sendText(res, status, body, contentType) {
  res.writeHead(status, {
    'content-type': contentType,
    'content-length': Buffer.byteLength(body),
  });
  res.end(body);
}

/** Send an empty successful response. */
export function sendNoContent(res) {
  res.writeHead(204);
  res.end();
}

/** Send a redirect response. */
export function sendRedirect(res, location, status = 303) {
  res.writeHead(status, { location, 'content-length': 0 });
  res.end();
}

/** Send a structured error response. */
export function sendError(res, error) {
  const isHttpError = error instanceof HttpError;
  const status = isHttpError ? error.status : 500;
  if (!isHttpError) console.error('[hoshi-gateway] unhandled error:', error);
  sendJson(res, status, {
    error: isHttpError ? error.code : 'internal_error',
    message: status === 500 ? 'Internal server error' : error.message,
  });
}

function readRaw(req, maxBytes = DEFAULT_MAX_BODY_BYTES) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    let size = 0;
    let settled = false;
    const fail = (error) => {
      if (!settled) {
        settled = true;
        reject(error);
      }
    };
    req.on('data', (chunk) => {
      size += chunk.length;
      if (size > maxBytes) {
        fail(new HttpError(413, 'payload_too_large', `Request body exceeds ${Math.floor(maxBytes / 1024 / 1024)} MiB`));
        req.destroy();
        return;
      }
      chunks.push(chunk);
    });
    req.on('end', () => {
      if (settled) return;
      settled = true;
      resolve(Buffer.concat(chunks).toString('utf8'));
    });
    req.on('error', fail);
  });
}

/** Read and parse a JSON request body. */
export async function readJson(req, { maxBytes = DEFAULT_MAX_BODY_BYTES } = {}) {
  const raw = await readRaw(req, maxBytes);
  if (!raw.trim()) return {};
  try {
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
      throw new Error('not an object');
    }
    return parsed;
  } catch {
    throw new HttpError(400, 'invalid_json', 'Request body must be a JSON object');
  }
}

/** Read and parse an URL-encoded form body. */
export async function readForm(req, { maxBytes = DEFAULT_MAX_BODY_BYTES } = {}) {
  const raw = await readRaw(req, maxBytes);
  const params = new URLSearchParams(raw);
  return Object.fromEntries(params.entries());
}

/** Read a bounded multipart form with at most one uploaded skill archive. */
export async function readMultipartForm(req, { maxFileBytes = 50 * 1024 * 1024 } = {}) {
  return new Promise((resolve, reject) => {
    let settled = false;
    const fields = Object.create(null);
    let archive;
    const fail = (error) => {
      if (!settled) {
        settled = true;
        reject(error);
      }
    };

    let parser;
    try {
      parser = Busboy({
        headers: req.headers,
        limits: { fileSize: maxFileBytes, files: 1, fields: 16, parts: 17, fieldSize: 8192 },
      });
    } catch {
      fail(new HttpError(400, 'invalid_multipart', 'Request body must be a multipart form'));
      return;
    }

    parser.on('field', (name, value, info) => {
      if (info.valueTruncated) {
        fail(new HttpError(413, 'payload_too_large', 'Form field is too large'));
      } else if (Object.hasOwn(fields, name)) {
        fail(new HttpError(400, 'invalid_multipart', `Duplicate form field: ${name}`));
      } else if (name === 'archive') {
        fail(new HttpError(400, 'invalid_multipart', 'The archive field must be a file'));
      } else {
        fields[name] = value;
      }
    });

    parser.on('file', (name, stream, info) => {
      if (name !== 'archive' || archive !== undefined) {
        stream.resume();
        fail(new HttpError(400, 'invalid_multipart', 'Upload exactly one archive file'));
        return;
      }
      if (!info.filename) {
        archive = null;
        stream.resume();
        return;
      }
      const chunks = [];
      stream.on('data', chunk => chunks.push(chunk));
      stream.on('limit', () => {
        fail(new HttpError(413, 'payload_too_large', 'Skill archive exceeds 50 MiB'));
      });
      stream.on('end', () => {
        archive = {
          filename: info.filename,
          mimeType: info.mimeType,
          buffer: Buffer.concat(chunks),
        };
      });
    });

    parser.on('filesLimit', () => fail(new HttpError(400, 'invalid_multipart', 'Upload exactly one archive file')));
    parser.on('fieldsLimit', () => fail(new HttpError(400, 'invalid_multipart', 'Too many form fields')));
    parser.on('partsLimit', () => fail(new HttpError(400, 'invalid_multipart', 'Too many multipart fields')));
    parser.on('error', () => fail(new HttpError(400, 'invalid_multipart', 'Invalid multipart form')));
    parser.on('close', () => {
      if (!settled) {
        settled = true;
        resolve({ fields, archive });
      }
    });
    req.on('aborted', () => fail(new HttpError(400, 'invalid_multipart', 'Upload was interrupted')));
    req.on('error', fail);
    req.pipe(parser);
  });
}

/** Extract a bearer token from the Authorization header. */
export function bearerToken(req) {
  const header = req.headers.authorization;
  if (typeof header !== 'string' || !/^Bearer\s+\S/i.test(header)) return null;
  return header.replace(/^Bearer\s+/i, '').trim();
}

/** Parse request cookies. */
export function parseCookies(req) {
  const header = req.headers.cookie;
  if (typeof header !== 'string') return {};
  const cookies = {};
  for (const part of header.split(';')) {
    const index = part.indexOf('=');
    if (index < 0) continue;
    const name = part.slice(0, index).trim();
    const value = part.slice(index + 1).trim();
    try {
      cookies[name] = decodeURIComponent(value);
    } catch {
      cookies[name] = value;
    }
  }
  return cookies;
}

/** Read one cookie value. */
export function getCookie(req, name) {
  return parseCookies(req)[name] ?? null;
}

/** Write a response cookie. */
export function setCookie(res, name, value, { httpOnly = true, sameSite = 'Lax', maxAge, path = '/' } = {}) {
  const parts = [`${name}=${encodeURIComponent(value)}`, `Path=${path}`, `SameSite=${sameSite}`];
  if (maxAge !== undefined) parts.push(`Max-Age=${maxAge}`);
  if (httpOnly) parts.push('HttpOnly');
  res.setHeader('Set-Cookie', parts.join('; '));
}

/** Clear a response cookie. */
export function clearCookie(res, name) {
  setCookie(res, name, '', { maxAge: 0 });
}

export { HttpError } from './errors.js';
