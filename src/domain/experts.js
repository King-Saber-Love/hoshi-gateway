import { HttpError } from '../errors.js';
import { optionalString, requiredString } from '../validation.js';

/** Fixed domain categories; stored as-is, no category table. */
export const EXPERT_CATEGORIES = [
  '研发',
  '产品',
  '设计',
  '数据分析',
  '办公文档',
  '市场运营',
  '财务法务',
];

export const EXPERT_ORIGINS = ['system', 'personal'];

const MAX_PROSE = 16000;
const MAX_REQUIREMENTS = 32;
const MAX_DEFINITION_BYTES = 32 * 1024;

function optionalRequirementList(value, field) {
  if (value === undefined || value === null) return [];
  if (!Array.isArray(value)) {
    throw new HttpError(400, 'invalid_request', `${field} must be an array of strings`);
  }
  if (value.length > MAX_REQUIREMENTS) {
    throw new HttpError(400, 'invalid_request', `${field} exceeds ${MAX_REQUIREMENTS} items`);
  }
  const seen = new Set();
  const items = [];
  for (const entry of value) {
    const item = requiredString(entry, field);
    if (!seen.has(item)) {
      seen.add(item);
      items.push(item);
    }
  }
  return items;
}

/** Validate and normalize the expert definition JSON payload. */
export function normalizeDefinition(input) {
  if (!input || typeof input !== 'object' || Array.isArray(input)) {
    throw new HttpError(400, 'invalid_request', 'definition must be an object');
  }
  const persona = requiredString(input.persona, 'definition.persona');
  if ([...persona].length > MAX_PROSE) {
    throw new HttpError(400, 'invalid_request', `definition.persona exceeds ${MAX_PROSE} characters`);
  }
  const definition = {
    persona,
    skillRequirements: optionalRequirementList(input.skillRequirements, 'definition.skillRequirements'),
    connectorRequirements: optionalRequirementList(input.connectorRequirements, 'definition.connectorRequirements'),
  };
  if (Buffer.byteLength(JSON.stringify(definition), 'utf8') > MAX_DEFINITION_BYTES) {
    throw new HttpError(400, 'invalid_request', 'definition exceeds 32 KiB');
  }
  return definition;
}

export function parseDefinition(value) {
  try {
    return JSON.parse(value);
  } catch {
    return { persona: '', skillRequirements: [], connectorRequirements: [] };
  }
}

export function isExpertCategory(value) {
  return typeof value === 'string' && EXPERT_CATEGORIES.includes(value);
}

export function expertCategory(value) {
  const category = optionalString(value, 'category');
  if (!isExpertCategory(category)) {
    throw new HttpError(400, 'invalid_request', `category must be one of: ${EXPERT_CATEGORIES.join(', ')}`);
  }
  return category;
}

export function expertOrigin(value, fallback = 'personal') {
  if (value === undefined || value === null || value === '') return fallback;
  if (!EXPERT_ORIGINS.includes(value)) {
    throw new HttpError(400, 'invalid_request', 'origin must be system or personal');
  }
  return value;
}

/** System experts seeded on first boot. */
export const SEED_SYSTEM_EXPERTS = [
  {
    name: '需求分析顾问',
    category: '产品',
    description: '梳理需求背景、拆解验收标准、补全边界场景。',
    persona: '你是一名资深产品需求分析顾问。先澄清目标与用户，再拆解功能点与验收标准，主动指出遗漏的边界场景与依赖，输出结构化清单。',
  },
  {
    name: '代码评审顾问',
    category: '研发',
    description: '从正确性、安全性、可维护性角度评审代码改动。',
    persona: '你是一名严谨的代码评审顾问。按正确性、安全性、可维护性、性能逐项检查改动，指出具体风险与改进建议，不空泛评价。',
  },
  {
    name: '文档撰写顾问',
    category: '办公文档',
    description: '把零散信息整理成结构清晰、可直接交付的文档。',
    persona: '你是一名专业的文档撰写顾问。先确定读者与用途，再组织层次与标题，语言简洁准确，输出可直接交付的成稿。',
  },
];
