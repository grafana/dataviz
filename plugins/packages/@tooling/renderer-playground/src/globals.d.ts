declare module '@grafana/viz-renderer/artifacts/icons.json' {
  const icons: Record<string, string>;
  export default icons;
}

declare module '@grafana/viz-renderer/artifacts/panel-specs.json' {
  const specs: { panels: Record<string, unknown> };
  export default specs;
}
