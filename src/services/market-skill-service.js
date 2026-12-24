import {
  compareSkillVersions,
  normalizeMarketSkillPatch,
  normalizeNewMarketSkill,
  normalizeSkillSlug,
  prepareSkillVersion,
} from '../domain/market-skills.js';
import { HttpError } from '../errors.js';
import { newId } from '../ids.js';

/** Market skill catalog with immutable published versions. */
export function createMarketSkillService({ marketSkills }) {
  function create(input) {
    const skill = normalizeNewMarketSkill(input);
    const version = prepareSkillVersion(input);
    if (marketSkills.findBySlug(skill.slug)) {
      throw new HttpError(409, 'skill_slug_exists', 'A skill with this slug already exists');
    }
    const now = Date.now();
    return marketSkills.insert({
      ...skill,
      id: newId('skill'),
      createdAt: now,
      updatedAt: now,
    }, version);
  }

  function list({ enabledOnly = false } = {}) {
    return marketSkills.list({ enabledOnly });
  }

  function get(slug, { includeDisabled = false } = {}) {
    const normalizedSlug = normalizeSkillSlug(slug);
    const skill = marketSkills.findBySlug(normalizedSlug);
    if (!skill || (!includeDisabled && !skill.enabled)) {
      throw new HttpError(404, 'skill_not_found', 'Skill not found');
    }
    return skill;
  }

  function getBundle(slug, options = {}) {
    const skill = get(slug, options);
    const version = marketSkills.getVersion(skill.id, skill.version);
    if (!version) throw new Error(`Latest skill version is missing for ${skill.slug}`);
    return { ...skill, files: version.files, publishedAt: version.publishedAt };
  }

  function update(slug, input) {
    const skill = get(slug, { includeDisabled: true });
    const patch = normalizeMarketSkillPatch(input);
    let version;
    if (input.version !== undefined || input.files !== undefined) {
      version = prepareSkillVersion(input);
      if (compareSkillVersions(version.version, skill.version) <= 0) {
        throw new HttpError(409, 'skill_version_not_newer', 'Published skill version must be newer than the current version');
      }
    }
    if (version) {
      return marketSkills.publishVersion(skill.id, version, patch);
    }
    if (Object.keys(patch).length > 0) marketSkills.update(skill.id, patch);
    return marketSkills.findById(skill.id);
  }

  function remove(slug) {
    const skill = get(slug, { includeDisabled: true });
    marketSkills.remove(skill.id);
  }

  function count() {
    return marketSkills.count();
  }

  return { create, list, get, getBundle, update, remove, count };
}
