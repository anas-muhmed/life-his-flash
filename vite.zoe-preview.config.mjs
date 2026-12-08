import {fileURLToPath} from 'node:url';
import {defineConfig} from 'vite';
import tailwindcss from '@tailwindcss/vite';

export default defineConfig({
  root:fileURLToPath(new URL('./web',import.meta.url)),
  plugins:[tailwindcss()],
  optimizeDeps:{entries:['zoe-preview/index.html']},
  server:{host:'127.0.0.1',port:4184,strictPort:true,open:false},
  build:{
    outDir:fileURLToPath(new URL('./dist/zoe-preview',import.meta.url)),
    emptyOutDir:true,
    rolldownOptions:{input:fileURLToPath(new URL('./web/zoe-preview/index.html',import.meta.url))},
  },
});
