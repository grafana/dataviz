# Temporary time range selector

This directory owns the renderer's standalone time range selection UI until the upstream package exports it.

Source: [grafana/grafana PR #138415](https://github.com/grafana/grafana/pull/138415), revision
`b231896a5c7d9de5a5569e09650ea38b9962e66e`, under `packages/grafana-ui/src/`.
The source package uses the Apache-2.0 license. The renderer package uses the same license.

`TimeRangeSelector` is the renamed `DateTimePickers/TimeRangePicker/TimePickerContent`.
Its local calendar, range, and timezone helpers come from the same revision. `options.ts` and `utils.ts`
come from `DateTimePickers`; `floating.ts` comes from `utils`; `getModalStyles.ts` comes from
`components/Modal`; `mixins.ts` retains only `getFocusStyles` from `themes/mixins.ts`.
Public UI components come from the pinned `@grafana/ui` package.

Upstream fixes included:

- [grafana #138519](https://github.com/grafana/grafana/pull/138519): remove the conflicting
  `aria-roledescription` from the presentation list. Option labels and keyboard selection remain unchanged.

Local changes:

- Default quick ranges belong to the selector.
- The picker shell omits backward, forward, zoom, and Grafana time-sync controls.
- The renderer uses compact tabs at every viewport width and hides history and timezone/fiscal-year controls.
- The unused timezone footer and offset component are omitted. The trigger tooltip still uses timezone helpers.
- Storage failures do not prevent range selection.
- Clipboard buttons are omitted because sandbox hosts can block clipboard access.
- Only the compact tabbed layout and inline calendar are retained. Unused fullscreen, legacy, and modal calendar code is removed.
- Enter applies a search result only after the user enters a nonempty search.
- Only picker test IDs are kept locally; importing the complete selector registry adds unrelated dashboard code.
- The picker does not flip when its content changes height. It caps its height to the space below the button and scrolls, and opens above only when the space below is too small.
- Imports and formatting use the renderer toolchain.

Track adoption in [dataViz #296](https://github.com/grafana/dataviz/issues/296).
Replace this directory with `TimeRangeSelector` and `TimeRangeSelectorProps` from `@grafana/ui/unstable`
after [grafana #138503](https://github.com/grafana/grafana/issues/138503) and the compact picker changes
are published, targeting 13.4. Check the actual package contents before removing this copy.
Keep the renderer trigger and popover shell, and retain the interaction tests during the cutover.

The trigger tooltip uses `TimeZoneDescription`, `TimeZoneTitle`, and `timeZoneUtils`.
These files and the `@grafana/data/unstable` type path are required even without the footer.
