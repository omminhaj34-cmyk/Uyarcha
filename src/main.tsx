import { createRoot, hydrateRoot } from "react-dom/client";
import { hydrate } from "@tanstack/react-query";
import App, { createSiteQueryClient } from "./App.tsx";
import { ErrorBoundary } from "./components/ErrorBoundary";
import { directoryPath } from "./lib/seo";
import { loadPage } from "./SiteRoutes";
import "./index.css";
import { validateEnv } from "./lib/config";

// Step 8: Validate ENV on start
try {
    validateEnv();
} catch (e) {
    console.error("BOOTSTRAP FAILED:", e);
}

// Step 5 & 6: Global & Promise Error Logic
window.onerror = function(msg, url, lineNo, columnNo, error) {
  console.error("GLOBAL APP ERROR:", { msg, url, lineNo, columnNo, error });
  return false;
};

window.onunhandledrejection = function(event) {
  console.error("UNHANDLED PROMISE REJECTION:", event.reason);
};

async function bootstrap() {
  const rootElement = document.getElementById("root");
  if (!rootElement) throw new Error("Root element not found");

  const queryClient = createSiteQueryClient();
  const { pathname, search } = window.location;
  const canHydrate = rootElement.dataset.prerenderPath === directoryPath(pathname) && !search;
  const page = canHydrate ? await loadPage(pathname) : undefined;
  const state = document.getElementById("prerender-state")?.textContent;
  if (canHydrate && state) hydrate(queryClient, JSON.parse(state));

  const app = (
    <ErrorBoundary fallback={<div className="p-8 text-center font-bold">Something went wrong (Global)</div>}>
      <App queryClient={queryClient} initialPage={page} />
    </ErrorBoundary>
  );
  if (canHydrate) {
    hydrateRoot(rootElement, app);
  } else {
    createRoot(rootElement).render(app);
  }
}

bootstrap().catch((err) => {
  console.error("CRITICAL BOOTSTRAP ERROR:", err);
});
