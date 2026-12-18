import { cartesianPanel } from './cartesian.mjs';

function queryResults(panel, { data, errors }, encode) {
  if (!Array.isArray(data)) {
    throw new TypeError('Expected data to be an array of Grafana DataFrames');
  }
  const targets = Array.isArray(panel?.targets) ? panel.targets : [];
  const results = Object.create(null);
  for (const frame of data) {
    if (!frame.refId && targets.length > 1) {
      throw new TypeError('Each DataFrame needs a refId when the panel has multiple targets');
    }
    const refId = frame.refId || targets[0]?.refId || 'A';
    const result = (results[refId] ??= { frames: [] });
    result.frames.push(encode(frame));
  }
  for (const [refId, error] of Object.entries(errors ?? {})) {
    results[refId] = { ...results[refId], error };
  }
  return { ...results };
}

function toContract(resource, context, encode) {
  if (
    resource?.apiVersion !== 'visualization.grafana.app/v0alpha0' ||
    resource.kind !== 'Visualization' ||
    !Object.hasOwn(resource, 'spec')
  ) {
    throw new TypeError("Expected { apiVersion: 'visualization.grafana.app/v0alpha0', kind: 'Visualization', spec }");
  }
  const panel = cartesianPanel(resource.spec);
  const { timeRange, capturedAt, theme, timeZone, notices } = context;
  return {
    specVersion: 1,
    panel,
    data: { range: timeRange, capturedAt, results: queryResults(panel, context, encode) },
    theme,
    timeZone,
    notices,
  };
}

export function withEnvelope(render, encode) {
  return (element, resource, context, options) => {
    const handle = render(element, toContract(resource, context, encode), options);
    let current = resource;
    return {
      ...handle,
      update(nextContext, nextResource = current) {
        const spec = toContract(nextResource, nextContext, encode);
        current = nextResource;
        handle.update(spec);
      },
    };
  };
}
