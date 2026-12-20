/** Supported model provider protocol types. */
export const PROVIDER_TYPES = Object.freeze([
  { value: 'deepseek', label: 'DeepSeek' },
  { value: 'openai-compatible', label: 'OpenAI 兼容' },
  { value: 'anthropic', label: 'Anthropic' },
  { value: 'custom', label: '自定义' },
]);

export const DEFAULT_PROVIDER_TYPE = 'custom';

const VALUES = new Set(PROVIDER_TYPES.map((item) => item.value));

/** Check whether a provider type is supported. */
export function isProviderType(value) {
  return VALUES.has(value);
}

/** Get the Chinese label for a provider type. */
export function providerTypeLabel(value) {
  return PROVIDER_TYPES.find((item) => item.value === value)?.label ?? value;
}

/** Build select options with the current type selected. */
export function providerTypeOptions(selected) {
  return PROVIDER_TYPES.map((item) => ({ ...item, selected: item.value === selected }));
}
