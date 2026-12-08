import type { ComponentProps, ReactNode } from "react";
import { BrowserRouter } from "react-router-dom";
import { HelmetProvider } from "react-helmet-async";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";

import { Toaster } from "@/components/ui/toaster";
import { Toaster as Sonner } from "@/components/ui/sonner";
import { TooltipProvider } from "@/components/ui/tooltip";
import { ErrorBoundary } from "@/components/ErrorBoundary";
import SiteRoutes, { type LoadedPage } from "./SiteRoutes";

export function createSiteQueryClient() {
  return new QueryClient({
    defaultOptions: {
      queries: {
        staleTime: 5 * 60 * 1000,
        gcTime: import.meta.env.SSR ? Infinity : 30 * 60 * 1000,
        retry: 2,
        refetchOnWindowFocus: false,
        refetchOnReconnect: true,
      },
      mutations: { retry: 0 },
    },
  });
}

interface SiteProvidersProps {
  queryClient: QueryClient;
  helmetContext?: ComponentProps<typeof HelmetProvider>["context"];
  children: ReactNode;
}

export function SiteProviders({ queryClient, helmetContext, children }: SiteProvidersProps) {
  return (
    <QueryClientProvider client={queryClient}>
      <HelmetProvider context={helmetContext}>
        <TooltipProvider>
          <Toaster />
          <Sonner />
          <ErrorBoundary>{children}</ErrorBoundary>
        </TooltipProvider>
      </HelmetProvider>
    </QueryClientProvider>
  );
}

interface AppProps {
  queryClient: QueryClient;
  initialPage?: LoadedPage;
}

export default function App({ queryClient, initialPage }: AppProps) {
  return (
    <SiteProviders queryClient={queryClient}>
      <BrowserRouter future={{ v7_startTransition: true, v7_relativeSplatPath: true }}>
        <SiteRoutes initialPage={initialPage} />
      </BrowserRouter>
    </SiteProviders>
  );
}
