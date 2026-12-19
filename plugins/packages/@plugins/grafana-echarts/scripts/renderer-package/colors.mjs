// Match Grafana's hashValue so adjacent numeric values spread across the palette.
function valueIndex(value) {
  const text = String(value);
  let h = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) {
    h = Math.imul(h ^ text.charCodeAt(i), 0x01000193);
  }
  h = Math.imul(h ^ (h >>> 16), 0x85ebca6b);
  h = Math.imul(h ^ (h >>> 13), 0xc2b2ae35);
  return (h ^ (h >>> 16)) >>> 0;
}

// Grafana 13.3 looks up calculators by mode ID alone. Register at most one
// hidden variant per validated mode/strategy. Never capture chart or theme state.
export function createColorResolver(fieldColorModeRegistry, getColorByStringHash) {
  return function resolveColor(color) {
    const { mode, reverse, assignment } = color;
    const base = fieldColorModeRegistry.getIfExists(mode);
    if (!base) {
      throw new TypeError('Unavailable Grafana color mode: ' + mode);
    }
    if (!reverse && (!assignment || assignment === (base.useSeriesName ? 'seriesName' : 'seriesIndex'))) {
      return color;
    }
    const id = mode + '-gvs-' + (reverse ? 'reverse' : assignment);
    if (!fieldColorModeRegistry.getIfExists(id)) {
      fieldColorModeRegistry.register({
        id,
        name: base.name,
        excludeFromPicker: true,
        isByValue: reverse || assignment === 'value',
        isContinuous: base.isContinuous,
        useSeriesName: assignment === 'seriesName',
        getColors(theme) {
          const colors = base.getColors(theme);
          return reverse ? [...colors].reverse() : colors;
        },
        getCalculator(field, theme) {
          if (reverse) {
            const calculate = base.getCalculator(field, theme);
            return (value, percent, threshold) => calculate(value, 1 - percent, threshold);
          }
          const colors = base.getColors(theme);
          if (assignment === 'seriesName') {
            return () => getColorByStringHash(colors, field.state?.displayName ?? field.name);
          }
          return (value) =>
            colors[(assignment === 'value' ? valueIndex(value) : (field.state?.seriesIndex ?? 0)) % colors.length];
        },
      });
    }
    return { ...color, mode: id };
  };
}
