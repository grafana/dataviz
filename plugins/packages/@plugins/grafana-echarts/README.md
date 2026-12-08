# ECharts panels for Grafana

This repository contains Grafana panels that use Apache ECharts. It also contains the standalone ECharts Relations panel.

ECharts Relations displays connected data as a graph, Sankey diagram, or chord diagram. It uses Grafana field configuration, tooltips, data links, value mappings, and color schemes.

![ECharts Relations presets](https://raw.githubusercontent.com/grafana/dataViz/main/plugins/packages/@plugins/grafana-echarts/src/modules/relations/img/relations-presets.png)

## Data requirements

The panel reads wide data frames. Each numeric edge field defines one edge and needs labels that identify its source and target.

Grafana can convert supported row-based data before the panel reads it. This feature is experimental in Grafana 13.3. Enable `grafana.panelPluginTransformations` to use it.

For query examples, read the [data source guide](https://github.com/grafana/dataViz/blob/main/plugins/packages/@plugins/grafana-echarts/docs/relations-data-sources.md).

## Development

Install the dependencies:

```sh
pnpm install
```

Build all panels:

```sh
pnpm run build
```

Build only the standalone Relations panel:

```sh
pnpm run build:standalone relations
```

Build and package the standalone Relations panel:

```sh
pnpm run package:standalone relations
```

This command runs `archive:standalone relations` to create an unsigned ZIP and a `.sha256` file for local use.
The release workflow uses [the plugin packaging script](../../../../.github/actions/plugin-package/package.sh)
to sign a copy of the built plugin and create a release ZIP with `.sha1` and `.md5` files.

Run the test suite:

```sh
pnpm run test:ci
```

Run Grafana with TestData on port 3020:

```sh
pnpm run server
```

Run the LGTM development stack on port 3010:

```sh
pnpm run server:lgtm
```

Run the standalone Relations panel on port 4001. Run `pnpm run dev` or `pnpm run build:standalone relations` first, because
the command serves the existing `dist`:

```sh
pnpm run server:standalone relations
```

## Documentation

- [Relations data source guide](https://github.com/grafana/dataViz/blob/main/plugins/packages/@plugins/grafana-echarts/docs/relations-data-sources.md)
- [Relations data format reference](https://github.com/grafana/dataViz/blob/main/plugins/packages/@plugins/grafana-echarts/data-plane/graph-wide.md)
- [Stat panel guide](https://github.com/grafana/dataViz/blob/main/plugins/packages/@plugins/grafana-echarts/docs/stat.md)

## License

This project uses the [Apache License 2.0](https://github.com/grafana/dataViz/blob/main/plugins/packages/@plugins/grafana-echarts/LICENSE).
