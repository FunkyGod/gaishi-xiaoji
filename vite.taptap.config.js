import { defineConfig } from 'vite';

// TapTap 开发者平台 H5 构建配置：独立输出目录，避免影响主版本与其他平台构建产物。
export default defineConfig({
  base: './',
  build: {
    outDir: 'dist-taptap',
    emptyOutDir: true,
  },
});
