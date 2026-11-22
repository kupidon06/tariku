import http from "node:http";
import path from "path";
import { defineConfig, type Plugin } from "vite";
import react from "@vitejs/plugin-react";

/**
 * En développement, Vite sert le backoffice sur 127.0.0.1:5173. Les visiteurs
 * publics arrivent sur <slug>.localhost:5173 : on les relaie vers Django pour
 * obtenir le rendu CMS côté serveur, tout en gardant le même port.
 */
function museumSubdomainProxy(): Plugin {
  const baseDomain = (
    process.env.TARIKU_PUBLIC_BASE_DOMAIN || "localhost"
  ).toLowerCase();

  return {
    name: "tariku-subdomain-proxy",
    configureServer(server) {
      server.middlewares.use((req, res, next) => {
        const hostHeader = req.headers.host || "";
        const host = hostHeader.split(":")[0].toLowerCase();
        if (host === baseDomain || !host.endsWith(`.${baseDomain}`)) {
          next();
          return;
        }

        // Toutes les routes de l'application React restent sur le sous-domaine :
        // backoffice, authentification, musée public, AR, billetterie. Seul le
        // CMS (racine, pages, sitemap, preview) est rendu par Django.
        const requestPath = (req.url || "/").split("?")[0];
        const appRoutes = [
          "/m",
          "/backoffice",
          "/login",
          "/register",
          "/onboarding",
          "/invite",
          "/museum",
          "/ar",
          "/scan",
          "/visit",
          "/tickets",
          "/activities",
          "/bookings",
        ];
        const isAppRoute = appRoutes.some(
          (route) => requestPath === route || requestPath.startsWith(`${route}/`),
        );
        const isViteAsset =
          requestPath.startsWith("/@vite/") ||
          requestPath.startsWith("/@react-refresh") ||
          requestPath.startsWith("/@fs/") ||
          requestPath.startsWith("/src/") ||
          requestPath.startsWith("/node_modules/") ||
          requestPath.startsWith("/assets/");
        if (isAppRoute || isViteAsset) {
          next();
          return;
        }

        const upstream = http.request(
          {
            hostname: "127.0.0.1",
            port: 8000,
            path: req.url || "/",
            method: req.method,
            headers: { ...req.headers, host: hostHeader },
          },
          (proxyResponse) => {
            res.writeHead(
              proxyResponse.statusCode ?? 502,
              proxyResponse.headers,
            );
            proxyResponse.pipe(res);
          },
        );
        upstream.on("error", (error) => {
          if (!res.headersSent) {
            res.writeHead(502, {
              "Content-Type": "text/plain; charset=utf-8",
            });
          }
          res.end(`CMS public indisponible : ${error.message}`);
        });
        req.pipe(upstream);
      });
    },
  };
}

export default defineConfig({
  plugins: [react(), museumSubdomainProxy()],
  resolve: {
    alias: {
      "@": path.resolve(__dirname, "./src"),
    },
  },
  server: {
    port: 5173,
    host: "127.0.0.1",
    allowedHosts: ["localhost", ".localhost", "127.0.0.1"],
    proxy: {
      // On conserve le Host d'origine : Django génère ainsi les URL publiques
      // et les prévisualisations sur miit.localhost:5173, pas sur le port 8000.
      "/api": { target: "http://127.0.0.1:8000", changeOrigin: false },
      "/media": { target: "http://127.0.0.1:8000", changeOrigin: false },
      "/site": { target: "http://127.0.0.1:8000", changeOrigin: false },
    },
  },
  build: {
    outDir: "dist",
    sourcemap: false,
  },
});
