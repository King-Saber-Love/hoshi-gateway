import { HttpError } from './errors.js';

const MAX_BODY_BYTES = 1024 * 1024;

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

function readRaw(req) {
  return new Promise((resolve, reject) => {
    let raw = '';
    let settled = false;
    const fail = (error) => {
      if (!settled) {
        settled = true;
        reject(error);
      }
    };
    req.on('data', (chunk) => {
      raw += chunk;
      if (Buffer.byteLength(raw) > MAX_BODY_BYTES) {
        fail(new HttpError(413, 'payload_too_large', 'Request body exceeds 1 MiB'));
        req.destroy();
      }
    });
    req.on('end', () => {
      if (settled) return;
      settled = true;
      resolve(raw);
    });
    req.on('error', fail);
  });
}

/** Read and parse a JSON request body. */
export async function readJson(req) {
  const raw = await readRaw(req);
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
export async function readForm(req) {
  const raw = await readRaw(req);
  const params = new URLSearchParams(raw);
  return Object.fromEntries(params.entries());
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
