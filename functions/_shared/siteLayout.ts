import {
  DEFAULT_SITE_TAGLINE,
  FOOTER_QUICK_LINKS,
  MAIN_NAV_ITEMS,
  SOCIAL_LINKS,
} from "../../src/lib/siteConfig";
import { escapeMarkup as esc } from "./pages";

function normalizeActiveNavPath(path: string): string {
  if (path.startsWith("/notes/")) return "/notes/";
  if (path.startsWith("/jobs/")) return "/jobs/";
  if (path.startsWith("/article/") || path.startsWith("/author/")) return "/blog/";
  return path;
}

export function renderSsrSkipLink(): string {
  return '<a href="#main-content" class="sr-only focus:not-sr-only focus:fixed focus:top-3 focus:left-3 focus:z-[100] focus:rounded-md focus:bg-primary focus:px-4 focus:py-2 focus:text-sm focus:font-semibold focus:text-primary-foreground">Skip to content</a>';
}

export function renderSsrHeader(activePath = ""): string {
  const active = normalizeActiveNavPath(activePath);
  const links = MAIN_NAV_ITEMS.map((item) => {
    const isActive = active === item.to;
    const cls = isActive
      ? "rounded-sm py-1 text-sm font-semibold text-accent whitespace-nowrap"
      : "rounded-sm py-1 text-sm font-medium text-foreground hover:text-accent whitespace-nowrap";
    const currentAttr = isActive ? ' aria-current="page"' : "";
    return `<a class="${cls}" href="${esc(item.to)}"${currentAttr}>${esc(item.label)}</a>`;
  }).join("");

  return `<header class="border-b border-border bg-card sticky top-0 z-50">
  <nav aria-label="Main Navigation" class="container flex min-h-16 flex-wrap items-center gap-4 lg:gap-6 py-3">
    <a class="mr-3 font-display text-2xl font-bold tracking-tight text-foreground" href="/" aria-label="Uyarcha Home">Uyarcha</a>
    ${links}
  </nav>
</header>`;
}

export function renderSsrFooter(tagline: string = DEFAULT_SITE_TAGLINE): string {
  const quickLinks = FOOTER_QUICK_LINKS.map(
    (item) => `<a class="hover:text-accent transition-colors text-left w-fit" href="${esc(item.to)}">${esc(item.label)}</a>`,
  ).join("");
  const socialLinks = SOCIAL_LINKS.map(
    (item) =>
      `<a class="px-3 py-1.5 rounded-full bg-primary-foreground/10 hover:bg-accent hover:text-accent-foreground text-xs font-medium transition-colors" href="${esc(item.href)}" target="_blank" rel="noopener noreferrer">${esc(item.label)}</a>`,
  ).join("");
  const year = new Date().getUTCFullYear();

  return `<footer class="bg-primary text-primary-foreground mt-16">
  <div class="container py-12">
    <div class="grid grid-cols-1 md:grid-cols-3 gap-8">
      <div class="md:col-span-1">
        <h3 class="font-display text-2xl font-bold mb-3">Uyarcha</h3>
        <p class="text-primary-foreground/70 max-w-sm text-sm leading-relaxed">${esc(tagline)}</p>
        <div class="flex flex-wrap gap-2 mt-5">${socialLinks}</div>
      </div>
      <div class="md:col-span-1">
        <h4 class="font-display font-semibold mb-4 text-left">Quick Links</h4>
        <div class="flex flex-col gap-2 text-sm text-primary-foreground/70">${quickLinks}</div>
      </div>
      <div class="md:col-span-1">
        <h4 class="font-display font-semibold mb-4 text-left">Connect</h4>
        <p class="text-sm text-primary-foreground/70 leading-relaxed">Feel free to reach out to us for any inquiries or collaborations. We&#39;re always open to new ideas and connections.</p>
      </div>
    </div>
    <div class="border-t border-primary-foreground/10 mt-10 pt-6 text-center text-xs text-primary-foreground/50">
      © ${year} Uyarcha. All rights reserved.
    </div>
  </div>
</footer>`;
}

export function wrapSsrPage(
  activePath: string,
  mainContent: string,
  mainClass = "container space-y-10 py-10",
  tagline: string = DEFAULT_SITE_TAGLINE,
): string {
  return `${renderSsrSkipLink()}
${renderSsrHeader(activePath)}
<main id="main-content" tabindex="-1" class="${esc(mainClass)} focus:outline-none">
${mainContent}
</main>
${renderSsrFooter(tagline)}`;
}
