import { type GeoHeatmap } from 'lib/grafana/geo/heatmap';
import { geoTheme } from 'test/geo';
import { buildHeatmapHoverSeries, getHeatmapHitRadius } from './heatmap';

// The hover area of a heatmap point against OpenLayers hit detection, which core Geomap uses for the tooltip.
// https://github.com/openlayers/openlayers/blob/main/src/ol/layer/Heatmap.js (`createRenderer`)

/** The alpha of a point at the distance `d` px, as the fragment shader of OpenLayers `Heatmap`. */
function alphaAt(d: number, radius: number, blur: number, weight: number): number {
  const x = Math.min(1, Math.max(0, (1 - d / (radius + blur)) * (radius / Math.max(1, blur))));
  return x * x * (3 - 2 * x) * weight;
}

describe('getHeatmapHitRadius', () => {
  it.each([
    [20, 15, 1],
    [20, 15, 0.875],
    [20, 15, 0.1],
    [5, 15, 1],
    [30, 1, 0.5],
  ])('ends the area where the alpha is 0.05: radius %d, blur %d, weight %d', (radius, blur, weight) => {
    const hit = getHeatmapHitRadius({ radius, blur }, weight);

    expect(hit).toBeGreaterThan(0);
    expect(hit).toBeLessThan(radius + blur);
    expect(alphaAt(hit, radius, blur, weight)).toBeCloseTo(0.05, 6);
  });

  it('gives no area for a point that OpenLayers does not find', () => {
    // A weight below the alpha limit.
    expect(getHeatmapHitRadius({ radius: 20, blur: 15 }, 0.04)).toBe(0);
    expect(getHeatmapHitRadius({ radius: 20, blur: 15 }, 0)).toBe(0);
    // The core default radius 5 and blur 15: the alpha at the center is 0.26 times the weight.
    expect(getHeatmapHitRadius({ radius: 5, blur: 15 }, 0.15)).toBe(0);
  });
});

describe('buildHeatmapHoverSeries', () => {
  const layer: GeoHeatmap = {
    points: [
      { lonLat: [1, 1], weight: 0, rowIndex: 0 },
      { lonLat: [2, 2], weight: 1, rowIndex: 1 },
    ],
    radius: 20,
    blur: 15,
    colors: [],
    tooltip: true,
    name: 'Heat',
    layerIndex: 0,
  };

  it('has one target for each point with a hover area, of the size of that area', () => {
    const series = buildHeatmapHoverSeries(layer, 4, { theme: geoTheme });

    expect(series.data).toEqual([{ value: [2, 2], symbolSize: getHeatmapHitRadius(layer, 1) * 2 }]);
    // The targets are not drawn.
    expect(series).toMatchObject({ z: 4, itemStyle: { opacity: 0 }, emphasis: { disabled: true } });
  });
});
