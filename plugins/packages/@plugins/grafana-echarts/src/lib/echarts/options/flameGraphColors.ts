import { colorManipulator, type GrafanaTheme2 } from '@grafana/data';
import { type DiffShares } from 'lib/echarts/converters/hierarchy';

// The colors of core Flame graph, so a profile has the same colors in both panels.
// https://github.com/grafana/grafana/blob/main/packages/grafana-flamegraph/src/FlameGraph/colors.ts

const PACKAGE_COLORS = [
  'hsl(24, 69%, 60%)',
  'hsl(34, 65%, 65%)',
  'hsl(194, 52%, 61%)',
  'hsl(163, 45%, 55%)',
  'hsl(211, 48%, 60%)',
  'hsl(246, 40%, 65%)',
  'hsl(305, 63%, 79%)',
  'hsl(47, 100%, 73%)',
  'rgb(183, 219, 171)',
  'rgb(244, 213, 152)',
  'rgb(78, 146, 249)',
  'rgb(249, 186, 143)',
  'rgb(242, 145, 145)',
  'rgb(130, 181, 216)',
  'rgb(229, 168, 226)',
  'rgb(174, 162, 224)',
  'rgb(154, 196, 138)',
  'rgb(242, 201, 109)',
  'rgb(101, 197, 219)',
  'rgb(249, 147, 78)',
  'rgb(234, 100, 96)',
  'rgb(81, 149, 206)',
  'rgb(214, 131, 206)',
  'rgb(128, 110, 183)',
];

// The light theme adds 15% of 255 to each channel, as tinycolor `brighten(15)` in core.
const LIGHT_PACKAGE_COLORS = PACKAGE_COLORS.map((color) => {
  const channels = (color.startsWith('hsl') ? colorManipulator.hslToRgb(color) : color).match(/\d+/g) ?? [];
  return `rgb(${channels.map((channel) => Math.min(255, Number(channel) + 38)).join(', ')})`;
});

// The package of a frame name, for the profilers of Pyroscope. The first match wins.
const PACKAGE_MATCHERS = [
  /^(?<packageName>([^/]*\/)*)(?<filename>.*\.php+)(?<line_info>.*)$/,
  /^(?<packageName>([^/]*\/)*)(?<filename>.*\.py+)(?<line_info>.*)$/,
  /^(?<packageName>([^/]*\/)*)(?<filename>.*\.rb+)(?<line_info>.*)$/,
  /^(\.\/node_modules\/)?(?<packageName>[^/]*)(?<filename>.*\.?(jsx?|tsx?)?):(?<functionName>.*):(?<line_info>.*)$/,
  /^(?<packageName>.*?\/.*?\.|.*?\.|.+)(?<functionName>.*)$/,
  /^(?<packageName>.+\/)(?<filename>.+\.)(?<functionName>.+)$/,
  /^(?<packageName>.+)\.(.+)\.(.+)\(.*\)$/,
  /^(?<packageName>.+?):.*$/,
  /^(?<packageName>[^:]+)/,
  /^(?<packageName>.+)$/,
];

// Change in share: decrease, no change, increase.
const DIFF_COLORS = [
  [0, 170, 0],
  [148, 142, 142],
  [200, 0, 0],
];

/** MurmurHash3 (x86, 32 bit) of the low byte of each character, as core hashes a package name. */
function murmur3(key: string): number {
  const byte = (index: number) => key.charCodeAt(index) & 0xff;
  const rotate = (x: number, bits: number) => (x << bits) | (x >>> (32 - bits));
  const mix = (k: number) => Math.imul(rotate(Math.imul(k, 0xcc9e2d51), 15), 0x1b873593);
  const tail = key.length & ~3;
  let hash = 0;
  for (let i = 0; i < tail; i += 4) {
    hash ^= mix(byte(i) | (byte(i + 1) << 8) | (byte(i + 2) << 16) | (byte(i + 3) << 24));
    hash = (Math.imul(rotate(hash, 13), 5) + 0xe6546b64) | 0;
  }
  let k = 0;
  for (let i = key.length - 1; i >= tail; i--) {
    k = (k << 8) | byte(i);
  }
  hash ^= mix(k) ^ key.length;
  hash = Math.imul(hash ^ (hash >>> 16), 0x85ebca6b);
  hash = Math.imul(hash ^ (hash >>> 13), 0xc2b2ae35);
  return (hash ^ (hash >>> 16)) >>> 0;
}

/** The package of a frame name, or an empty name. */
function getPackageName(name: string): string {
  for (const matcher of PACKAGE_MATCHERS) {
    const match = matcher.exec(name);
    if (match) {
      return match.groups?.packageName ?? '';
    }
  }
  return '';
}

/** The color of the package of a frame, so the functions of one package have one color. */
export function getPackageColor(name: string, theme: GrafanaTheme2): string {
  const colors = theme.isLight ? LIGHT_PACKAGE_COLORS : PACKAGE_COLORS;
  return colors[murmur3(getPackageName(name)) % colors.length];
}

/**
 * The color of a frame of a diff profile (see `getDiffShares`): green when its share decreases, gray when the share
 * does not change or a side has no data, red when the share increases. As in core, the scale goes on after +100%:
 * a larger increase is a brighter red, up to the red of a frame that only the comparison profile has.
 */
export function getDiffColor({ change = 0 }: DiffShares): string {
  const ratio = Math.abs(change) / 100;
  const to = DIFF_COLORS[change < 0 ? 0 : 2];
  const channels = DIFF_COLORS[1].map((from, index) => from + (to[index] - from) * ratio);
  return `rgb(${channels.map((channel) => Math.min(255, Math.max(0, Math.round(channel)))).join(', ')})`;
}
