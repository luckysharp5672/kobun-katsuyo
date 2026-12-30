import { defineConfig } from 'vite';
// base を相対にしておくと、サブフォルダ（GitHub Pages など）に置いても動く
export default defineConfig({ base: './', server: { open: true } });
