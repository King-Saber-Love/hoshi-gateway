import { HttpError } from '../errors.js';
import { newId } from '../ids.js';
import { optionalBoolean, optionalString, requiredString } from '../validation.js';

function pluginGithubUrl(value) {
  const url = optionalString(value, 'githubUrl');
  if (url && !/^https:\/\/github\.com\/[^/\s]+\/[^/\s]+\/?$/.test(url)) {
    throw new HttpError(400, 'invalid_request', 'githubUrl must be an https://github.com/owner/repo URL');
  }
  return url;
}

/** Plugin administration. */
export function createPluginService({ plugins }) {
  function list() {
    return plugins.list();
  }

  function get(id) {
    const plugin = plugins.findById(id);
    if (!plugin) throw new HttpError(404, 'plugin_not_found', 'Plugin not found');
    return plugin;
  }

  function create(input) {
    const now = Date.now();
    return plugins.insert({
      id: newId('plg'),
      name: requiredString(input.name, 'name'),
      version: requiredString(input.version, 'version'),
      description: optionalString(input.description, 'description'),
      githubUrl: pluginGithubUrl(input.githubUrl),
      manifestUrl: optionalString(input.manifestUrl, 'manifestUrl'),
      checksum: optionalString(input.checksum, 'checksum'),
      enabled: optionalBoolean(input.enabled, 'enabled', true),
      required: optionalBoolean(input.required, 'required', false),
      createdAt: now,
      updatedAt: now,
    });
  }

  function update(id, patch) {
    get(id);
    const next = {};
    if ('name' in patch) next.name = requiredString(patch.name, 'name');
    if ('version' in patch) next.version = requiredString(patch.version, 'version');
    if ('description' in patch) next.description = optionalString(patch.description, 'description');
    if ('githubUrl' in patch) next.githubUrl = pluginGithubUrl(patch.githubUrl);
    if ('manifestUrl' in patch) next.manifestUrl = optionalString(patch.manifestUrl, 'manifestUrl');
    if ('checksum' in patch) next.checksum = optionalString(patch.checksum, 'checksum');
    if ('enabled' in patch) next.enabled = optionalBoolean(patch.enabled, 'enabled', true);
    if ('required' in patch) next.required = optionalBoolean(patch.required, 'required', false);
    return plugins.update(id, next);
  }

  function remove(id) {
    get(id);
    plugins.remove(id);
  }

  return { list, get, create, update, remove };
}
