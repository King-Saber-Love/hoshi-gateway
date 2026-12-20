import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

import { HttpError, sendError, sendJson, sendRedirect, sendText } from './http.js';
import { handleAdmin } from './routes/admin.js';
import { handleClient } from './routes/client.js';
import { handleUi } from './routes/ui.js';

const ADMIN_CSS_PATH = fileURLToPath(new URL('../public/admin.css', import.meta.url));

/** Create the HTTP request router for a gateway context. */
export function createRouter(context) {
  return async function route(req, res) {
    try {
      const url = new URL(req.url ?? '/', 'http://localhost');
      const path = url.pathname.replace(/\/+$/, '') || '/';
      const method = req.method ?? 'GET';

      if (method === 'GET' && path === '/') {
        return sendRedirect(res, '/admin');
      }
      if (method === 'GET' && path === '/healthz') {
        return sendJson(res, 200, { ok: true });
      }
      if (method === 'GET' && path === '/assets/admin.css') {
        return sendText(res, 200, readFileSync(ADMIN_CSS_PATH, 'utf8'), 'text/css; charset=utf-8');
      }
      if (path.startsWith('/admin')) {
        return await handleUi(req, res, context, path, method);
      }
      if (await handleClient(req, res, context, path, method)) return;
      if (path.startsWith('/api/v1/admin/')) {
        return await handleAdmin(req, res, context, url, path, method);
      }
      throw new HttpError(404, 'not_found', 'Route not found');
    } catch (error) {
      return sendError(res, error);
    }
  };
}
