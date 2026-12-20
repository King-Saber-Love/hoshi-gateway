import {
  DEFAULT_PROVIDER_TYPE,
  providerTypeLabel,
  providerTypeOptions,
} from '../domain/provider-types.js';
import { renderView } from './template.js';

/** Build the administrator login HTML. */
export function loginPage(options = {}) {
  const error = typeof options === 'string' ? options : options.error ?? '';
  return renderView('login', { title: '登录', error });
}

/** Build the dashboard HTML. */
export function dashboardPage({ user, counts, configPath }) {
  return renderView('dashboard', { title: '总览', user, counts, configPath });
}

/** Build the users list HTML. */
export function usersPage({ user, users }) {
  return renderView('users', {
    title: '用户管理',
    user,
    users: users.map((item) => ({
      ...item,
      roleLabel: item.role === 'admin' ? '管理员' : '普通用户',
    })),
  });
}

/** Build the user create/edit HTML. */
export function userFormPage({ user, values = {} }) {
  const editing = Boolean(values.id);
  return renderView('user-form', {
    title: editing ? '编辑用户' : '新建用户',
    user,
    values,
    editing,
    action: editing ? `/admin/users/${encodeURIComponent(values.id)}/edit` : '/admin/users',
    roleUserSelected: (values.role ?? 'user') === 'user',
    roleAdminSelected: values.role === 'admin',
  });
}

/** Build the providers list HTML. */
export function providersPage({ user, providers }) {
  return renderView('providers', {
    title: '供应商管理',
    user,
    providers: providers.map((provider) => ({
      ...provider,
      typeLabel: providerTypeLabel(provider.type),
      modelsLabel: (provider.models ?? []).join(', '),
    })),
  });
}

/** Build the provider create/edit HTML. */
export function providerFormPage({ user, values = {} }) {
  const editing = Boolean(values.id);
  return renderView('provider-form', {
    title: editing ? '编辑供应商' : '新建供应商',
    user,
    values: {
      type: DEFAULT_PROVIDER_TYPE,
      ...values,
      modelsText: values.modelsText ?? (values.models ?? []).join('\n'),
    },
    providerTypes: providerTypeOptions(values.type ?? DEFAULT_PROVIDER_TYPE),
    editing,
    action: editing ? `/admin/providers/${encodeURIComponent(values.id)}/edit` : '/admin/providers',
  });
}

/** Build the key list HTML. */
export function keysPage({ user, keys, users: people, providers }) {
  const userNames = new Map(people.map((item) => [item.id, item.username]));
  const providerNames = new Map(providers.map((item) => [item.id, item.name]));
  return renderView('keys', {
    title: '密钥管理',
    user,
    keys: keys.map((key) => ({
      ...key,
      userName: userNames.get(key.userId) ?? key.userId,
      providerName: providerNames.get(key.providerId) ?? key.providerId,
    })),
  });
}

/** Build the key assignment HTML. */
export function keyFormPage({ user, users: people, providers }) {
  return renderView('key-form', { title: '分配密钥', user, users: people, providers });
}

/** Build the plugins list HTML. */
export function pluginsPage({ user, plugins }) {
  return renderView('plugins', { title: '插件管理', user, plugins });
}

/** Build the plugin create/edit HTML. */
export function pluginFormPage({ user, values = {} }) {
  const editing = Boolean(values.id);
  return renderView('plugin-form', {
    title: editing ? '编辑插件' : '新建插件',
    user,
    values,
    editing,
    action: editing ? `/admin/plugins/${encodeURIComponent(values.id)}/edit` : '/admin/plugins',
  });
}
