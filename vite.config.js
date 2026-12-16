import { defineConfig, loadEnv } from 'vite';

/**
 * Injects the backend origin (VITE_API_BASE_URL) into the CSP `connect-src`
 * of index.html at build time. In development, local API ports are allowed too.
 */
function cspApiOriginPlugin(mode) {
  const env = loadEnv(mode, process.cwd(), 'VITE_');
  const origins = [];

  if (env.VITE_API_BASE_URL) {
    try {
      origins.push(new URL(env.VITE_API_BASE_URL).origin);
    } catch {
      throw new Error(`VITE_API_BASE_URL inválida: ${env.VITE_API_BASE_URL}`);
    }
  }
  if (mode === 'development') {
    origins.push('http://127.0.0.1:*', 'http://localhost:*');
  }

  return {
    name: 'olho-na-cheia-csp-api-origin',
    transformIndexHtml(html) {
      return html.replace('__CSP_API_ORIGINS__', origins.join(' '));
    }
  };
}

export default defineConfig(({ mode }) => ({
  base: './',
  plugins: [cspApiOriginPlugin(mode)],
  build: {
    outDir: 'dist',
    emptyOutDir: true,
    sourcemap: false
  }
}));
