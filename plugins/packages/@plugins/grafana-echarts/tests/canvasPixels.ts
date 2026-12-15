import { type Locator } from '@playwright/test';

/**
 * The number of pixels with a hue in all canvas layers of the panel. The axes, the grid, the labels and the
 * messages are gray, so only the drawn data has a hue.
 */
export function huePixels(panel: Locator): Promise<number> {
  return panel.locator('canvas').evaluateAll((layers: HTMLCanvasElement[]) =>
    layers.reduce((count, layer) => {
      const { data } = layer.getContext('2d')!.getImageData(0, 0, layer.width, layer.height);
      for (let i = 0; i < data.length; i += 4) {
        const [r, g, b] = [data[i], data[i + 1], data[i + 2]];
        if (data[i + 3] > 0 && Math.max(r, g, b) - Math.min(r, g, b) > 40) {
          count++;
        }
      }
      return count;
    }, 0)
  );
}
