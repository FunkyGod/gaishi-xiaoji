import { defineConfig } from 'vite';
import path from 'node:path';
const root = process.cwd();
const three160 = path.resolve(root, 'vendor/three160');
export default defineConfig({
  base: './',
  publicDir: false,
  resolve: {
    alias: [
      { find: /^three$/, replacement: path.join(three160, 'build/three.module.js') },
    ],
  },
  build: {
    outDir: 'dist/douyin-build',
    emptyOutDir: true,
    target: 'es2020',
    assetsInlineLimit: 4096,
    minify: 'esbuild',
    sourcemap: false,
    modulePreload: false,
    rollupOptions: {
      input: {
        main: path.resolve(root, 'src/douyin/main.js'),
        'scenes/feed': path.resolve(root, 'src/douyin/scenes/feed.js'),
        'scenes/detail': path.resolve(root, 'src/douyin/scenes/detail.js'),
      },
      output: {
        format: 'es',
        entryFileNames: '[name].js',
        chunkFileNames: 'game/[name]-[hash].js',
        assetFileNames: 'assets/[name][extname]',
      },
    },
  },
});
