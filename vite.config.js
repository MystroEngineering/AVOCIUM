import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

// Mode serveur (npm run dev:serveur) : l'API locale est servie sous la même origine via le proxy,
// ce qui garde les cookies SameSite=Strict et le contrôle d'Origin de l'API.
export default defineConfig({
  plugins: [react()],
  server: { proxy: { '/api': { target: process.env.AVOCIUM_API || 'http://localhost:3000', changeOrigin: false } } },
});
