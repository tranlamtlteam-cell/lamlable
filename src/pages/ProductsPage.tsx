import { useEffect, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { Search, SlidersHorizontal } from "lucide-react";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { PublicLayout } from "@/components/public/PublicLayout";
import { ProductCard } from "@/components/public/ProductCard";
import { useSiteData } from "@/components/public/SiteContext";
import { apiRequest, Product, trackEvent } from "@/lib/lamlable-api";
import { useSeo } from "@/hooks/use-seo";

export default function ProductsPage() {
  const { categories } = useSiteData();
  const [searchParams, setSearchParams] = useSearchParams();

  const [q, setQ] = useState(searchParams.get("q") || "");
  const [category, setCategory] = useState(searchParams.get("category") || "");
  const [sort, setSort] = useState(searchParams.get("sort") || "featured");
  const [featuredOnly, setFeaturedOnly] = useState(searchParams.get("featured") === "1");
  const [products, setProducts] = useState<Product[]>([]);
  const [loading, setLoading] = useState(true);

  const activeCategoryName = categories.find((c) => c.slug === category)?.name;
  useSeo({
    title: activeCategoryName
      ? `${activeCategoryName} — In Tem Mác Lamlable`
      : "Sản phẩm & Dịch vụ In Tem Mác — Lamlable",
    description:
      "Danh mục tem nhãn sản phẩm, tem decal, tem bảo hành, tem chống giả, tem QR Code, tem mã vạch, nhãn mác quần áo, thẻ treo sản phẩm chất lượng cao tại Lamlable.",
    canonicalPath: category ? `/san-pham?category=${encodeURIComponent(category)}` : "/san-pham",
  });

  useEffect(() => {
    setCategory(searchParams.get("category") || "");
    setFeaturedOnly(searchParams.get("featured") === "1");
    setSort(searchParams.get("sort") || "featured");
  }, [searchParams]);

  useEffect(() => {
    let active = true;
    const load = async () => {
      setLoading(true);
      try {
        const params = new URLSearchParams();
        if (q.trim()) params.set("q", q.trim());
        if (category) params.set("category", category);
        if (featuredOnly) params.set("featured", "1");
        if (sort) params.set("sort", sort);
        const res = await apiRequest<{ products: Product[] }>(`/api/v1/public/products?${params.toString()}`);
        if (active) setProducts(res.products || []);
        if (q.trim().length >= 2) {
          trackEvent({ event_type: "search", search_query: q.trim(), path: "/san-pham" });
        }
      } catch {
        if (active) setProducts([]);
      } finally {
        if (active) setLoading(false);
      }
    };
    const t = setTimeout(load, 150);
    return () => {
      active = false;
      clearTimeout(t);
    };
  }, [q, category, featuredOnly, sort]);

  const selectCategory = (slug: string) => {
    const next = new URLSearchParams(searchParams);
    if (slug) next.set("category", slug);
    else next.delete("category");
    setSearchParams(next);
  };

  return (
    <PublicLayout>
      <div className="mx-auto max-w-[1440px] px-4 py-6 sm:px-6 sm:py-10">
        <div className="mb-6">
          <h1 className="text-2xl sm:text-3xl font-extrabold text-primary">Sản phẩm &amp; Dịch vụ in tem mác</h1>
          <p className="mt-1 text-sm text-slate-600">
            Tìm kiếm theo tên sản phẩm, chất liệu hoặc lọc theo danh mục
          </p>
        </div>

        {/* Professional Compact Filter Bar */}
        <div className="mb-6 rounded-2xl border border-slate-200 bg-white p-3.5 shadow-sm space-y-3">
          <div className="grid grid-cols-1 sm:grid-cols-12 gap-2.5">
            <div className="relative sm:col-span-5">
              <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-slate-400" />
              <Input
                value={q}
                onChange={(e) => setQ(e.target.value)}
                placeholder="Tìm tem decal, PVC, tem vỡ, QR code..."
                className="pl-9 h-10 bg-slate-50 border-slate-200 text-sm"
              />
            </div>

            <div className="sm:col-span-3">
              <select
                value={category}
                onChange={(e) => selectCategory(e.target.value)}
                aria-label="Lọc theo danh mục"
                className="h-10 w-full rounded-lg border border-slate-200 bg-slate-50 px-3 text-sm text-slate-700"
              >
                <option value="">Tất cả danh mục</option>
                {categories.map((c) => (
                  <option key={c.id} value={c.slug}>
                    {c.name} {c.product_count !== undefined ? `(${c.product_count})` : ""}
                  </option>
                ))}
              </select>
            </div>

            <div className="sm:col-span-2">
              <select
                value={sort}
                onChange={(e) => setSort(e.target.value)}
                aria-label="Sắp xếp sản phẩm"
                className="h-10 w-full rounded-lg border border-slate-200 bg-slate-50 px-3 text-sm text-slate-700"
              >
                <option value="featured">Nổi bật nhất</option>
                <option value="newest">Mới nhất</option>
                <option value="name_asc">Tên A → Z</option>
              </select>
            </div>

            <div className="sm:col-span-2">
              <Button
                type="button"
                variant={featuredOnly ? "default" : "outline"}
                className="h-10 w-full gap-1.5 text-sm"
                onClick={() => setFeaturedOnly((v) => !v)}
              >
                <SlidersHorizontal className="h-4 w-4" /> Nổi bật
              </Button>
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-500 pt-1 border-t border-slate-100">
            <span>
              Hiển thị <strong className="text-slate-800">{products.length}</strong> sản phẩm
              {activeCategoryName ? ` trong danh mục "${activeCategoryName}"` : ""}
            </span>
            {(q.trim() || category || featuredOnly || sort !== "featured") && (
              <button
                type="button"
                onClick={() => {
                  setQ("");
                  setFeaturedOnly(false);
                  setSort("featured");
                  selectCategory("");
                }}
                className="font-semibold text-primary hover:underline"
              >
                Xóa bộ lọc
              </button>
            )}
          </div>
        </div>

        {/* Product Grid */}
        {loading ? (
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4">
            {[1, 2, 3, 4, 5, 6].map((i) => (
              <div key={i} className="h-64 animate-pulse rounded-xl bg-slate-200" />
            ))}
          </div>
        ) : products.length === 0 ? (
          <div className="rounded-2xl border border-dashed border-slate-300 bg-white p-10 text-center">
            <p className="text-base font-semibold text-slate-700">Không tìm thấy sản phẩm phù hợp</p>
            <p className="mt-1 text-sm text-slate-500">
              Bạn có thể gửi yêu cầu thiết kế &amp; in ấn riêng cho Lamlable.
            </p>
          </div>
        ) : (
          <div className="grid grid-cols-2 gap-3 sm:gap-4 sm:grid-cols-3 lg:grid-cols-4">
            {products.map((p) => (
              <ProductCard key={p.id} product={p} />
            ))}
          </div>
        )}
      </div>
    </PublicLayout>
  );
}
