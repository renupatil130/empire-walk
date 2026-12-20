import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';

// VITE_API_URL points the dashboard at the API (defaults to http://localhost:4000).
export default defineConfig({
  plugins: [react()],
  server: { port: 5173 },
});
