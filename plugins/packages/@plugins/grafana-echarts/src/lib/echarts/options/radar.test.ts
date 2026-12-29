import { createTheme } from '@grafana/data';
import { format } from 'echarts/core';
import { type VizLegendOptions } from '@grafana/schema';
import { RADAR_FILL_AREA_OPACITY } from 'editor/radar';
import { type RadarIndicator } from 'lib/echarts/converters/radar';
import {
  ADVANCED_RADAR_DEFAULTS,
  applyRadarEditorModeDefaults,
  getRadarAreaStyle,
  getRadarComponent,
  getRadarLineStyle,
  getRadarSymbol,
} from 'lib/echarts/options/radar';
import { type PanelOptions } from 'types';

describe('getRadarAreaStyle', () => {
  it('fills with a uniform opacity when enabled', () => {
    expect(getRadarAreaStyle(true)).toEqual({ opacity: RADAR_FILL_AREA_OPACITY });
  });

  it('returns undefined when off/unset (outlines only)', () => {
    expect(getRadarAreaStyle(false)).toBeUndefined();
    expect(getRadarAreaStyle(undefined)).toBeUndefined();
  });
});

describe('getRadarLineStyle', () => {
  it('sets the width for a positive value', () => {
    expect(getRadarLineStyle(4)).toEqual({ width: 4 });
  });

  it('returns undefined at unset/≤0 (ECharts default stroke)', () => {
    expect(getRadarLineStyle(0)).toBeUndefined();
    expect(getRadarLineStyle(undefined)).toBeUndefined();
  });
});

describe('getRadarSymbol', () => {
  it('returns {} for unset (ECharts default marker)', () => {
    expect(getRadarSymbol(undefined)).toEqual({});
  });

  it('hides the markers at 0', () => {
    expect(getRadarSymbol(0)).toEqual({ symbol: 'none' });
  });

  it('sets the symbol size for a positive value', () => {
    expect(getRadarSymbol(10)).toEqual({ symbolSize: 10 });
  });
});

describe('getRadarComponent', () => {
  const theme = createTheme();
  const indicator: RadarIndicator[] = [
    { name: 'Speed', max: 80 },
    { name: 'Power', max: 90 },
  ];

  it('keeps the indicators and omits shape/splitNumber at their defaults', () => {
    expect(getRadarComponent(indicator, 'polygon', undefined, theme)).not.toHaveProperty('shape');
    expect(getRadarComponent(indicator, undefined, 0, theme)).not.toHaveProperty('splitNumber');
    expect(getRadarComponent(indicator, 'polygon', undefined, theme).indicator).toBe(indicator);
  });

  it('emits circle shape when selected', () => {
    expect(getRadarComponent(indicator, 'circle', undefined, theme).shape).toBe('circle');
  });

  it('emits the ring count when set', () => {
    expect(getRadarComponent(indicator, 'polygon', 8, theme).splitNumber).toBe(8);
  });

  describe('tick labels', () => {
    const formatters = [
      (value: unknown) => ({ text: `${value}`, suffix: ' km/h' }),
      (value: unknown) => ({ text: `${value}`, suffix: ' W' }),
    ];

    it('adds the maximum of each axis to its name, with the formatter of that axis', () => {
      const radar = getRadarComponent(
        indicator,
        'polygon',
        undefined,
        theme,
        undefined,
        undefined,
        undefined,
        formatters
      );
      expect(radar.indicator).toEqual([
        { name: 'Speed\n80 km/h', max: 80 },
        { name: 'Power\n90 W', max: 90 },
      ]);
    });

    it('keeps the name of an axis that has no maximum', () => {
      const radar = getRadarComponent(
        [{ name: 'Speed' }],
        'polygon',
        undefined,
        theme,
        undefined,
        undefined,
        undefined,
        formatters
      );
      expect(radar.indicator).toEqual([{ name: 'Speed' }]);
    });

    // The radius makes room for the names, and thus for the value line.
    it('shrinks the web for a value that is wider than its axis name', () => {
      const wide = [() => ({ text: 'a value much wider than the name of the axis' }), ...formatters];
      const axes: RadarIndicator[] = [
        { name: 'Up', max: 1 },
        { name: 'Left', max: 1 },
        { name: 'Right', max: 1 },
      ];
      const radius = (tick?: typeof wide) =>
        getRadarComponent(axes, 'polygon', undefined, theme, undefined, 300, 300, tick).radius;
      // Axis 2 is on the left side, where a wide name needs room.
      expect(radius([formatters[0], wide[0], formatters[1]])).toBeLessThan(112);
      expect(radius()).toBe('75%');
    });
  });

  // ECharts' own 50% is a quarter of the panel's smaller dimension, which left
  // the web small in the middle of an otherwise empty canvas.
  it('grows the web well past the ECharts default', () => {
    expect(getRadarComponent(indicator, 'polygon', undefined, theme).radius).toBe('75%');
  });

  // Radar cannot reserve space via a layout box (`RadarModel` has no
  // `layoutMode`), so it shrinks to make room for a native legend instead.
  it('shrinks the web for a native ECharts legend only', () => {
    const bottom = { placement: 'bottom' } as VizLegendOptions;
    const right = { placement: 'right' } as VizLegendOptions;
    expect(getRadarComponent(indicator, 'polygon', undefined, theme, bottom).radius).toBe('62%');
    expect(getRadarComponent(indicator, 'polygon', undefined, theme, right).radius).toBe('62%');
    // A Grafana DOM legend passes nothing — `VizLayout` already shrank the canvas.
    expect(getRadarComponent(indicator, 'polygon', undefined, theme, undefined).radius).toBe('75%');
  });

  // The names have to fit outside the radius at a fixed px cost while the radius
  // scales, so the stock 15px gap clipped the top name on short panels —
  // Grafana's default 8-row panel among them. Tightened rather than shrinking
  // the web.
  it('tightens the indicator name gap so short panels do not clip', () => {
    const { axisNameGap } = getRadarComponent(indicator, 'polygon', undefined, theme);
    expect(axisNameGap).toBe(8);
  });

  // Same mismatch the parallel axis labels had: ECharts' own indicator-name
  // color is a muted grey, dimmer than every other panel's labels.
  it('themes the indicator names', () => {
    expect(getRadarComponent(indicator, 'polygon', undefined, theme).axisName).toMatchObject({
      color: theme.colors.text.primary,
      fontFamily: theme.typography.fontFamily,
      fontSize: 12,
    });
  });

  // ECharts uses the same light-theme web colors in both themes. The rings take
  // the uPlot grid color and the spokes the theme border, as the parallel axes do.
  it.each([
    ['dark', 'rgba(240, 250, 255, 0.09)'],
    ['light', 'rgba(0, 10, 23, 0.09)'],
  ] as const)('themes the web for the %s theme', (mode, gridColor) => {
    const modeTheme = createTheme({ colors: { mode } });
    const component = getRadarComponent(indicator, 'polygon', undefined, modeTheme);

    expect(component.splitLine).toMatchObject({ show: true, lineStyle: { color: gridColor } });
    expect(component.axisLine).toMatchObject({ show: true, lineStyle: { color: modeTheme.colors.border.medium } });
  });

  // ECharts alternates a fill between the rings. No core Grafana panel has that
  // decoration, and the issue asks for no editor option to bring it back.
  it('removes the alternating bands', () => {
    expect(getRadarComponent(indicator, 'polygon', undefined, theme).splitArea).toEqual({ show: false });
  });

  // Issue #904: a long name at the left or right of a narrow panel hangs past the canvas edge.
  it('shrinks the web so long indicator names stay inside a narrow panel', () => {
    const names = ['CPU %', 'Memory %', 'Disk %', 'Network Mbit/s'];
    const longIndicator = names.map((name) => ({ name, max: 100 }));
    const width = 240;
    const height = 300;
    const component = getRadarComponent(longIndicator, 'polygon', undefined, theme, undefined, width, height);
    const radius = component.radius as number;
    const gap = component.axisNameGap as number;
    const font = `12px ${theme.typography.fontFamily}`;
    const formatName = (name: string) => {
      const formatter = component.axisName?.formatter;
      return typeof formatter === 'function' ? formatter(name) : name;
    };

    expect(typeof component.radius).toBe('number');
    expect(radius).toBeGreaterThan(0);
    expect(radius).toBeLessThan((Math.min(width, height) / 2) * 0.75);

    const geometry = [
      { name: names[0], align: 'center', verticalAlign: 'bottom', x: width / 2, y: height / 2 - radius - gap },
      { name: names[1], align: 'right', verticalAlign: 'middle', x: width / 2 - radius - gap, y: height / 2 },
      { name: names[2], align: 'center', verticalAlign: 'top', x: width / 2, y: height / 2 + radius + gap },
      { name: names[3], align: 'left', verticalAlign: 'middle', x: width / 2 + radius + gap, y: height / 2 },
    ] as const;
    for (const item of geometry) {
      const rect = format.getTextRect(formatName(item.name), font, item.align, item.verticalAlign);
      expect(item.x + rect.x).toBeGreaterThanOrEqual(0);
      expect(item.y + rect.y).toBeGreaterThanOrEqual(0);
      expect(item.x + rect.x + rect.width).toBeLessThanOrEqual(width);
      expect(item.y + rect.y + rect.height).toBeLessThanOrEqual(height);
    }
  });

  // A name wider than half the panel used to shrink the web to a point and
  // still hang past the edge. The radius keeps its lower limit and the name is
  // cut to the room left at that radius.
  it('keeps the web at its lower limit and cuts names wider than half the panel', () => {
    const names = ['CPU %', 'node_filesystem_avail_bytes', 'Disk %', 'node_filesystem_read_bytes_total'];
    const longIndicator = names.map((name) => ({ name, max: 100 }));
    const width = 203;
    const height = 246;
    const component = getRadarComponent(longIndicator, 'polygon', undefined, theme, undefined, width, height);
    const radius = component.radius as number;
    const gap = component.axisNameGap as number;
    const font = `12px ${theme.typography.fontFamily}`;
    const formatName = (name: string) => {
      const formatter = component.axisName?.formatter;
      return typeof formatter === 'function' ? formatter(name) : name;
    };
    const defaultPixels = ((Math.min(width, height) / 2) * 75) / 100;

    expect(radius).toBe(Math.floor(defaultPixels * 0.5));
    expect(format.getTextRect(names[1], font, 'right', 'middle').width).toBeGreaterThan(width / 2);
    expect(format.getTextRect(names[3], font, 'left', 'middle').width).toBeGreaterThan(width / 2);
    expect(formatName(names[1])).not.toBe(names[1]);
    expect(formatName(names[3])).not.toBe(names[3]);

    const geometry = [
      { name: names[0], align: 'center', verticalAlign: 'bottom', x: width / 2, y: height / 2 - radius - gap },
      { name: names[1], align: 'right', verticalAlign: 'middle', x: width / 2 - radius - gap, y: height / 2 },
      { name: names[2], align: 'center', verticalAlign: 'top', x: width / 2, y: height / 2 + radius + gap },
      { name: names[3], align: 'left', verticalAlign: 'middle', x: width / 2 + radius + gap, y: height / 2 },
    ] as const;
    for (const item of geometry) {
      const rect = format.getTextRect(formatName(item.name), font, item.align, item.verticalAlign);
      expect(item.x + rect.x).toBeGreaterThanOrEqual(0);
      expect(item.y + rect.y).toBeGreaterThanOrEqual(0);
      expect(item.x + rect.x + rect.width).toBeLessThanOrEqual(width);
      expect(item.y + rect.y + rect.height).toBeLessThanOrEqual(height);
    }
  });

  it('keeps all four names whole when the web still has room above its lower limit', () => {
    const names = ['CPU %', 'Memory %', 'Disk %', 'Network Mbit/s'];
    const longIndicator = names.map((name) => ({ name, max: 100 }));
    const width = 318;
    const height = 246;
    const component = getRadarComponent(longIndicator, 'polygon', undefined, theme, undefined, width, height);
    const radius = component.radius as number;
    const defaultPixels = ((Math.min(width, height) / 2) * 75) / 100;
    const formatter = component.axisName?.formatter;
    const formatName = (name: string) => (typeof formatter === 'function' ? formatter(name) : name);

    expect(typeof component.radius).toBe('number');
    expect(radius).toBeGreaterThan(Math.floor(defaultPixels * 0.5));
    expect(radius).toBeLessThan(defaultPixels);
    for (const name of names) {
      expect(formatName(name)).toBe(name);
    }
  });

  it('cuts a top name wider than the panel when the radius stays a percentage', () => {
    const names = ['node_filesystem_read_bytes_total_label_long', 'Disk %'];
    const longIndicator = names.map((name) => ({ name, max: 100 }));
    const width = 203;
    const height = 246;
    const component = getRadarComponent(longIndicator, 'polygon', undefined, theme, undefined, width, height);
    const font = `12px ${theme.typography.fontFamily}`;
    const formatter = component.axisName?.formatter;
    const formatName = (name: string) => (typeof formatter === 'function' ? formatter(name) : name);
    const formatted = formatName(names[0]);
    const rect = format.getTextRect(formatted, font, 'center', 'bottom');

    expect(component.radius).toBe('75%');
    expect(format.getTextRect(names[0], font, 'center', 'bottom').width).toBeGreaterThan(width);
    expect(formatted).not.toBe(names[0]);
    expect(rect.width).toBeLessThanOrEqual(width - 2 * 4);
  });

  it('shrinks the web so top and bottom names stay inside a short panel', () => {
    const names = ['CPU %', 'Memory %', 'Disk %', 'Network Mbit/s'];
    const longIndicator = names.map((name) => ({ name, max: 100 }));
    const width = 400;
    const height = 140;
    const component = getRadarComponent(longIndicator, 'polygon', undefined, theme, undefined, width, height);
    const radius = component.radius as number;
    const gap = component.axisNameGap as number;
    const font = `12px ${theme.typography.fontFamily}`;
    const top = format.getTextRect(names[0], font, 'center', 'bottom');
    const bottom = format.getTextRect(names[2], font, 'center', 'top');

    expect(radius).toBeLessThan((Math.min(width, height) / 2) * 0.75);
    expect(height / 2 - radius - gap + top.y).toBeGreaterThanOrEqual(0);
    expect(height / 2 + radius + gap + bottom.y + bottom.height).toBeLessThanOrEqual(height);
  });

  it('keeps the default percentage when the names fit at it', () => {
    const shortIndicator = ['CPU', 'Memory', 'Disk', 'Network'].map((name) => ({ name, max: 100 }));
    expect(getRadarComponent(shortIndicator, 'polygon', undefined, theme, undefined, 400, 300).radius).toBe('75%');
    const bottom = { placement: 'bottom' } as VizLegendOptions;
    expect(getRadarComponent(shortIndicator, 'polygon', undefined, theme, bottom, 400, 300).radius).toBe('62%');
  });
});

describe('applyRadarEditorModeDefaults', () => {
  const withMode = (editorMode: PanelOptions['editorMode'], extra: Partial<PanelOptions> = {}): PanelOptions =>
    ({ editorMode, ...extra }) as PanelOptions;

  it('forces advanced options back to their defaults in Default mode', () => {
    const resolved = applyRadarEditorModeDefaults(withMode('default', { radarShape: 'circle', radarLineWidth: 4 }));
    expect(resolved.radarShape).toBe(ADVANCED_RADAR_DEFAULTS.radarShape);
    expect(resolved.radarLineWidth).toBe(ADVANCED_RADAR_DEFAULTS.radarLineWidth);
  });

  // Asserted against the default rather than a literal: animation is off by
  // default for every family, so the point is that Default mode *resets* the
  // stored value, whichever way the default points. Mirrors the pie's test.
  it('resets the shared animation option in Default mode', () => {
    const resolved = applyRadarEditorModeDefaults(withMode('default', { animation: { enabled: true } }));
    expect(resolved.animation).toEqual(ADVANCED_RADAR_DEFAULTS.animation);
  });

  it('keeps the Default-tier fill area (never reset)', () => {
    const resolved = applyRadarEditorModeDefaults(withMode('default', { radarFillArea: true }));
    expect(resolved.radarFillArea).toBe(true);
  });

  it('passes stored advanced values through untouched in Advanced mode', () => {
    const options = withMode('advanced', { radarShape: 'circle', radarSplitNumber: 8 });
    expect(applyRadarEditorModeDefaults(options)).toBe(options);
  });
});
