import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

// base: './' makes the build work from any sub-path (GitHub Pages, Netlify, Vercel, a plain folder).
export default defineConfig({
  plugins: [react()],
  base: './',
});
