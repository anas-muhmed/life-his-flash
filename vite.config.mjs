import { defineConfig } from 'vite';
import tailwindcss from '@tailwindcss/vite';
export default defineConfig({
  root: 'web',
  plugins: [tailwindcss()],
  build: {outDir:'dist',emptyOutDir:true,rolldownOptions:{input:['web/index.html','web/reference-admin.html','web/company.html']}},
});
