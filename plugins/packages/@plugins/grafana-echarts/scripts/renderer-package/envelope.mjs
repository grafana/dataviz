function unwrap(input) {
  if (
    input?.apiVersion !== 'visualization.grafana.app/v0alpha1' ||
    input.kind !== 'Visualization' ||
    !Object.hasOwn(input, 'spec')
  ) {
    throw new TypeError("Expected { apiVersion: 'visualization.grafana.app/v0alpha1', kind: 'Visualization', spec }");
  }
  return input.spec;
}

export function withEnvelope(render) {
  return (element, input, options) => {
    const handle = render(element, unwrap(input), options);
    return { ...handle, update: (next) => handle.update(unwrap(next)) };
  };
}
