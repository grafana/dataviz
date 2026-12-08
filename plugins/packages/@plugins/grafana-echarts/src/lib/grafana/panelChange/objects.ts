// The helpers that the adapters share.
import type { MatcherConfig } from '@grafana/data';

/** The standard field options: the cartesian panel and the stat panel keep all of them. */
export const STANDARD_KEYS = [
  'color',
  'decimals',
  'displayName',
  'fieldMinMax',
  'filterable',
  'links',
  'mappings',
  'max',
  'min',
  'noValue',
  'thresholds',
  'unit',
];

/** A plain object: not `null` and not an array. */
export const isObject = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

/** A field matcher: https://grafana.com/docs/grafana/latest/panels-visualizations/configure-overrides/ */
export const isMatcher = (value: unknown): value is MatcherConfig => isObject(value) && typeof value.id === 'string';

/** A copy of each present key of `from` in `keys`. */
export const pick = (from: Record<string, unknown>, keys: string[]) =>
  Object.fromEntries(keys.filter((key) => from[key] !== undefined).map((key) => [key, structuredClone(from[key])]));
