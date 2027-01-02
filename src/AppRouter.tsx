import { lazy, Suspense } from "react";
import { BrowserRouter, Route, Routes } from "react-router-dom";
import { DeepLinkHandler } from "./components/DeepLinkHandler";
import { ScrollToTop } from "./components/ScrollToTop";
import { Skeleton } from "@/components/ui/skeleton";

import Index from "./pages/Index";
import Setup from "./pages/Setup";
import { NIP19Page } from "./pages/NIP19Page";
import NotFound from "./pages/NotFound";

// The heavy tabs are split into their own chunks; only the landing view and the
// routing shell stay in the initial bundle.
const Project = lazy(() => import("./pages/Project"));
const Settings = lazy(() => import("./pages/Settings"));
const Parity = lazy(() => import("./pages/Parity"));

function RouteFallback() {
  return (
    <div className="space-y-3 p-6" role="status" aria-live="polite">
      <Skeleton className="h-6 w-48" />
      <Skeleton className="h-24 w-full" />
      <Skeleton className="h-24 w-full" />
    </div>
  );
}

export function AppRouter() {
  return (
    <BrowserRouter>
      <DeepLinkHandler />
      <ScrollToTop />
      <Routes>
        <Route path="/" element={<Index />} />
        <Route
          path="/projects"
          element={
            <Suspense fallback={<RouteFallback />}>
              <Project />
            </Suspense>
          }
        />
        <Route
          path="/settings"
          element={
            <Suspense fallback={<RouteFallback />}>
              <Settings />
            </Suspense>
          }
        />
        <Route path="/setup" element={<Setup />} />
        <Route
          path="/parity"
          element={
            <Suspense fallback={<RouteFallback />}>
              <Parity />
            </Suspense>
          }
        />
        {/* NIP-19 route for npub1, note1, naddr1, nevent1, nprofile1 */}
        <Route path="/:nip19" element={<NIP19Page />} />
        {/* ADD ALL CUSTOM ROUTES ABOVE THE CATCH-ALL "*" ROUTE */}
        <Route path="*" element={<NotFound />} />
      </Routes>
    </BrowserRouter>
  );
}
export default AppRouter;
