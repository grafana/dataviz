import { type HierarchyTreeItem } from 'lib/echarts/tooltip/types';
import { measureTextWidth } from 'lib/grafana/fitFontSize';

// The default font of the labels: https://github.com/apache/echarts/blob/6.1.0/src/model/globalDefault.ts
const LABEL_FONT = { fontFamily: "'Microsoft YaHei', sans-serif", fontSize: 12 };

interface SunburstLabel {
  lineHeight?: number;
  formatter?: (params: { name: string; value: number }) => string;
}

interface Arc {
  innerRadius: number;
  outerRadius: number;
  /** In radians. */
  angle: number;
}

/** Remove the last lines of each label that is larger than its arc. ECharts draws them over the other arcs. */
export function fitSunburstLabels(
  roots: HierarchyTreeItem[],
  radius: number,
  { lineHeight = LABEL_FONT.fontSize, formatter = ({ name }) => name }: SunburstLabel = {}
): HierarchyTreeItem[] {
  const ringWidth = radius / countLevels(roots);
  const total = sumValues(roots);

  const fitLevel = (nodes: HierarchyTreeItem[], level: number): HierarchyTreeItem[] =>
    nodes.map((node) => {
      const value = getDrawnValue(node);
      const lines = formatter({ name: node.name, value }).split('\n');
      const count = countFittingLines(lines, lineHeight, {
        innerRadius: level * ringWidth,
        outerRadius: (level + 1) * ringWidth,
        angle: (value / total) * 2 * Math.PI,
      });
      return {
        ...node,
        label: {
          ...node.label,
          ...(count === 0 && { show: false }),
          formatter: () => lines.slice(0, count).join('\n'),
        },
        ...(node.children && { children: fitLevel(node.children, level + 1) }),
      };
    });

  return fitLevel(roots, 0);
}

function countLevels(nodes: HierarchyTreeItem[]): number {
  return nodes.length > 0 ? 1 + Math.max(...nodes.map(({ children = [] }) => countLevels(children))) : 0;
}

/** ECharts draws a negative value as 0, and a node with no value as the sum of its children. */
function getDrawnValue({ value, children = [] }: HierarchyTreeItem): number {
  const hasValue = value != null && !isNaN(value);
  return hasValue ? Math.max(value, 0) : sumValues(children);
}

function sumValues(nodes: HierarchyTreeItem[]): number {
  return nodes.reduce((sum, node) => sum + getDrawnValue(node), 0);
}

function countFittingLines(lines: string[], lineHeight: number, arc: Arc): number {
  const widths = lines.map((text) => measureTextWidth({ text, ...LABEL_FONT }) ?? 0);
  let count = lines.length;
  while (count > 0 && !fitsArc(Math.max(...widths.slice(0, count)), count * lineHeight, arc)) {
    count--;
  }
  return count;
}

/** The label is in the middle of the arc, and its text goes along the radius. */
function fitsArc(width: number, height: number, { innerRadius, outerRadius, angle }: Arc): boolean {
  const isFullCircle = innerRadius === 0 && angle >= 2 * Math.PI;
  if (isFullCircle) {
    return Math.hypot(width, height) / 2 <= outerRadius;
  }
  const textStart = (innerRadius + outerRadius - width) / 2;
  const textEnd = textStart + width;
  const fitsRing = Math.hypot(textEnd, height / 2) <= outerRadius;
  const fitsAngle = angle >= Math.PI || height / 2 <= textStart * Math.tan(angle / 2);
  return fitsRing && fitsAngle;
}
