# Development environment

## Docker

Two stacks, deliberately independent:

| Command                                                                                                                                                                           | Port | What you get                                                                                                        |
| --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---- | ------------------------------------------------------------------------------------------------------------------- |
| `pnpm run server`                                                                                                                                                                 | 3020 | One Grafana container, TestData only. Run `pnpm e2e:full` against it for the specs of the other panels (CI also).   |
| `pnpm run build:standalone relations && pnpm run server:standalone relations`                                                                                                     | 4001 | Standalone relations panel. `pnpm e2e` (and CI) runs the relations specs against it.                                |
| `GRAFANA_IMAGE=grafana GRAFANA_VERSION=nightly GRAFANA_PORT=4002 GF_FEATURE_TOGGLES_ENABLE=grafana.panelPluginTransformations pnpm run server:standalone relations --pull always` | 4002 | Same, on OSS `grafana:nightly` with system transformations on. Run `pnpm e2e:nightly` against it: no skipped tests. |
| `pnpm run server:lgtm`                                                                                                                                                            | 3010 | Grafana + Loki + Tempo + Prometheus + Alloy, instrumenting themselves. See [lgtm/README.md](./lgtm/README.md).      |

Both can run at the same time.

`pnpm e2e:10x` and `pnpm e2e:debug` run the relations specs, as `pnpm e2e`. `pnpm e2e:full:10x` runs the other specs
10 times. To debug them, run `pnpm e2e:full --debug`.

## Default stack

`pnpm run server` will spin up a docker image with default settings on port 3020.

To run multiple instances (e.g. different Grafana versions on different ports to help debug version specific issues), just vary the port. The container name defaults to `grafana-echarts-panel-<GRAFANA_PORT>`, so each instance stays isolated:

```bash
GRAFANA_VERSION=13.1.0 GRAFANA_PORT=3021 pnpm run server
GRAFANA_VERSION=12.4.5 GRAFANA_PORT=3022 pnpm run server
```

Set `GRAFANA_CONTAINER_NAME` if you want to override the generated name:

```bash
GRAFANA_VERSION=13.1.0 GRAFANA_PORT=3021 GRAFANA_CONTAINER_NAME=grafana-echarts-panel-13 pnpm run server
```

## LGTM stack

`pnpm run server:lgtm` brings up Loki, Grafana, Tempo, Prometheus and Alloy on
port 3010, for developing against real data sources instead of TestData.

There is no data generator: Prometheus scrapes the five containers, Alloy tails
their stdout into Loki, and they export traces to Tempo, whose metrics-generator
feeds span metrics and service-graph edges back into Prometheus. The stack is
its own workload, so opening dashboards is what makes the numbers move.

Every committed dashboard is served here too, alongside a `LGTM stack —
self-instrumented` smoke-test dashboard. Ports, datasource uids, the reset
commands and the two services that don't trace themselves are in
[lgtm/README.md](./lgtm/README.md).
