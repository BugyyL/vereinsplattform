import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

// base './' damit die App unter https://<konto>.github.io/<repo>/ läuft
export default defineConfig({ plugins: [react()], base: './' });
