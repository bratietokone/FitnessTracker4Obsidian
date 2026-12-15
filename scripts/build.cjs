'use strict';
const esbuild = require('esbuild');
esbuild.buildSync({
  entryPoints: ['src/main.ts'],
  outfile: 'main.js',
  bundle: true,
  platform: 'node',
  // Explicit browser entry: do not bundle fflate's Node worker_threads path.
  alias: { fflate: 'fflate/browser' },
  format: 'cjs',
  target: 'es2021',
  external: ['obsidian', '@codemirror/view'],
  logLevel: 'info'
});
