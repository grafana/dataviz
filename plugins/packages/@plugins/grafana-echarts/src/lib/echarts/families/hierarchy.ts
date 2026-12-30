import { TreemapChart, SunburstChart, CustomChart } from 'echarts/charts';
import { registerFamily } from '../echarts';
import { registerTreemapViewRoot } from '../extensions/treemapViewRoot';

export function register() {
  registerFamily([TreemapChart, SunburstChart, CustomChart], [registerTreemapViewRoot]);
}
