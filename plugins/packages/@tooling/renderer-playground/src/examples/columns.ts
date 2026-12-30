import type { Column } from './catalog.ts';
export const numbers = (name: string, values: number[]): Column => ({ name, values, type: 'number', config: {} });
export const labels = (name: string, values: string[]): Column => ({ name, values, type: 'string', config: {} });
export const samples = (count: number, fn: (i: number) => number) => Array.from({ length: count }, (_, i) => fn(i));
export const time = (from: number, to: number, count: number): Column => ({
  name: 'Time',
  type: 'time',
  config: {},
  values: samples(count, (i) => from + (i * (to - from)) / (count - 1)),
});
