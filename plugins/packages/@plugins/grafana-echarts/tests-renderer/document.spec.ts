import { expect, test } from '@playwright/test';
import { execFileSync } from 'node:child_process';

import { draw, fixtureSpec, readMessages, settle } from './harness';

function bars(title: string, fixedColor: string, values: number[]) {
  const spec = fixtureSpec('smoke-barchart');
  const data = spec.data as { results: { A: { frames: Array<{ data: { values: unknown[] } }> } } };
  data.results.A.frames[0].data.values[1] = values;
  const defaults = { min: 0, max: 100, color: { mode: 'fixed', fixedColor } };
  return {
    ...spec,
    theme: 'dark',
    panel: { ...(spec.panel as object), title, fieldConfig: { defaults, overrides: [] } },
  };
}

test('offline document preserves both updated charts in a full-page PNG and printed PDF', async ({ page }) => {
  const initial = bars('Initial', '#ff0000', [50, 50, 50, 50, 50]);
  const { requests } = await draw(page, initial, { onRefresh: true, size: { width: 480, height: 320 } });
  await page.setViewportSize({ width: 640, height: 480 });
  await page
    .locator('#app')
    .evaluate((el) => el.setAttribute('style', 'display:block;border:0;width:640px;height:800px'));
  const frame = page.frames()[1];
  await frame.evaluate(
    async ({ initial, first, second }) => {
      const root = document.getElementById('root')!;
      const other = document.createElement('div');
      root.after(other);
      other.style.cssText = root.style.cssText;
      const { renderChart } = window as unknown as {
        renderChart: typeof import('@grafana/viz-contract/renderer-api').render;
      };
      let ready!: () => void;
      const drawn = new Promise<void>((resolve) => {
        ready = resolve;
      });
      const handle = renderChart(other, initial, { onRefresh: () => undefined, onState: () => ready() });
      await drawn;
      const style = document.createElement('style');
      style.textContent = '* { font-family: monospace !important; }';
      document.head.append(style);
      other.style.cssText = root.style.cssText = 'width:640px;height:400px';
      window.postMessage({ type: 'update', spec: first }, '*');
      handle.update(second);
    },
    {
      initial,
      first: bars('East', '#00cc66', [90, 10, 10, 10, 10]),
      second: bars('West', '#cc66ff', [10, 10, 10, 10, 90]),
    }
  );
  for (const name of ['East', 'West']) {
    const heading = frame.getByRole('heading', { name });
    await expect(heading).toBeVisible();
    await expect(heading).toHaveCSS('font-family', 'monospace');
  }
  await settle(page);
  function rectangles(nodes: Element[]) {
    return nodes.map((node) => {
      const { x, y, width, height } = node.getBoundingClientRect();
      return { x, y, width, height };
    });
  }
  const markers = frame.getByTestId('series-icon');
  await expect(markers).toHaveCount(2);
  const legends = await markers.evaluateAll(rectangles);
  const refresh = frame.getByRole('button', { name: 'Refresh' }).locator('svg');
  await expect(refresh).toHaveCount(2);
  const icons = await refresh.evaluateAll(rectangles);
  const png = await page.screenshot({ fullPage: true });
  const pdf = await page.pdf({ width: '640px', height: '800px', printBackground: false });
  expect(execFileSync('pdfinfo', ['-'], { input: pdf, encoding: 'utf8' })).toMatch(/^Pages:\s+1$/m);
  const printed = execFileSync('pdftoppm', ['-singlefile', '-r', '96', '-png', '-'], { input: pdf });
  for (const [name, bytes] of Object.entries({ png, printed })) {
    const result = await page.evaluate(
      async ({ src, legends, icons }) => {
        const image = new Image();
        image.src = src;
        await image.decode();
        const canvas = document.createElement('canvas');
        canvas.width = image.width;
        canvas.height = image.height;
        const ctx = canvas.getContext('2d')!;
        ctx.drawImage(image, 0, 0);
        return legends.map(({ x, y, width, height }, i) => {
          const color = i === 0 ? [0, 204, 102] : [204, 102, 255];
          // Bars have a translucent fill. Legend markers use the solid series color.
          function count(left: number, top: number, w: number, h: number, tolerance = 12) {
            const pixels = ctx.getImageData(left, top, w, h).data;
            let hits = 0;
            for (let j = 0; j < pixels.length; j += 4) {
              if (color.every((v, k) => Math.abs(pixels[j + k] - v) < tolerance)) {
                hits++;
              }
            }
            return hits;
          }
          function ink(left: number, top: number, w: number, h: number) {
            const pixels = ctx.getImageData(left, top, w, h).data;
            return pixels.filter((value, index) => index % 4 === 0 && value > 150).length;
          }
          const svg = icons[i];
          const top = i * 400;
          return {
            refreshInk: ink(svg.x, svg.y, svg.width, svg.height),
            titleInk: ink(0, top + 40, 200, 30),
            axisInk: ink(40, top + 354, 590, 20),
            marker: count(x, y, width, height),
            left: count(40, i * 400 + 80, 180, 120, 60),
            right: count(460, i * 400 + 80, 175, 120, 60),
            background: Array.from(ctx.getImageData(636, i * 400 + 396, 1, 1).data),
          };
        });
      },
      { src: 'data:image/png;base64,' + bytes.toString('base64'), legends, icons }
    );
    // The tall bar moves to opposite ends. Neither the initial data nor a blank canvas can pass.
    for (const [i, chart] of result.entries()) {
      expect(chart.refreshInk, name).toBeGreaterThan(5);
      expect(chart.axisInk, name).toBeGreaterThan(50);
      expect(chart.titleInk, name).toBeGreaterThan(20);
      expect(chart.background, name).toEqual([17, 20, 25, 255]);
      expect(chart.marker, name).toBeGreaterThan(5);
      expect(i === 0 ? chart.left : chart.right, name).toBeGreaterThan(5000);
      expect(i === 0 ? chart.right : chart.left, name).toBe(0);
    }
  }
  expect(requests).toEqual([]);
  expect((await readMessages(page)).filter((m) => ['csp', 'error'].includes(m.type))).toEqual([]);
});
