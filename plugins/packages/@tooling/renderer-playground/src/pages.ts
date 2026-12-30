import { copyFileSync, rmSync } from 'node:fs';
import { resolve } from 'node:path';

import { build } from './build.ts';

rmSync('dist', { recursive: true, force: true });
await build(resolve('dist/playground'), 'production');
copyFileSync('.renderer/standalone.js.LICENSE.txt', 'dist/playground/standalone.js.LICENSE.txt');
copyFileSync('.renderer/LICENSE', 'dist/playground/LICENSE');
copyFileSync('node_modules/@fontsource-variable/inter/LICENSE', 'dist/playground/inter-LICENSE.txt');
