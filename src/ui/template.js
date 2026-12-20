import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const VIEWS_DIR = fileURLToPath(new URL('../../views/', import.meta.url));
const ESCAPES = {
  '&': '&amp;',
  '<': '&lt;',
  '>': '&gt;',
  '"': '&quot;',
  "'": '&#39;',
};
const TEMPLATE_CACHE = new Map();
const TOKEN_PATTERN = /{{#(if|each)\s+([\w.]+)}}|{{else}}|{{\/(if|each)}}/g;

function escapeHtml(value) {
  return String(value ?? '').replace(/[&<>"']/g, (character) => ESCAPES[character]);
}

function readTemplate(name) {
  if (!TEMPLATE_CACHE.has(name)) {
    TEMPLATE_CACHE.set(name, readFileSync(join(VIEWS_DIR, `${name}.html`), 'utf8'));
  }
  return TEMPLATE_CACHE.get(name);
}

function tokenize(template) {
  const tokens = [];
  let lastIndex = 0;
  for (const match of template.matchAll(TOKEN_PATTERN)) {
    if (match.index > lastIndex) {
      tokens.push({ type: 'text', value: template.slice(lastIndex, match.index) });
    }
    if (match[1]) tokens.push({ type: 'open', kind: match[1], path: match[2] });
    else if (match[0] === '{{else}}') tokens.push({ type: 'else' });
    else tokens.push({ type: 'close', kind: match[3] });
    lastIndex = match.index + match[0].length;
  }
  if (lastIndex < template.length) {
    tokens.push({ type: 'text', value: template.slice(lastIndex) });
  }
  return tokens;
}

function parseNodes(tokens, state, stopKind) {
  const nodes = [];
  while (state.index < tokens.length) {
    const token = tokens[state.index];
    if (token.type === 'close') {
      if (token.kind !== stopKind) throw new Error(`Unexpected {{/${token.kind}}}`);
      state.index += 1;
      return nodes;
    }
    if (token.type === 'else') {
      if (stopKind) return nodes;
      throw new Error('Unexpected {{else}}');
    }
    if (token.type === 'open') {
      state.index += 1;
      const thenNodes = parseNodes(tokens, state, token.kind);
      let elseNodes = [];
      if (tokens[state.index]?.type === 'else') {
        state.index += 1;
        elseNodes = parseNodes(tokens, state, token.kind);
      }
      nodes.push({ type: token.kind, path: token.path, thenNodes, elseNodes });
      continue;
    }
    nodes.push(token);
    state.index += 1;
  }
  if (stopKind) throw new Error(`Missing {{/${stopKind}}}`);
  return nodes;
}

function lookup(scopes, path) {
  if (path === 'this') return scopes.at(-1);
  for (let index = scopes.length - 1; index >= 0; index -= 1) {
    let current = scopes[index];
    for (const key of path.split('.')) {
      if (current === null || typeof current !== 'object' || !(key in current)) {
        current = undefined;
        break;
      }
      current = current[key];
    }
    if (current !== undefined) return current;
  }
  return undefined;
}

function renderText(text, scopes) {
  return text
    .replace(/\{\{\{([\w.]+)\}\}\}/g, (_, path) => String(lookup(scopes, path) ?? ''))
    .replace(/\{\{([\w.]+)\}\}/g, (_, path) => escapeHtml(lookup(scopes, path)));
}

function renderNodes(nodes, scopes) {
  let output = '';
  for (const node of nodes) {
    if (node.type === 'text') {
      output += renderText(node.value, scopes);
      continue;
    }
    const value = lookup(scopes, node.path);
    if (node.type === 'if') {
      output += renderNodes(value ? node.thenNodes : node.elseNodes, scopes);
      continue;
    }
    if (Array.isArray(value) && value.length > 0) {
      output += value.map((item) => renderNodes(node.thenNodes, [...scopes, item])).join('');
    } else {
      output += renderNodes(node.elseNodes, scopes);
    }
  }
  return output;
}

function renderString(template, data) {
  const nodes = parseNodes(tokenize(template), { index: 0 });
  return renderNodes(nodes, [data]);
}

/** Render a named view inside the layout template. */
export function renderView(name, data) {
  const body = renderString(readTemplate(name), data);
  return renderString(readTemplate('layout'), { ...data, body });
}
