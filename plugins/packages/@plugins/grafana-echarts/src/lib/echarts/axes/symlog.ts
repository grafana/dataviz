// The symlog scale of a value axis, as core Time series (the `asinh` distribution of uPlot):
// https://github.com/leeoniya/uPlot/blob/master/src/utils.js
// ECharts has no symlog axis. The series draw the symlog positions of their values on a value axis, and the axis
// puts its range and its ticks at the positions of the values.
// https://echarts.apache.org/en/option.html#yAxis.type

/** The symlog position of a value: linear near zero, logarithmic above the linear threshold. */
export function toSymlog(value: number, threshold: number): number {
  return Math.asinh(value / threshold);
}

/** The value of a symlog position. Twelve significant digits round away the float error of the inverse. */
export function fromSymlog(position: number, threshold: number): number {
  return Number((Math.sinh(position) * threshold).toPrecision(12));
}

/** The editor has the bases 2 and 10. A base of 1 or less in the panel JSON has no powers, so it is 2. */
const validBase = (base: number) => (base > 1 ? base : 2);

/**
 * The range of a symlog axis for a data extent, as `uPlot.rangeAsinh` with full magnitudes: each end moves to a
 * power of the base, away from the data. An end at zero stays at zero.
 */
export function getSymlogRange(min: number, max: number, logBase: number): [number, number] {
  const base = validBase(logBase);
  if (min === max) {
    [min, max] = min < 0 ? [min * base, max / base] : [min / base, max * base];
  }
  const log = base === 10 ? Math.log10 : Math.log2;
  const end = (value: number, grow: boolean) =>
    value === 0 ? 0 : Math.sign(value) * base ** (grow ? Math.ceil : Math.floor)(log(Math.abs(value)));
  return [end(min, min < 0), end(max, max > 0)];
}

/**
 * The tick values of a symlog axis: zero, and each power of the base from the linear threshold, on the two sides
 * of zero. ECharts draws only the ticks in the range of the axis.
 * shortcut: a base of 10 has no ticks between the powers (core has 2 to 9 with no label), add them if a user asks.
 */
export function getSymlogTicks(threshold: number, logBase: number): number[] {
  const base = validBase(logBase);
  const ticks = [0];
  for (let power = base ** Math.ceil(Math.log(threshold) / Math.log(base) - 1e-9); power < Infinity; power *= base) {
    ticks.push(power, -power);
  }
  return ticks;
}
