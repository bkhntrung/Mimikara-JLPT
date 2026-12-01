import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

// https://vitejs.dev/config/
export default defineConfig({
  plugins: [react()],
  // public/ chỉ chứa audio (vài trăm MB): dev server vẫn phát, build không chép vào dist/
  build: { copyPublicDir: false },
  server: {
    port: 3000,
    open: false
  }
});
