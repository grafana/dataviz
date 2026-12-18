import { createTheme } from '@grafana/data';
import { getDiffShares } from 'lib/echarts/converters/hierarchy';
import { getDiffColor, getPackageColor } from './flameGraphColors';

const dark = createTheme();
const light = createTheme({ colors: { mode: 'light' } });

describe('flame graph package colors', () => {
  it('hashes the package name with MurmurHash3 into the palette of core Flame graph', () => {
    // The MurmurHash3 of "hello" is 0x248bfa47, a published test vector: the color at index 7 of 24.
    expect(getPackageColor('hello', dark)).toBe('hsl(47, 100%, 73%)');
    expect(getPackageColor('hello', light)).toBe('rgb(255, 255, 155)');
  });

  it.each([
    ['Go', 'net/http.(*conn).serve', 'net/http.HandlerFunc.ServeHTTP'],
    ['Java', 'java/util/concurrent/ThreadPoolExecutor.runWorker', 'java/util/concurrent/ThreadPoolExecutor.getTask'],
    ['Python', 'lib/flask/app.py:wsgi_app:1520', 'lib/flask/views.py:dispatch_request:84'],
    ['Ruby', 'app/models/user.rb:42 - validate', 'app/models/order.rb:7 - total'],
    ['PHP', '/var/www/app/Http/Kernel.php:handle', '/var/www/app/Http/Router.php:dispatch'],
    [
      'Node.js',
      './node_modules/express/lib/router/index.js:handle:284',
      './node_modules/express/lib/view.js:render:135',
    ],
  ])('gives the functions of one %s package one color', (_, first, second) => {
    expect(getPackageColor(first, dark)).toBe(getPackageColor(second, dark));
  });
});

describe('flame graph diff colors', () => {
  const color = (value: number, valueRight: number, total = 200, totalRight = 100) =>
    getDiffColor(getDiffShares(value, valueRight, total, totalRight));

  it('goes from green for a decrease to gray to red for an increase, and to a brighter red after +100%', () => {
    expect(color(0, 0)).toBe('rgb(148, 142, 142)');
    expect(color(50, 25)).toBe('rgb(148, 142, 142)');
    expect(color(60, 20)).toBe('rgb(74, 156, 71)');
    expect(color(50, 0)).toBe('rgb(0, 170, 0)');
    expect(color(60, 40)).toBe('rgb(200, 0, 0)');
    expect(color(70, 50)).toBe('rgb(226, 0, 0)');
    expect(color(80, 70)).toBe('rgb(255, 0, 0)');
  });

  it('gives the brightest red to a frame that only the comparison profile has, and gray when a profile is empty', () => {
    expect(color(30, 30)).toBe('rgb(255, 0, 0)');
    expect(color(30, 0, 100, 0)).toBe('rgb(148, 142, 142)');
    expect(color(30, 30, 100, 100)).toBe('rgb(148, 142, 142)');
  });
});
