import { ThemeRiverChart, ScatterChart } from 'echarts/charts';
import { SingleAxisComponent } from 'echarts/components';
import { registerFamily } from '../echarts';

export function register() {
  registerFamily([ThemeRiverChart, ScatterChart, SingleAxisComponent]);
}
