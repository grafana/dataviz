# LGTM development stack

Loki, Grafana, Tempo and Prometheus in Docker, for developing the panels
against **real data sources** instead of TestData.

```sh
pnpm run server:lgtm # builds the app, then starts it on http://localhost:3010
```

Separate from `pnpm run server`, which stays a single Grafana container with
nothing but TestData behind it because the Playwright e2e suite depends on it.
Both can run at once — different ports, different Compose project.

## The stack instruments itself

There is no log generator and no synthetic metrics. Every signal is produced by
the five containers doing their normal work, so the numbers move because
_Grafana ran a query_, not because a fixture said so:

| Signal      | Source                                                                                                                      |
| ----------- | --------------------------------------------------------------------------------------------------------------------------- |
| **Metrics** | Prometheus scrapes `/metrics` on all five containers, itself included                                                       |
| **Logs**    | Alloy tails all five containers' stdout over the Docker socket → Loki                                                       |
| **Traces**  | Grafana, Prometheus and Alloy export OTLP → Tempo ([two exceptions](#known-gaps-in-tracing))                                |
| **Derived** | Tempo's metrics-generator turns those traces into span metrics and service-graph edges, remote-written back into Prometheus |
| **Browser** | Grafana Faro in each open Grafana page → the Grafana log (`logger=frontend`) → Loki                                         |

The corollary: **a quiet stack is a flat dashboard.** Open a few dashboards or
pan the time picker to give it something to measure.

This is the deliberate difference from
[logs-drilldown](https://github.com/grafana/logs-drilldown), whose compose files
this is otherwise modelled on. Its `generator` service — a Go program that
synthesises log and trace traffic — is not vendored here; the stack's own output
is the input instead.

### Why this stack is useful to this repo specifically

Tempo's metrics-generator publishes `traces_service_graph_request_total` with
`client` and `server` labels — a real source/target pair. That is exactly the
metric that the LGTM **relations** dashboards use, so the graph, sankey, and chord
panels have live data locally instead of needing a cluster. The reader accepts
`client` and `server` as an endpoint pair directly, so these dashboards do not rename
it. `dashboards/lgtm-stack.json` uses the plain aggregation with an empty Transform tab.

## What runs where

| Service    | URL                    | Port var          |
| ---------- | ---------------------- | ----------------- |
| Grafana    | http://localhost:3010  | `GRAFANA_PORT`    |
| Loki       | http://localhost:3100  | `LOKI_PORT`       |
| Tempo      | http://localhost:3200  | `TEMPO_PORT`      |
| Prometheus | http://localhost:9090  | `PROMETHEUS_PORT` |
| Alloy UI   | http://localhost:12345 | `ALLOY_PORT`      |

Tempo's OTLP ingest is published too (`4317` gRPC / `4318` HTTP,
`TEMPO_OTLP_GRPC_PORT` / `TEMPO_OTLP_HTTP_PORT`), so you can push traces from
something on the host as well.

Image versions come from `GRAFANA_VERSION` (the compose files hold the default; a
`.env` or the environment overrides it), `LOKI_VERSION`, `TEMPO_VERSION`,
`PROMETHEUS_VERSION` and `ALLOY_VERSION`.

## Dashboards and datasources

Grafana gets its provisioning from `lgtm/provisioning` rather than the repo's
`provisioning/`, because it needs its own datasources. It still serves **every
committed dashboard**: `docker-compose-lgtm.yaml` also mounts
`provisioning/dashboards` read-only, and `provisioning/dashboards/default.yaml`
here registers a second provider over it. TestData is still provisioned, still
under the same uid, and still the default, so nothing in that tree changes
behaviour in this stack.

Datasource uids are `lgtm-prometheus`, `lgtm-loki` and `lgtm-tempo`, wired to
each other: exemplars → Tempo, `traceID=` in a log line → Tempo, Tempo span →
its service's logs and metrics, and the Tempo service map → Prometheus.

**`dashboards/lgtm-stack.json`** is the smoke test — if its five panels have
data, all four signals are wired.

**`dashboards/multivariate-use-cases.json`** shows the multivariate panel (radar,
parallel coordinates) on the queries that users write. It has one panel for each
route in
[multivariate/parity.md](../src/modules/multivariate/parity.md#shaping-your-query):
Prometheus instant queries as returned (Format: Time series), Prometheus and Loki
instant queries with Merge, SQL `GROUP BY`, a JSON array, and
key/value rows with Transpose. Each panel description names the use case and the
route.

Two panels do not read a service of the stack, because no service has a SQL
database or a JSON API with the necessary shape:

- The SQL panel is a Grafana SQL expression on Prometheus span metrics.
- The JSON panel uses the Infinity datasource (uid `lgtm-infinity`) with the JSON
  inline in the query. Grafana downloads the Infinity plugin at startup
  (`GF_PLUGINS_PREINSTALL` in `docker-compose-lgtm.yaml`, which pins the version). With no network, the
  stack starts, and only this panel has no data.

**`dashboards/hierarchy-use-cases.json`** shows the hierarchy panel (treemap,
sunburst) on the queries that users write. It has one panel for each query shape
in [hierarchy/parity.md](../src/modules/hierarchy/parity.md#query-shapes) that a
service of the stack can give: a Prometheus instant query with Format: Table and
with Format: Time series, a Prometheus range query with the default calculation
and with the Calculation option Max, a Loki instant metric query,
SQL `GROUP BY` (a Grafana SQL expression on a Prometheus query), and a TraceQL
metrics query. No panel has a transformation. The stack has no profiles, so no
panel shows a flame graph frame.

### `dashboards/lgtm/` — observability use cases with every chart type

Six dashboards that use each chart type for a usual observability task. They are in
the Grafana folder `lgtm`. Each panel description names the chart type and the use case.

| Dashboard                | Source     | Chart types                                                                                               |
| ------------------------ | ---------- | --------------------------------------------------------------------------------------------------------- |
| `service-red.json`       | Prometheus | stat, line with exemplars, stacked bar, heatmap (Binned and Matrix), donut, scatter, parallel coordinates |
| `service-resources.json` | Prometheus | gauge (Arc), candlestick, boxplot, treemap, radar, histogram                                              |
| `logs.json`              | Loki       | theme river, effect scatter, pie, sunburst, stream (Bubble)                                               |
| `traces.json`            | Both\*     | graph, chord, sankey, flame graph, scatter on a time axis                                                 |
| `slo-availability.json`  | Prometheus | gauge (Circle), stat with a background color, state timeline, status history, funnel, geo                 |
| `frontend-faro.json`     | Loki       | stat, gauge (Arc), stacked bar, sankey, scatter on a time axis, donut                                     |

\* Tempo gives the traces of the scatter panel. The other panels read the metrics that
Tempo makes from the traces, in Prometheus.

**Variables.** The **Observability dashboards** menu opens the other dashboards with the same
time range and the same Service.

| Dashboard                | Variables                                        | A click on a mark                                   |
| ------------------------ | ------------------------------------------------ | --------------------------------------------------- |
| `service-red.json`       | Handler, ad hoc filters                          | Adds a filter, shows one handler, or opens the logs |
| `service-resources.json` | Service                                          | Shows one service, or opens its logs                |
| `logs.json`              | Group by, Service, Level, Search, ad hoc filters | Adds a filter                                       |
| `traces.json`            | Service                                          | Shows one service, or opens its logs or a trace     |
| `slo-availability.json`  | Objective, Service                               | Opens the logs of the service                       |
| `frontend-faro.json`     | Error text, ad hoc filters                       | Adds a filter                                       |

Traces and SLO have no ad hoc filters. An ad hoc filter applies to each query of its
datasource, and their metrics do not have the same labels, so a filter makes half of the
panels empty. Each ad hoc variable has a different name, because the menu also sends the
filters, and a Loki filter makes the Prometheus panels empty.

**Frontend errors.** `GF_LOG_FRONTEND_ENABLED` in `docker-compose-lgtm.yaml` starts Grafana
Faro. Grafana writes the errors, the console messages and the web vitals to its log. It does
not keep the Faro events and the browser traces: these need the Faro receiver of Alloy. Most
page loads give one real error, because the Assistant plugin gets a 401 for an anonymous user.

The Loki queries follow three rules:

- Each query ends in `| logfmt`. Without a parser, Grafana puts an ad hoc filter in the
  stream selector. `detected_level` is not a stream label, so the panels then show no data.
- The pie and the sunburst use range queries. An instant Loki query returns a table with no
  labels, so the tooltip has no Filter button.
- The queries of the Logs dashboard leave out each line that has `(?i)` or a `var-search=`
  value. Loki and Grafana log the text of each query, and Faro logs the page address, so
  without this a search finds itself. Each query has `(?i)`, so one filter finds them all.

Two panels show data that the stack does not have in full:

- **Geo.** No service has a location. The query gives each service an example country code.
  The uptime is real.
- **Flame graph.** The stack has no profiles. The levels are the labels of the span
  metrics (service, kind, operation), not a call stack.

### `dashboards/lgtm-relations/` — real frames into the relations charts

Six dashboards showing how each datasource's **real** response reaches the
field-based graph contract the relations family reads (one node is one field,
one edge is one field, endpoints in `field.labels`). They land in a Grafana
folder called `lgtm-relations`, separate from the TestData-backed `relations`
folder the shared provider contributes.

| Dashboard                             | Source                                           | The route it demonstrates                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                     |
| ------------------------------------- | ------------------------------------------------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `tempo-service-map.json`              | `queryType: serviceMap`                          | Tempo emits Grafana's **row-based** node-graph frames. `filterFieldsByName` + `rowsToFields` converts them — two transformations, no renaming, because Tempo already calls its endpoint columns `source` / `target`.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                          |
| `prometheus-service-graph.json`       | `traces_service_graph_*`, `traces_spanmetrics_*` | Two routes side by side: a ranged query with an **empty Transform tab** (draws every edge, all sharing the field name `Value`), and instant + `label_join` + `organize` + `rowsToFields` (a named field per edge, so `byName` overrides and per-edge data links work).                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                        |
| `loki-log-flows.json`                 | LogQL metric queries                             | A LogQL metric query is the same frame shape as a Prometheus one, so the same two routes apply — with `label_format` in place of `label_replace`, and a three-tier sankey built from two queries the reader unions.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                           |
| `prometheus-adhoc-filters.json`       | `traces_service_graph_request_total`             | **One panel per ad-hoc-filter behaviour**, because the footer's buttons only mean anything against a real datasource. The service graph is labelled `client` / `server`, a pair the reader recognises, so five of the six panels configure nothing: the gate, the direction a node may assert (`user` is a pure origin, `elasticsearch` a pure destination), per-edge key recovery across two levels, and the deduped node between them. Panel 5 turns the filters off on one derived node: the node has no field here, so the panel reads the `filterable` override by name, and it wins over the edges' opt-in. Sibling of `echarts-relations-adhoc-filters` on a dev Grafana that does have the API.                                                                                                                                                                                                                                                                                                                                                                       |
| `prometheus-derived-nodes.json`       | `traces_service_graph_request_total`             | **Deliberately the _before_ picture.** A service graph is edges-only, so every node is derived; `converters/deriveNodes.ts` declares them as fields so overrides can reach them, but that needs [#129992](https://github.com/grafana/grafana/pull/129992) and this stack's Grafana has no such API. The graphs draw; the per-node overrides are inert except hiding, which the panel still re-reads by name. Flips on its own when the API lands. See [../docs/relations-derived-nodes.md](../docs/relations-derived-nodes.md).                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                               |
| `prometheus-timeline-thresholds.json` | `traces_service_graph_request_total`             | **The only dashboard here where both kinds of mark move.** Two _ranged_ queries — the service graph's `client`/`server` rates for the edges, the same rate `sum by (server)` for the nodes — so the time slider re-grades nodes and edges together on every stop. The nodes query needs one filtered `labelsToFields` (Value field name: `server`) because a node id **is** a field name and every raw Prometheus value field is called `Value`; `legendFormat` + a join cannot stand in for it, since real Prometheus sets `displayNameFromDS` and leaves `frame.name` unset, which is the only thing `joinDataFrames` renames from. Absolute and percentage threshold panels side by side, the second with **Field min/max** on — without it a percentage step is a percentage of the _response's_ range and one spiky edge flattens every other mark to green. A third panel answers "is a node value ever more than the sum of its edges": nodes in `bytes` (resident memory), edges in `reqps`, one threshold set each, because a node is a stock and an edge is a flow. |

Every panel description carries the query and the reasoning, including the
traps that cost real time: `topk` in a ranged query is evaluated per step, an
instant Prometheus query must be `Format: Time series` and not Table or the
labels flatten into columns, Loki has no instant form that keeps labels at all,
and a `rate(..._failed_total)` division silently returns nothing for a service
that has never failed.

**This Grafana is 13.1.0, which is why the conversions are written out.** The
plugin registers the row→field conversion as a panel transformation
(grafana/grafana#129992, expected 13.2), which runs above the panel and before
field overrides. On a host with that API the Tempo dashboard's chain becomes
unnecessary and Prometheus's Route A gains per-edge ids on its own. One panel on
the Tempo dashboard is left unconverted on purpose, to show what the panel says
when nothing has reshaped its input.

## Known gaps in tracing

Metrics and logs come from all five services. Traces come from three: Grafana,
Prometheus and Alloy. Both exceptions are about the _services' own_ spans —
neither affects the traces Tempo receives, the metrics-generator, or the service
graph.

**Loki can't** — 3.6.5 through at least 3.7.6 fail tracer init with `conflicting
Schema URL`, an OpenTelemetry semconv skew in dskit, not a config problem
([grafana/loki#21588](https://github.com/grafana/loki/issues/21588); the fix,
[#21742](https://github.com/grafana/loki/pull/21742), is unreleased).
`LOKI_VERSION=3.6.4 pnpm run server:lgtm` is the newest version whose tracer
initialises, if you need Loki's spans before the fix lands.

**Tempo deliberately doesn't** — it is the only OTLP endpoint in the stack, so
self-tracing means exporting to itself. Its receiver stops before its tracer
does, so the last flush retries against a dead socket and Tempo either times out
into `os.Exit(1)` or hangs until SIGKILL; both were measured on the same config.
Relaying through Alloy to break the loop is worse — Compose does not reliably
keep Alloy alive past its dependents, so two containers get killed instead of
one. Turning it off also makes span metrics honest: Tempo was otherwise emitting
spans about ingesting its own spans, which dominated the totals.

## Stopping and resetting

Compose needs the project name, which `pnpm run server:lgtm` derives from the
port:

```sh
docker compose -p grafana-echarts-panel-lgtm-3010 -f docker-compose-lgtm.yaml down     # stop, keep data
docker compose -p grafana-echarts-panel-lgtm-3010 -f docker-compose-lgtm.yaml down -v  # and drop the volumes
```

Loki, Tempo and Prometheus data lives in named volumes, so a restart keeps the
history — worth knowing when a panel shows data older than the container.
