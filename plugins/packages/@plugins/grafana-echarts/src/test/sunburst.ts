import { type EChartsType, type graphic } from 'echarts';

type Point = [number, number];

export interface ArcLabel {
  text: string;
  /** The corners of the label box, relative to the center of the chart. */
  corners: Point[];
  arc: { r0: number; r: number; startAngle: number; endAngle: number };
}

/** The label of each sunburst arc that is drawn, with the arc. */
export function getArcLabels(chart: EChartsType): ArcLabel[] {
  const labels: ArcLabel[] = [];
  for (const el of chart.getZr().storage.getDisplayList(true)) {
    const label = el.getTextContent?.();
    if (el.type !== 'sector' || !label?.style.text || label.ignore || label.invisible) {
      continue;
    }
    const { cx, cy, r0, r, startAngle, endAngle } = (el as graphic.Sector).shape;
    const box = label.getBoundingRect();
    const corners = [box.x, box.x + box.width].flatMap((x) =>
      [box.y, box.y + box.height].map((y): Point => {
        const [globalX, globalY] = label.transformCoordToGlobal(x, y);
        return [globalX - cx, globalY - cy];
      })
    );
    labels.push({ text: label.style.text, corners, arc: { r0, r, startAngle, endAngle } });
  }
  return labels;
}

/** True when each corner of the label box is in the arc, with a tolerance of half a pixel. */
export function isInsideArc({ corners, arc }: ArcLabel): boolean {
  const { r0, r, startAngle, endAngle } = arc;
  const middle = (startAngle + endAngle) / 2;
  const half = Math.abs(endAngle - startAngle) / 2;
  return corners.every(([x, y]) => {
    const radius = Math.hypot(x, y);
    const fromMiddle = Math.atan2(y, x) - middle;
    const angle = Math.abs(Math.atan2(Math.sin(fromMiddle), Math.cos(fromMiddle)));
    return radius >= r0 - 0.5 && radius <= r + 0.5 && (angle - half) * radius <= 0.5;
  });
}
