import { lazy, Suspense } from "react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { BrowserRouter, Route, Routes } from "react-router-dom";
import { Toaster as Sonner } from "@/components/ui/sonner";
import { Toaster } from "@/components/ui/toaster";
import { TooltipProvider } from "@/components/ui/tooltip";
import { SiteProvider } from "@/components/public/SiteContext";
import { CartProvider } from "@/components/public/CartContext";
import HomePage from "./pages/HomePage";

const ProductsPage = lazy(() => import("./pages/ProductsPage"));
const ProductDetailPage = lazy(() => import("./pages/ProductDetailPage"));
const OrderFormPage = lazy(() => import("./pages/OrderFormPage"));
const OrderLookupPage = lazy(() => import("./pages/OrderLookupPage"));
const AdminDashboardPage = lazy(() => import("./pages/AdminDashboardPage"));
const NotFound = lazy(() => import("./pages/NotFound"));

const queryClient = new QueryClient();

const App = () => (
  <QueryClientProvider client={queryClient}>
    <TooltipProvider>
      <Toaster />
      <Sonner />
      <SiteProvider>
        <CartProvider>
          <BrowserRouter>
          <Suspense
            fallback={
              <div className="flex min-h-screen items-center justify-center bg-slate-50 text-sm text-slate-500">
                Đang tải...
              </div>
            }
          >
            <Routes>
              <Route path="/" element={<HomePage />} />
              <Route path="/san-pham" element={<ProductsPage />} />
              <Route path="/san-pham/:slug" element={<ProductDetailPage />} />
              <Route path="/tu-van" element={<OrderFormPage mode="consultation" />} />
              <Route path="/dat-hang" element={<OrderFormPage mode="order" />} />
              <Route path="/gio-hang" element={<OrderFormPage mode="order" />} />
              <Route path="/tra-cuu" element={<OrderLookupPage />} />
              <Route path="/admin" element={<AdminDashboardPage />} />
              <Route path="*" element={<NotFound />} />
            </Routes>
          </Suspense>
          </BrowserRouter>
        </CartProvider>
      </SiteProvider>
    </TooltipProvider>
  </QueryClientProvider>
);

export default App;
