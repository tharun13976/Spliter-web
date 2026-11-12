import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

export default defineConfig({
  plugins: [react()],
  // The privacy policy markdown lives in ../docs and is imported as text.
  server: { port: 5173, fs: { allow: ['..'] } },
  build: { target: 'es2022' },
});
