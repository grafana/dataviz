import { expect, test } from '@grafana/plugin-e2e';
import { type Locator } from '@playwright/test';

// The proximity hover of a time axis (`lib/echarts/tooltip/proximity`) in tooltip mode Single: the tooltip shows
// the series that draws nearest to the cursor. Each panel has the fields `a` and `b` in one stack or on one axis.
// The cursor moves down one column of the plot, and the test reads the series of each tooltip in that order.

// The step is less than the focus band (30 px), so the cursor does not go past a line with no tooltip.
const STEP_PX = 12;

const FIELD_VALUES: Record<string, number[]> = {
  a: [10, 15, 18, 20, 22, 24, 25],
  b: [5, 6, 7, 8, 9],
};

const cases = [
  // `b` draws at the top of the stack, above `a`.
  { id: '1', title: 'Stacked lines', order: ['b', 'a'] },
  { id: '3', title: '100% stack', order: ['b', 'a'] },
  // No timestamp has the two fields. At a timestamp of `b`, `a` adds 0, so the points of `b` draw below `a`.
  // The column is between the second timestamp of `a` and the second timestamp of `b`.
  {
    id: '9',
    title: 'Two stacked queries, unequal timestamps',
    order: ['a', 'b'],
    times: { a: '00:15:00', b: '00:22:30' },
  },
  // The column is on the second timestamp of `b`. `a` draws a point there with no field value, which shows no
  // tooltip. The plot width sets if the nearest point of `a` is in the limit of the search across a gap, so the
  // test reads only the last series.
  {
    id: '9',
    title: 'Two stacked queries, unequal timestamps, at a timestamp of b',
    order: ['b'],
    times: { a: '00:15:00', b: '00:22:30' },
    onTimestampOfB: true,
  },
  // `b` draws below zero.
  { id: '5', title: 'Negative Y', order: ['a', 'b'] },
];

/**
 * The x in the canvas of each timestamp of `b`, in the panel with unequal timestamps. `a` is the first series
 * (green), and it draws a point on the zero line at each timestamp of `b`. Thus the lowest green pixels of the
 * canvas are those points. The plot width changes with the Grafana version, so the test reads the pixels.
 */
function timestampsOfB(canvas: Locator): Promise<number[]> {
  return canvas.evaluate((el: HTMLCanvasElement) => {
    const { data } = el.getContext('2d')!.getImageData(0, 0, el.width, el.height);
    const isGreen = (x: number, y: number) => {
      const i = (y * el.width + x) * 4;
      return data[i + 3] > 0 && data[i + 1] - Math.max(data[i], data[i + 2]) > 40;
    };
    const columns = Array.from({ length: el.width }, (_, x) => x);
    let bottom = el.height - 1;
    while (bottom > 2 && !columns.some((x) => isGreen(x, bottom))) {
      bottom--;
    }
    // The 3 lowest rows of a point. A space of more than 3 px starts the next point.
    const xs = columns.filter((x) => [0, 1, 2].some((dy) => isGreen(x, bottom - dy)));
    const centers: number[] = [];
    let start = xs[0];
    xs.forEach((x, i) => {
      if (i + 1 === xs.length || xs[i + 1] - x > 3) {
        centers.push((start + x) / 2);
        start = xs[i + 1];
      }
    });
    // Canvas pixels to CSS pixels.
    return centers.map((x) => (x * el.getBoundingClientRect().width) / el.width);
  });
}

for (const { id, title, order, times, onTimestampOfB } of cases) {
  test(`${title}: the tooltip shows the series that draws at the cursor`, async ({
    gotoPanelEditPage,
    readProvisionedDashboard,
    selectors,
    page,
  }) => {
    const dashboard = await readProvisionedDashboard({ fileName: 'cartesian/cartesian-proximity-hover.json' });
    // The edit page draws the panel at once. In the dashboard, a panel below the window does not draw.
    const panelEditPage = await gotoPanelEditPage({ dashboard, id });
    const canvas = panelEditPage.panel.locator.locator('canvas').first();
    const tooltip = panelEditPage.getByGrafanaSelector(selectors.components.Panels.Visualization.Tooltip.Wrapper);
    await canvas.waitFor();
    const nextFrame = () =>
      page.evaluate(() => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve))));

    // The chart draws its lines after the canvas is in the page, so the scan runs again until it sees the lines.
    await expect(async () => {
      const box = (await canvas.boundingBox())!;
      let x = box.x + box.width * 0.15;
      if (times) {
        // A hovered point draws larger, so the cursor goes out of the plot before the test reads the pixels.
        await page.mouse.move(0, 0);
        await nextFrame();
        const [first, second] = await timestampsOfB(canvas);
        expect(second).toBeGreaterThan(first);
        // The timestamps of `a` and `b` alternate. In the middle of two of them, each field has a point
        // less than 15 px from the cursor, which is the limit of the search across a gap.
        x = box.x + second - (onTimestampOfB ? 0 : (second - first) / 4);
      }
      const seen: string[] = [];
      // The point of `a` is some pixels high, so the scan on a timestamp of `b` has a small step.
      for (let y = box.y; y < box.y + box.height; y += onTimestampOfB ? 2 : STEP_PX) {
        await page.mouse.move(x, y);
        // The tooltip state updates in the frame after the mouse event.
        await nextFrame();
        const text = (await tooltip.count()) > 0 ? await tooltip.first().innerText() : '';
        // The last two lines of the tooltip are the series label and the value.
        const [name, value] = text.split('\n').slice(-2);
        if (name in FIELD_VALUES) {
          // The tooltip shows the field value, not the drawn value.
          expect(FIELD_VALUES[name]).toContain(Number(value));
          if (times) {
            // The tooltip shows the point of the field that is nearest to the cursor.
            expect(text).toContain(times[name as keyof typeof times]);
          }
          if (seen.at(-1) !== name) {
            seen.push(name);
          }
        }
      }
      expect(onTimestampOfB ? seen.slice(-1) : seen).toEqual(order);
    }).toPass();
  });
}
