// @lovable.dev/vite-tanstack-config already includes the following — do NOT add them manually
// or the app will break with duplicate plugins:
//   - TanStack devtools (dev-only, first), tanstackStart, viteReact, tailwindcss, tsConfigPaths,
//     nitro (build-only using cloudflare as a default target), VITE_* env injection, @ path alias,
//     React/TanStack dedupe, error logger plugins, and sandbox detection (port/host/strictPort).
// You can pass additional config via defineConfig({ vite: { ... }, etc... }) if needed.
import { defineConfig } from "@lovable.dev/vite-tanstack-config";
import { SUPPORT_CORS } from './src/lib/support-send';

export default defineConfig({
  vite: {
    // Vite handles OPTIONS before server routes. Scope this to the external
    // support API so development has the same preflight contract as production.
    plugins: [{
      name: 'support-api-preflight',
      configureServer(server) {
        server.middlewares.use((request, response, next) => {
          if (request.method !== 'OPTIONS' || request.url?.split('?')[0] !== '/api/public/support-send') return next();
          for (const [key, value] of Object.entries(SUPPORT_CORS)) response.setHeader(key, value);
          response.statusCode = 204; response.end();
        });
        // Vite's built-in CORS middleware is already registered at this point.
        // Move only this scoped handler before it, not the rest of the routes.
        const supportPreflight = server.middlewares.stack.pop();
        if (supportPreflight) server.middlewares.stack.unshift(supportPreflight);
      },
    }],
  },
  tanstackStart: {
    // Redirect TanStack Start's bundled server entry to src/server.ts (our SSR error wrapper).
    // nitro/vite builds from this
    server: { entry: "server" },
  },
});
