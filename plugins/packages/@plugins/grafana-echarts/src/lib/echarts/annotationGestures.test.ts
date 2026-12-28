import { type EChartsType } from 'lib/echarts/echarts';
import {
  draftFromRange,
  isAnnotationGesture,
  timeAtPixel,
  timeAtSingleAxisPixel,
} from 'lib/echarts/annotationGestures';

describe('isAnnotationGesture', () => {
  it.each([
    [{ ctrlKey: true, metaKey: false }, true],
    [{ ctrlKey: false, metaKey: true }, true],
    [{ ctrlKey: false, metaKey: false }, false],
    [undefined, false],
  ])('%p is %p', (event, expected) => {
    expect(isAnnotationGesture(event)).toBe(expected);
  });
});

/** A chart whose first grid spans x 50..350, and whose x-axis maps a pixel to `pixel * 10`. */
const fakeChart = ({ disposed = false, value = (x: number): unknown => x * 10 } = {}) =>
  ({
    isDisposed: () => disposed,
    containPixel: (_finder: unknown, [x]: [number, number]) => x >= 50 && x <= 350,
    convertFromPixel: (_finder: unknown, x: number) => value(x),
  }) as unknown as EChartsType;

describe('timeAtPixel', () => {
  it('gives the x-axis value at a pixel in the grid', () => {
    expect(timeAtPixel(fakeChart(), 100, 20)).toBe(1000);
  });

  it('gives null out of the grid', () => {
    expect(timeAtPixel(fakeChart(), 10, 20)).toBeNull();
  });

  it('gives null for a disposed chart', () => {
    expect(timeAtPixel(fakeChart({ disposed: true }), 100, 20)).toBeNull();
  });

  it('gives null when the axis gives no finite number', () => {
    expect(timeAtPixel(fakeChart({ value: () => NaN }), 100, 20)).toBeNull();
    expect(timeAtPixel(fakeChart({ value: () => 'a' }), 100, 20)).toBeNull();
  });
});

/** A chart whose first single axis maps a pixel to a `[time]` tuple. */
const fakeSingleAxisChart = ({ disposed = false, value = (): unknown => [1000] } = {}) =>
  ({
    isDisposed: () => disposed,
    containPixel: (_finder: unknown, [x, y]: [number, number]) => x >= 50 && x <= 350 && y >= 10 && y <= 200,
    convertFromPixel: (_finder: unknown, _point: [number, number]) => value(),
  }) as unknown as EChartsType;

describe('timeAtSingleAxisPixel', () => {
  it('gives the single-axis value at a pixel in its rect', () => {
    expect(timeAtSingleAxisPixel(fakeSingleAxisChart(), 100, 20)).toBe(1000);
  });

  it('gives null out of the single axis rect', () => {
    expect(timeAtSingleAxisPixel(fakeSingleAxisChart(), 10, 20)).toBeNull();
  });

  it('gives null for a disposed chart', () => {
    expect(timeAtSingleAxisPixel(fakeSingleAxisChart({ disposed: true }), 100, 20)).toBeNull();
  });

  it('gives null when the axis gives no finite number', () => {
    expect(timeAtSingleAxisPixel(fakeSingleAxisChart({ value: () => [NaN] }), 100, 20)).toBeNull();
    expect(timeAtSingleAxisPixel(fakeSingleAxisChart({ value: () => ['a'] }), 100, 20)).toBeNull();
  });
});

describe('draftFromRange', () => {
  it('orders the two times', () => {
    expect(draftFromRange(300, 100)).toEqual({ from: 100, to: 300 });
    expect(draftFromRange(100, 300)).toEqual({ from: 100, to: 300 });
  });
});
