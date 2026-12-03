import React, { createContext, useContext, useEffect, useState } from "react";
import { apiRequest, Category, Product } from "@/lib/lamlable-api";

export interface Banner {
  id: string;
  title: string;
  subtitle?: string;
  image_url: string;
  video_url?: string | null;
  cta_label?: string;
  cta_link?: string;
}

export interface SupportContact {
  id: string;
  name: string;
  role_title?: string;
  phone?: string;
  zalo_url?: string;
  messenger_url?: string;
  avatar_url?: string;
  sort_order: number;
  is_active: number;
}

export interface SiteData {
  settings: Record<string, string>;
  banners: Banner[];
  categories: Category[];
  featured_products: Product[];
  new_products: Product[];
  gallery_products: Product[];
  consultants: SupportContact[];
  loading: boolean;
  refresh: () => Promise<void>;
}

const SiteContext = createContext<SiteData>({
  settings: {},
  banners: [],
  categories: [],
  featured_products: [],
  new_products: [],
  gallery_products: [],
  consultants: [],
  loading: true,
  refresh: async () => {},
});

export function SiteProvider({ children }: { children: React.ReactNode }) {
  const [data, setData] = useState<Omit<SiteData, "loading" | "refresh">>({
    settings: {},
    banners: [],
    categories: [],
    featured_products: [],
    new_products: [],
    gallery_products: [],
    consultants: [],
  });
  const [loading, setLoading] = useState(true);

  const load = async () => {
    try {
      const res = await apiRequest<Omit<SiteData, "loading" | "refresh">>("/api/v1/public/site");
      setData({
        ...res,
        consultants: res.consultants || [],
      });
    } catch {
      // Keep fallback empty state on error
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load();
  }, []);

  return (
    <SiteContext.Provider value={{ ...data, loading, refresh: load }}>
      {children}
    </SiteContext.Provider>
  );
}

export function useSiteData() {
  return useContext(SiteContext);
}
