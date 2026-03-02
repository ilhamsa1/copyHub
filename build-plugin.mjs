import esbuild from 'esbuild';
import { argv } from 'process';

const watch = argv.includes('--watch');

const ctx = await esbuild.context({
  entryPoints: ['src/plugin/code.ts'],
  bundle: true,
  outfile: 'dist/code.js',
  target: 'es6',
  format: 'iife',
  logLevel: 'info',
});

if (watch) {
  await ctx.watch();
  console.log('Watching plugin code for changes...');
} else {
  await ctx.rebuild();
  await ctx.dispose();
}
