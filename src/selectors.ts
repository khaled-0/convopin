import defaults from './selectors-v1.json' with { type: 'json' };

export { defaults };
export const cacheKey = 'convopin:selectors:v1';

// Only interpolate individual tokens into selectors defined by the extension.
export function validSelectors(value: unknown): value is typeof defaults {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return false;
  const fields = Object.entries(defaults);
  return Object.keys(value).length === fields.length && fields.every(([key, fallback]) => {
    const token = (value as Record<string, unknown>)[key];
    return typeof token === 'string' && /^[a-z][a-z0-9_-]{0,79}$/.test(token) &&
      (!fallback.startsWith('data-') || token.startsWith('data-'));
  });
}
