// The field config write of the panel change handlers.
// Scenes `VizPanel.changePluginType` reads no field config back from a handler, so a handler changes the state
// object in place. Scenes can render before the handler and keep data with the cleared field config
// (`_dataWithFieldConfig`). Only `onFieldConfigChange` clears that data, and only the panel component can call it.
// https://github.com/grafana/scenes/blob/main/packages/scenes/src/components/VizPanel/VizPanel.tsx
import { type FieldConfigSource, type PanelModel } from '@grafana/data';

/** The field config objects that a handler changed and that Scenes did not apply again. */
const changed = new WeakSet<FieldConfigSource>();

/** Changes `panel.fieldConfig` in place and records the object for `takeChangedFieldConfig`. */
export function writeFieldConfig(panel: PanelModel, fieldConfig: FieldConfigSource): void {
  Object.assign(panel.fieldConfig, fieldConfig);
  changed.add(panel.fieldConfig);
}

/** True one time for a field config object that a handler changed. The caller must then call `onFieldConfigChange`. */
export const takeChangedFieldConfig = (fieldConfig: FieldConfigSource): boolean => changed.delete(fieldConfig);
