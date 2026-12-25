import { build } from 'esbuild';
await build({ entryPoints: ['src/cli.ts', 'src/compiler.ts', 'src/geometry.ts', 'src/present.ts', 'src/launchers.ts'], outdir: 'dist', bundle: true, platform: 'node', format: 'esm', packages: 'external', target: 'node22', banner: { js: '#!/usr/bin/env node' } });
