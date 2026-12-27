import { defineConfig } from 'vite';
import path from 'node:path';
export default defineConfig({
  base: './',
  publicDir: false,
  build: {
    outDir: 'dist/xhs-build',
    emptyOutDir: true,
    target: 'es2017',
    cssCodeSplit: false,
    lib: { entry: path.resolve(process.cwd(), 'src/xhs-entry.js'), name: 'GaishiXiaoji', formats: ['iife'], fileName: () => 'app.js' },
    rollupOptions: { output: { inlineDynamicImports: true, assetFileNames: 'assets/[name][extname]' } },
    assetsInlineLimit: 0,
    minify: 'esbuild',
    sourcemap: false,
  },
});
