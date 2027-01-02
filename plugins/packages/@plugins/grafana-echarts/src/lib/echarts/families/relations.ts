import { GraphChart, SankeyChart, ChordChart } from 'echarts/charts';
import { registerChordFill } from '../extensions/chordFill';
import { registerGraphSideCurveness } from '../extensions/graphSideCurveness';
import { registerFamily } from '../echarts';

export function register() {
  registerFamily([GraphChart, SankeyChart, ChordChart], [registerChordFill, registerGraphSideCurveness]);
}
