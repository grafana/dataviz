// The adapters of the Renderer bundle, by `panel.type`. A new visualization adds its adapters here.
import { type Adapter } from '../adapter';
import { ECHARTS_ADAPTERS } from './echarts';

export const ADAPTERS: Record<string, Adapter> = { ...ECHARTS_ADAPTERS };

export { TABLE_VIEW } from './table';
