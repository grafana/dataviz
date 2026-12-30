import { globSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';

const repoFile = (path: string) => resolve(process.cwd(), path);
const manifest = JSON.parse(readFileSync(repoFile('src/modules/relations/plugin.json'), 'utf8')) as {
  id: string;
  dependencies: { grafanaDependency: string };
};
const approvedPluginId = 'grafana-relations-panel';

const dashboardFiles = [
  ...globSync('provisioning/dashboards/**/*.json').filter(
    (path) => !path.startsWith('provisioning/dashboards/local/') && !path.startsWith('provisioning/dashboards/gdev/')
  ),
  ...globSync('lgtm/provisioning/dashboards/**/*.json'),
];

const panelTypes = (value: unknown): string[] => {
  if (Array.isArray(value)) {
    return value.flatMap(panelTypes);
  }

  if (value === null || typeof value !== 'object') {
    return [];
  }

  return Object.entries(value).flatMap(([key, entry]) => {
    // Only panel type fields can identify the Relations plugin in dashboard JSON.
    if (key === 'type' && typeof entry === 'string' && entry.includes('relations')) {
      return [entry];
    }

    return panelTypes(entry);
  });
};

describe('Relations plugin ID', () => {
  it('uses the approved manifest ID', () => {
    expect(manifest.id).toBe(approvedPluginId);
  });

  it('keeps provisioned dashboards aligned with the manifest', () => {
    const relationsPanelTypes = dashboardFiles.flatMap((path) =>
      panelTypes(JSON.parse(readFileSync(repoFile(path), 'utf8')))
    );

    expect(relationsPanelTypes.length).toBeGreaterThan(0);
    expect(new Set(relationsPanelTypes)).toEqual(new Set([manifest.id]));
  });
});

describe('Relations Grafana range', () => {
  // The plugin catalog refuses a Grafana-owned plugin whose range excludes pre-release builds.
  it('includes pre-release builds', () => {
    expect(manifest.dependencies.grafanaDependency).toMatch(/-0$/);
  });
});
