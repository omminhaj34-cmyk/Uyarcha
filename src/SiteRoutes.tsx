import { lazy, Suspense, type ComponentType } from "react";
import { matchRoutes, Route, Routes, useLocation } from "react-router-dom";
import CookieConsent from "@/components/CookieConsent";
import PageLoader from "@/components/PageLoader";
import ProtectedRoute from "@/components/ProtectedRoute";
import Seo from "@/components/Seo";
import { directoryPath, publicPages } from "@/lib/seo";
import Index from "@/pages/Index";

const loadInternship = () => import("@/pages/Internship");
const routeDefinitions = [
  { path: "/", load: async () => ({ default: Index }), Page: Index },
  { path: "/blog", load: () => import("@/pages/Blog") },
  { path: "/article/:slug", load: () => import("@/pages/ArticlePage") },
  { path: "/about", load: () => import("@/pages/About") },
  { path: "/contact", load: () => import("@/pages/Contact") },
  { path: "/privacy-policy", load: () => import("@/pages/PrivacyPolicy") },
  { path: "/certificates", load: () => import("@/pages/Certificates") },
  { path: "/jobs", load: () => import("@/pages/Jobs") },
  { path: "/internship", load: loadInternship },
  { path: "/internships", load: loadInternship },
  { path: "/admin", load: () => import("@/pages/Admin") },
  { path: "*", load: () => import("@/pages/NotFound") },
];
const routes = routeDefinitions.map(({ path, load, Page }) => ({
  path,
  load,
  Page: Page || lazy(load),
}));

export interface LoadedPage {
  path: string;
  Page: ComponentType;
}

export async function loadPage(pathname: string): Promise<LoadedPage> {
  const [{ route }] = matchRoutes(routes, pathname);
  const { default: Page } = await route.load();
  return { path: route.path, Page };
}

function PublicPageSeo() {
  const { pathname } = useLocation();
  const path = directoryPath(pathname.toLowerCase());
  const canonicalPath = path === "/internships/" ? "/internship/" : path;
  const metadata = publicPages[canonicalPath];
  return metadata ? <Seo path={canonicalPath} {...metadata} /> : null;
}

export default function SiteRoutes({ initialPage }: { initialPage?: LoadedPage }) {
  return (
    <Suspense fallback={<PageLoader />}>
      <PublicPageSeo />
      <Routes>
        {routes.map(({ path, Page: LazyPage }) => {
          const Page = initialPage?.path === path ? initialPage.Page : LazyPage;
          const element = path === "/admin" ? <ProtectedRoute><Page /></ProtectedRoute> : <Page />;
          return <Route key={path} path={path} element={element} />;
        })}
      </Routes>
      <CookieConsent />
    </Suspense>
  );
}
