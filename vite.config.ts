import { defineConfig, type Plugin } from "vite";
import react from "@vitejs/plugin-react-swc";
import path from "path";
import fs from "fs";
import { componentTagger } from "lovable-tagger";

export default defineConfig(({ mode }) => {
  const certPath = path.resolve(process.cwd(), ".certs/cert.pem");
  const keyPath = path.resolve(process.cwd(), ".certs/key.pem");
  const isDev = mode === "development";
  const hasLocalCerts = isDev && fs.existsSync(certPath) && fs.existsSync(keyPath);

  return {
    server: {
      https: hasLocalCerts
        ? {
            key: fs.readFileSync(keyPath),
            cert: fs.readFileSync(certPath),
          }
        : undefined,
      host: "0.0.0.0",
      port: 8080,
      strictPort: true,
      hmr: {
        overlay: false,
      },
      proxy: {
        "/api/job-automation": {
          target: "http://127.0.0.1:8000",
          rewrite: (url) => url.replace(/^\/api\/job-automation/, ""),
        },
        '/api': {
          target: 'http://localhost:3000',
          changeOrigin: true,
        },
        '/uploads': {
          target: 'http://localhost:3000',
          changeOrigin: true,
        }
      }
    },
    plugins: [
      react(),
      {
        name: "uyarcha-local-html",
        apply: "serve",
        transformIndexHtml(html) {
          return html
            .replace(/<script\b[^>]*src="https:\/\/(?:pagead2\.googlesyndication\.com|www\.googletagmanager\.com)\/[^"]*"[^>]*>\s*<\/script>/g, "")
            .replace(/<script data-uyarcha-analytics>[\s\S]*?<\/script>/, "");
        },
        configurePreviewServer(server) {
          server.middlewares.use((request, _, next) => {
            if (/^\/admin(?:\/|\?|$)/i.test(request.url ?? "") && request.headers.accept?.includes("text/html")) {
              request.url = "/admin/index.html";
            }
            next();
          });
        },
      } satisfies Plugin,
      mode === "development" && componentTagger()
    ].filter(Boolean),
    resolve: {
      alias: {
        "@": path.resolve(process.cwd(), "./src"),
      },
    },
  };
});
