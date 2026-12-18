function toContract(resource, context) {
  if (
    resource?.apiVersion !== 'visualization.grafana.app/v0alpha0' ||
    resource.kind !== 'Visualization' ||
    !Object.hasOwn(resource, 'spec')
  ) {
    throw new TypeError("Expected { apiVersion: 'visualization.grafana.app/v0alpha0', kind: 'Visualization', spec }");
  }
  const { timeRange, capturedAt, results, theme, timeZone, notices } = context;
  return {
    specVersion: 1,
    panel: resource.spec,
    data: { range: timeRange, capturedAt, results },
    theme,
    timeZone,
    notices,
  };
}

export function withEnvelope(render) {
  return (element, resource, context, options) => {
    const handle = render(element, toContract(resource, context), options);
    let current = resource;
    return {
      ...handle,
      update(nextContext, nextResource = current) {
        const spec = toContract(nextResource, nextContext);
        current = nextResource;
        handle.update(spec);
      },
    };
  };
}
