import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { BrowserRouter, Route, Routes } from "react-router-dom";
import { Toaster as Sonner } from "@/components/ui/sonner";
import { Toaster } from "@/components/ui/toaster";
import { TooltipProvider } from "@/components/ui/tooltip";
import { AuthProvider } from "@/lib/auth";
import Index from "./pages/Index.tsx";
import Legal from "./pages/Legal.tsx";
import { Landing, Pricing } from "./pages/Marketing.tsx";
import NotFound from "./pages/NotFound.tsx";
import { lazy, Suspense } from "react";

// only the provider ever opens this page, so it is loaded on demand
const ProviderPanel = lazy(() => import("./pages/ProviderPanel.tsx"));

const queryClient = new QueryClient();

const App = () => (
  <QueryClientProvider client={queryClient}>
    <TooltipProvider>
      <Toaster />
      <Sonner />
      <AuthProvider>
      <BrowserRouter>
        <Routes>
          <Route path="/" element={<Index />} />
          <Route path="/login" element={<Index />} />
          <Route path="/pricing" element={<Pricing />} />
          {/* one address per language for search engines; / and /pricing keep following the browser */}
          <Route path="/es" element={<Landing lang="es" />} />
          <Route path="/en" element={<Landing lang="en" />} />
          <Route path="/es/precios" element={<Pricing lang="es" />} />
          <Route path="/en/pricing" element={<Pricing lang="en" />} />
          <Route path="/terms" element={<Legal kind="terms" />} />
          <Route path="/privacy" element={<Legal kind="privacy" />} />
          <Route path="/refunds" element={<Legal kind="refunds" />} />
          <Route path="/provider" element={<Suspense fallback={null}><ProviderPanel /></Suspense>} />
          {/* ADD ALL CUSTOM ROUTES ABOVE THE CATCH-ALL "*" ROUTE */}
          <Route path="*" element={<NotFound />} />
        </Routes>
      </BrowserRouter>
      </AuthProvider>
    </TooltipProvider>
  </QueryClientProvider>
);

export default App;
