import { VizOrientation } from '@grafana/data';
import { BigValueTextMode } from '@grafana/schema';
import { fireEvent, screen } from '@testing-library/react';
import { height, width } from 'test/panel';
import { cpuFrame, linkedFrame, renderStat, seriesFrame } from 'test/statCanvas';

// The DOM element above each cell of the stat panel: its data links, its browser tooltip, and its text for a
// screen reader. The browser gives the keyboard focus and the Enter and Space keys of an `<a>` and a `<button>`,
// so the claims are about the element, and jsdom does not test the keys.

const renderPanel = renderStat;

describe('stat cells', () => {
  // The host and the path of each opened link. A URL with its scheme is not in this file: the test name reader
  // (`test/testSource.ts`) reads the two slashes of a URL as the start of a comment.
  let hrefs: string[];
  const onDocumentClick = (event: MouseEvent) => {
    if (event.target instanceof HTMLAnchorElement) {
      hrefs.push(`${event.target.host}${event.target.pathname}`);
      // jsdom has no navigation.
      event.preventDefault();
    }
  };
  beforeEach(() => {
    hrefs = [];
    document.addEventListener('click', onDocumentClick);
  });
  afterEach(() => document.removeEventListener('click', onDocumentClick));

  it('opens the link of a value with one link on a click', async () => {
    await renderPanel([linkedFrame(1)]);
    fireEvent.click(screen.getByRole('link', { name: 'cpu: 72%' }));
    expect(hrefs).toEqual(['example.com/1']);
    expect(screen.queryByText('Data links')).toBeNull();
  });

  it('gives the title of the link as the tooltip of a value with one link', async () => {
    await renderPanel([linkedFrame(1)], { textMode: BigValueTextMode.ValueAndName });
    expect(screen.getByRole('link', { name: 'cpu: 72%' }).title).toBe('Link 1');
  });

  it('gives the name that the text mode hides, and not the title of the link, as the tooltip of a value with one link', async () => {
    await renderPanel([linkedFrame(1)], { textMode: BigValueTextMode.Value });
    expect(screen.getByRole('link', { name: 'cpu: 72%' }).title).toBe('cpu');
  });

  it('opens a menu with each link of a value with two links on a click', async () => {
    await renderPanel([linkedFrame(2)]);
    fireEvent.click(screen.getByRole('button', { name: 'cpu: 72%' }), { detail: 1 });
    expect(hrefs).toEqual([]);
    expect(screen.getByText('Data links')).toBeDefined();
    expect(screen.getByRole('menuitem', { name: 'Link 1' }).getAttribute('href')).toContain('example.com/1');
    expect(screen.getByRole('menuitem', { name: 'Link 2' }).getAttribute('href')).toContain('example.com/2');
  });

  it('opens the menu on a click from the keyboard, which has no pointer position', async () => {
    await renderPanel([linkedFrame(2)]);
    fireEvent.click(screen.getByRole('button', { name: 'cpu: 72%' }), { detail: 0 });
    expect(screen.getByText('Data links')).toBeDefined();
  });

  it('gives the name that the text mode hides as the tooltip of a value with two links', async () => {
    await renderPanel([linkedFrame(2)], { textMode: BigValueTextMode.Value });
    expect(screen.getByRole('button', { name: 'cpu: 72%' }).title).toBe('cpu');
  });

  it('gives no tooltip to a value with two links that shows its name and its value', async () => {
    await renderPanel([linkedFrame(2)], { textMode: BigValueTextMode.ValueAndName });
    expect(screen.getByRole('button', { name: 'cpu: 72%' }).title).toBe('');
  });

  it('gives no link and no button to a value with no link', async () => {
    await renderPanel([cpuFrame]);
    expect(screen.getByText('cpu: 72%')).toBeDefined();
    expect(screen.queryByRole('link')).toBeNull();
    expect(screen.queryByRole('button')).toBeNull();
  });

  it('gives the name that the text mode hides as the tooltip of a value with no link', async () => {
    await renderPanel([cpuFrame], { textMode: BigValueTextMode.Value });
    expect(screen.getByTitle('cpu').textContent).toBe('cpu: 72%');
  });

  it('gives no tooltip to a value with no link that shows its name and its value', async () => {
    await renderPanel([cpuFrame], { textMode: BigValueTextMode.ValueAndName });
    expect(screen.getByText('cpu: 72%').parentElement!.title).toBe('');
  });

  it('gives the link only to the value that has it when the panel has more than one value', async () => {
    const linked = linkedFrame(1);
    const frame = seriesFrame(2);
    // The second value has the link, and the first has none.
    frame.fields[2].config = { ...frame.fields[2].config, links: linked.fields[1].config.links };
    await renderPanel([frame]);
    expect(screen.getAllByRole('link').map((link) => link.textContent)).toEqual(['server-2: 11']);
    expect(screen.getByText('server-1: 22')).toBeDefined();
  });

  it('puts each element on its cell: two values are side by side', async () => {
    await renderPanel([seriesFrame(2)]);
    const boxes = ['server-1: 22', 'server-2: 11'].map((text) => screen.getByText(text).parentElement!.style);
    expect(boxes.map((box) => box.top)).toEqual(['0px', '0px']);
    expect(boxes.map((box) => box.height)).toEqual([`${height}px`, `${height}px`]);
    expect(parseFloat(boxes[0].left)).toBe(0);
    expect(parseFloat(boxes[1].left)).toBeGreaterThan(width / 2);
    expect(parseFloat(boxes[1].left) + parseFloat(boxes[1].width)).toBe(width);
  });

  it('puts each element on its cell in the horizontal orientation: one value is below the other', async () => {
    await renderPanel([seriesFrame(2)], { orientation: VizOrientation.Horizontal });
    const boxes = ['server-1: 22', 'server-2: 11'].map((text) => screen.getByText(text).parentElement!.style);
    expect(boxes.map((box) => box.left)).toEqual(['0px', '0px']);
    expect(boxes.map((box) => box.width)).toEqual([`${width}px`, `${width}px`]);
    expect(parseFloat(boxes[0].top)).toBe(0);
    expect(parseFloat(boxes[1].top)).toBeGreaterThan(height / 2);
    expect(parseFloat(boxes[1].top) + parseFloat(boxes[1].height)).toBe(height);
  });

  it('draws a value with links as a value with no link', async () => {
    const plain = await renderStat([cpuFrame]);
    const linked = await renderStat([linkedFrame(2)]);
    expect(linked.seriesEvents).toEqual(plain.seriesEvents);
  });
});
