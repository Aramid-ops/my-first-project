import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';

// Հրապարակում՝ gh-pages ճյուղի admin/ թղթապանակ → https://aramid-ops.github.io/my-first-project/admin/
export default defineConfig({
  base: '/my-first-project/admin/',
  plugins: [react()],
});
