import { useEffect, useState } from "react";
import { ArrowDown, ArrowUp, ExternalLink, Eye, EyeOff, Film, GripVertical, Image as ImageIcon, Plus, Trash2, Edit, UploadCloud, Star } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { apiRequest, Category, formatPriceDisplay, LamlableUser, Product, ProductMediaItem, uploadAdminFile } from "@/lib/lamlable-api";
import type { GalleryMediaItem } from "@/components/public/ProductGalleryStrip";
import { toast } from "sonner";

export function ProductsManager({ currentUser }: { currentUser: LamlableUser }) {
  const [products, setProducts] = useState<Product[]>([]);
  const [categories, setCategories] = useState<Category[]>([]);
  const [reviews, setReviews] = useState<any[]>([]);
  const [galleryItems, setGalleryItems] = useState<GalleryMediaItem[]>([]);
  const [newGalleryItem, setNewGalleryItem] = useState<{
    title: string;
    caption: string;
    media_type: "image" | "video";
    media_url: string;
    poster_url: string;
    link_url: string;
  }>({ title: "", caption: "", media_type: "image", media_url: "", poster_url: "", link_url: "" });
  const [uploadingGalleryTab, setUploadingGalleryTab] = useState(false);
  const [subTab, setSubTab] = useState<"catalog" | "gallery" | "reviews">("catalog");
  const [newCatName, setNewCatName] = useState("");
  const [editing, setEditing] = useState<(Partial<Product> & { images?: string[]; media?: ProductMediaItem[] }) | null>(null);
  const [dragIdx, setDragIdx] = useState<number | null>(null);
  const [featDragIdx, setFeatDragIdx] = useState<number | null>(null);
  const [externalMediaUrl, setExternalMediaUrl] = useState("");
  const [uploading, setUploading] = useState(false);
  const [uploadingGallery, setUploadingGallery] = useState(false);
  const [uploadingVideo, setUploadingVideo] = useState(false);

  const openEditProduct = async (p: Product) => {
    setEditing({ ...p, images: [], media: [] });
    try {
      const res = await apiRequest<{ images?: any[] }>(`/api/v1/admin/products/${p.id}`, {
        auth: true,
      });
      const loadedMedia: ProductMediaItem[] = (res.images || []).map((i) => ({
        id: i.id,
        image_url: i.image_url,
        media_type: i.media_type === "video" ? "video" : "image",
        media_role: i.media_role || "gallery",
        poster_url: i.poster_url || null,
        alt_text: i.alt_text || null,
        sort_order: i.sort_order ?? 0,
        is_visible: i.is_visible ?? 1,
        is_primary: i.is_primary ?? 0,
      }));
      if (p.video_url && !loadedMedia.some((m) => m.image_url === p.video_url)) {
        loadedMedia.push({
          image_url: p.video_url,
          media_type: "video",
          media_role: "intro_video",
          poster_url: p.thumbnail_url || null,
          is_visible: 1,
          sort_order: loadedMedia.length,
        });
      }
      setEditing((prev) =>
        prev && prev.id === p.id
          ? { ...prev, images: loadedMedia.filter((m) => m.media_type === "image").map((m) => m.image_url), media: loadedMedia }
          : prev,
      );
    } catch {
      // Ignore if gallery fetch fails
    }
  };

  const can = (perm: string) => currentUser.is_super_admin || currentUser.permissions.includes(perm);

  const loadAll = async () => {
    try {
      const [pRes, cRes, rRes, sRes] = await Promise.all([
        apiRequest<{ products: Product[] }>("/api/v1/admin/products", { auth: true }),
        apiRequest<{ categories: Category[] }>("/api/v1/admin/categories", { auth: true }),
        apiRequest<{ reviews: any[] }>("/api/v1/admin/reviews", { auth: true }),
        apiRequest<{ settings?: Record<string, string> }>("/api/v1/public/site"),
      ]);
      setProducts(pRes.products || []);
      setCategories(cRes.categories || []);
      setReviews(rRes.reviews || []);
      try {
        const parsed = sRes.settings?.gallery_items_json ? JSON.parse(sRes.settings.gallery_items_json) : [];
        setGalleryItems(Array.isArray(parsed) ? parsed : []);
      } catch {
        setGalleryItems([]);
      }
    } catch (err: any) {
      toast.error(err.message);
    }
  };

  useEffect(() => {
    loadAll();
  }, []);

  const createCategory = async () => {
    if (!newCatName.trim()) return;
    try {
      await apiRequest("/api/v1/admin/categories", {
        method: "POST",
        auth: true,
        body: JSON.stringify({ name: newCatName.trim() }),
      });
      setNewCatName("");
      toast.success("Đã thêm danh mục");
      loadAll();
    } catch (err: any) {
      toast.error(err.message);
    }
  };

  const deleteCategory = async (id: string) => {
    if (!confirm("Ẩn/xóa danh mục này?")) return;
    try {
      await apiRequest(`/api/v1/admin/categories/${id}`, { method: "DELETE", auth: true });
      toast.success("Đã xóa danh mục");
      loadAll();
    } catch (err: any) {
      toast.error(err.message);
    }
  };

  const handleThumbUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file || !editing) return;
    setUploading(true);
    try {
      const res = await uploadAdminFile(file, "product");
      setEditing({ ...editing, thumbnail_url: res.url });
      toast.success("Đã tải ảnh sản phẩm");
    } catch (err: any) {
      toast.error(err.message);
    } finally {
      setUploading(false);
    }
  };

  const saveProduct = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editing?.name?.trim()) return;
    try {
      if (editing.id) {
        await apiRequest(`/api/v1/admin/products/${editing.id}`, {
          method: "PUT",
          auth: true,
          body: JSON.stringify(editing),
        });
        toast.success("Đã cập nhật sản phẩm");
      } else {
        await apiRequest("/api/v1/admin/products", {
          method: "POST",
          auth: true,
          body: JSON.stringify(editing),
        });
        toast.success("Đã thêm sản phẩm mới");
      }
      setEditing(null);
      loadAll();
    } catch (err: any) {
      toast.error(err.message);
    }
  };

  const toggleVisibility = async (p: Product) => {
    try {
      await apiRequest(`/api/v1/admin/products/${p.id}/visibility`, {
        method: "PATCH",
        auth: true,
        body: JSON.stringify({ is_visible: !p.is_visible }),
      });
      loadAll();
    } catch (err: any) {
      toast.error(err.message);
    }
  };

  const deleteProduct = async (id: string) => {
    if (!confirm("Xóa sản phẩm này khỏi website? (Dữ liệu đơn hàng cũ vẫn được bảo toàn)")) return;
    try {
      await apiRequest(`/api/v1/admin/products/${id}`, { method: "DELETE", auth: true });
      toast.success("Đã xóa sản phẩm");
      loadAll();
    } catch (err: any) {
      toast.error(err.message);
    }
  };

  const toggleReviewApprove = async (rev: any) => {
    try {
      await apiRequest(`/api/v1/admin/reviews/${rev.id}`, {
        method: "PATCH",
        auth: true,
        body: JSON.stringify({ is_approved: !rev.is_approved }),
      });
      loadAll();
    } catch (err: any) {
      toast.error(err.message);
    }
  };

  const deleteReview = async (id: string) => {
    if (!confirm("Xóa đánh giá này?")) return;
    try {
      await apiRequest(`/api/v1/admin/reviews/${id}`, { method: "DELETE", auth: true });
      toast.success("Đã xóa đánh giá");
      loadAll();
    } catch (err: any) {
      toast.error(err.message);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap gap-2">
        <Button variant={subTab === "catalog" ? "default" : "outline"} size="sm" onClick={() => setSubTab("catalog")}>
          Sản phẩm &amp; Danh mục ({products.length})
        </Button>
        <Button variant={subTab === "gallery" ? "default" : "outline"} size="sm" onClick={() => setSubTab("gallery")}>
          Thư viện Ảnh &amp; Video ({galleryItems.length})
        </Button>
        <Button variant={subTab === "reviews" ? "default" : "outline"} size="sm" onClick={() => setSubTab("reviews")}>
          Đánh giá sản phẩm ({reviews.length})
        </Button>
      </div>

      {subTab === "gallery" ? (
        <div className="space-y-4">
          <div className="rounded-xl border border-slate-200 bg-white p-4 space-y-3">
            <div>
              <h3 className="text-sm font-bold text-primary">Thư viện Hình ảnh &amp; Video Thực tế (Trang chủ)</h3>
              <p className="text-xs text-slate-500">
                Chỉ những ảnh/video bạn thêm tại đây mới hiển thị ở mục "Thư viện Hình ảnh &amp; Video Thực tế" trên Trang chủ. Nếu trống, mục này sẽ tự ẩn.
              </p>
            </div>

            {can("products.update") && (
              <div className="grid gap-3 sm:grid-cols-2 rounded-xl border border-slate-200 bg-slate-50 p-3">
                <Input
                  placeholder="Tiêu đề hiển thị (VD: Dây chuyền in Flexo cuộn)"
                  value={newGalleryItem.title}
                  onChange={(e) => setNewGalleryItem({ ...newGalleryItem, title: e.target.value })}
                  className="bg-white text-xs"
                />
                <Input
                  placeholder="Nhãn nhỏ / Danh mục (VD: XƯỞNG IN LAMLABLE)"
                  value={newGalleryItem.caption}
                  onChange={(e) => setNewGalleryItem({ ...newGalleryItem, caption: e.target.value })}
                  className="bg-white text-xs"
                />
                <div className="flex gap-2">
                  <select
                    value={newGalleryItem.media_type}
                    onChange={(e) => setNewGalleryItem({ ...newGalleryItem, media_type: e.target.value as any })}
                    className="h-9 rounded-lg border border-slate-200 bg-white px-2.5 text-xs"
                  >
                    <option value="image">Hình ảnh</option>
                    <option value="video">Video</option>
                  </select>
                  <Input
                    placeholder="URL ảnh/video hoặc bấm Tải lên..."
                    value={newGalleryItem.media_url}
                    onChange={(e) => setNewGalleryItem({ ...newGalleryItem, media_url: e.target.value })}
                    className="h-9 flex-1 bg-white text-xs"
                  />
                  <label className="inline-flex h-9 cursor-pointer items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 text-xs font-medium hover:bg-slate-100 shrink-0">
                    <UploadCloud className="h-3.5 w-3.5" />
                    {uploadingGalleryTab ? "..." : "Tải file"}
                    <input
                      type="file"
                      accept={newGalleryItem.media_type === "video" ? "video/mp4,video/webm,video/quicktime" : "image/*"}
                      className="hidden"
                      onChange={async (e) => {
                        const f = e.target.files?.[0];
                        if (!f) return;
                        setUploadingGalleryTab(true);
                        try {
                          const res = await uploadAdminFile(f, "product");
                          setNewGalleryItem((prev) => ({ ...prev, media_url: res.url }));
                          toast.success("Đã tải file lên R2");
                        } catch (err: any) {
                          toast.error(err.message);
                        } finally {
                          setUploadingGalleryTab(false);
                          e.target.value = "";
                        }
                      }}
                    />
                  </label>
                </div>
                <Input
                  placeholder="Link khi bấm vào (tùy chọn, VD: /san-pham/ten-sp)"
                  value={newGalleryItem.link_url}
                  onChange={(e) => setNewGalleryItem({ ...newGalleryItem, link_url: e.target.value })}
                  className="h-9 bg-white text-xs"
                />
                <div className="sm:col-span-2 flex justify-end">
                  <Button
                    type="button"
                    size="sm"
                    onClick={async () => {
                      if (!newGalleryItem.media_url.trim()) {
                        toast.error("Vui lòng tải file hoặc nhập URL ảnh/video");
                        return;
                      }
                      const next: GalleryMediaItem[] = [
                        ...galleryItems,
                        {
                          id: crypto.randomUUID(),
                          title: newGalleryItem.title.trim(),
                          caption: newGalleryItem.caption.trim(),
                          media_type: newGalleryItem.media_type,
                          media_url: newGalleryItem.media_url.trim(),
                          poster_url: newGalleryItem.poster_url.trim() || undefined,
                          link_url: newGalleryItem.link_url.trim() || undefined,
                          is_active: true,
                        },
                      ];
                      try {
                        await apiRequest("/api/v1/admin/gallery", {
                          method: "PUT",
                          auth: true,
                          body: JSON.stringify({ items: next }),
                        });
                        setGalleryItems(next);
                        setNewGalleryItem({ title: "", caption: "", media_type: "image", media_url: "", poster_url: "", link_url: "" });
                        toast.success("Đã thêm vào Thư viện Trang chủ");
                      } catch (err: any) {
                        toast.error(err.message);
                      }
                    }}
                    className="gap-1"
                  >
                    <Plus className="h-4 w-4" /> Thêm vào thư viện
                  </Button>
                </div>
              </div>
            )}

            {galleryItems.length === 0 ? (
              <p className="text-xs text-slate-500 py-4 text-center">
                Chưa có ảnh/video nào trong Thư viện Trang chủ.
              </p>
            ) : (
              <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
                {galleryItems.map((g, idx) => (
                  <div key={g.id} className="rounded-xl border border-slate-200 bg-white overflow-hidden">
                    <div className="relative aspect-[16/10] bg-slate-900">
                      {g.media_type === "video" ? (
                        <video src={g.media_url} muted playsInline preload="metadata" className="h-full w-full object-cover" />
                      ) : (
                        <img src={g.media_url} alt={g.title} className="h-full w-full object-cover" />
                      )}
                    </div>
                    <div className="p-2.5 flex items-center justify-between gap-2 text-xs">
                      <div className="min-w-0">
                        <p className="font-bold text-slate-900 truncate">{g.title || "(Không tiêu đề)"}</p>
                        <p className="text-[11px] text-slate-500 truncate">{g.media_type === "video" ? "Video" : "Hình ảnh"}</p>
                      </div>
                      {can("products.update") && (
                        <Button
                          size="sm"
                          variant="ghost"
                          className="h-8 w-8 p-0 text-red-600 shrink-0"
                          onClick={async () => {
                            const next = galleryItems.filter((_, i) => i !== idx);
                            await apiRequest("/api/v1/admin/gallery", {
                              method: "PUT",
                              auth: true,
                              body: JSON.stringify({ items: next }),
                            });
                            setGalleryItems(next);
                            toast.success("Đã xóa khỏi thư viện");
                          }}
                        >
                          <Trash2 className="h-4 w-4" />
                        </Button>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      ) : subTab === "reviews" ? (
        <div className="space-y-3">
          {reviews.length === 0 ? (
            <div className="rounded-xl border border-dashed border-slate-300 bg-white p-8 text-center text-sm text-slate-500">
              Chưa có đánh giá sản phẩm nào từ khách hàng.
            </div>
          ) : (
            reviews.map((r) => (
              <div key={r.id} className="rounded-xl border border-slate-200 bg-white p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div className="space-y-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-bold text-sm text-slate-900">{r.customer_name}</span>
                    {r.customer_phone && <span className="text-xs text-slate-500">({r.customer_phone})</span>}
                    <Badge variant={r.is_approved ? "default" : "secondary"} className="text-[10px]">
                      {r.is_approved ? "Đang hiển thị" : "Đang ẩn"}
                    </Badge>
                  </div>
                  <p className="text-xs text-primary font-medium">Sản phẩm: {r.product_name}</p>
                  <div className="flex items-center gap-0.5">
                    {[1, 2, 3, 4, 5].map((s) => (
                      <Star
                        key={s}
                        className={`h-3.5 w-3.5 ${s <= r.rating ? "fill-amber-400 text-amber-400" : "text-slate-200"}`}
                      />
                    ))}
                  </div>
                  <p className="text-sm text-slate-700">{r.comment}</p>
                  {(() => {
                    try {
                      const imgs = r.image_urls_json ? JSON.parse(r.image_urls_json) : [];
                      if (!Array.isArray(imgs) || imgs.length === 0) return null;
                      return (
                        <div className="flex flex-wrap gap-2 pt-1">
                          {imgs.map((u: string, i: number) => (
                            <a key={i} href={u} target="_blank" rel="noreferrer">
                              <img src={u} alt="Ảnh đánh giá" className="h-14 w-14 rounded-lg object-cover border border-slate-200" />
                            </a>
                          ))}
                        </div>
                      );
                    } catch {
                      return null;
                    }
                  })()}
                </div>
                <div className="flex items-center gap-1.5 shrink-0">
                  {can("products.update") && (
                    <Button size="sm" variant="outline" onClick={() => toggleReviewApprove(r)}>
                      {r.is_approved ? "Ẩn" : "Hiện"}
                    </Button>
                  )}
                  {(can("products.delete") || can("products.update")) && (
                    <Button size="sm" variant="ghost" className="text-red-600 gap-1" onClick={() => deleteReview(r.id)} title="Xóa đánh giá">
                      <Trash2 className="h-4 w-4" /> Xóa
                    </Button>
                  )}
                </div>
              </div>
            ))
          )}
        </div>
      ) : (
        <>
      {/* Categories Bar */}
      {can("categories.manage") && (
        <div className="rounded-xl border border-slate-200 bg-white p-4 space-y-3">
          <h3 className="text-sm font-bold text-primary">Quản lý danh mục</h3>
          <div className="flex gap-2 max-w-md">
            <Input
              placeholder="Tên danh mục mới..."
              value={newCatName}
              onChange={(e) => setNewCatName(e.target.value)}
            />
            <Button onClick={createCategory} className="shrink-0 gap-1">
              <Plus className="h-4 w-4" /> Thêm
            </Button>
          </div>
          <div className="flex flex-wrap gap-2">
            {categories.map((c) => (
              <span
                key={c.id}
                className="inline-flex items-center gap-1.5 rounded-full border border-slate-200 bg-slate-50 px-3 py-1 text-xs font-medium"
              >
                {c.name} ({c.product_count ?? 0})
                <button
                  type="button"
                  onClick={() => deleteCategory(c.id)}
                  className="text-slate-400 hover:text-red-600"
                >
                  ×
                </button>
              </span>
            ))}
          </div>
        </div>
      )}

      {/* Featured Products Drag-and-Drop Reorder */}
      {(() => {
        const featuredList = products
          .filter((p) => Boolean(p.is_featured) && Boolean(p.is_visible))
          .sort((a, b) => (a.sort_order ?? 0) - (b.sort_order ?? 0));
        if (featuredList.length < 2 || !can("products.update")) return null;
        const reorderFeatured = async (fromIdx: number, toIdx: number) => {
          if (fromIdx === toIdx || toIdx < 0 || toIdx >= featuredList.length) return;
          const next = [...featuredList];
          const [moved] = next.splice(fromIdx, 1);
          next.splice(toIdx, 0, moved);
          try {
            await apiRequest("/api/v1/admin/products/reorder", {
              method: "PATCH",
              auth: true,
              body: JSON.stringify({ ordered_ids: next.map((x) => x.id) }),
            });
            toast.success("Đã cập nhật thứ tự sản phẩm tiêu biểu");
            loadAll();
          } catch (err: any) {
            toast.error(err.message);
          }
        };
        return (
          <div className="rounded-xl border border-slate-200 bg-white p-4 space-y-2.5">
            <div className="flex items-center justify-between">
              <h4 className="text-sm font-bold text-primary">
                Kéo thả sắp xếp thứ tự Sản phẩm tiêu biểu trên Trang chủ ({featuredList.length})
              </h4>
              <span className="text-[11px] text-slate-500">Tối đa 8 sản phẩm đầu tiên</span>
            </div>
            <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-4">
              {featuredList.map((fp, idx) => (
                <div
                  key={fp.id}
                  draggable
                  onDragStart={() => setFeatDragIdx(idx)}
                  onDragOver={(e) => e.preventDefault()}
                  onDrop={() => {
                    if (featDragIdx !== null) reorderFeatured(featDragIdx, idx);
                    setFeatDragIdx(null);
                  }}
                  className="flex items-center gap-2 rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-2 text-xs cursor-grab active:cursor-grabbing hover:border-primary/40"
                >
                  <GripVertical className="h-3.5 w-3.5 text-slate-400 shrink-0" />
                  <span className="font-bold text-primary w-4 shrink-0">#{idx + 1}</span>
                  <img
                    src={fp.thumbnail_url || "/lamlable-cover.jpg"}
                    alt=""
                    className="h-7 w-7 rounded object-cover border border-slate-200 shrink-0"
                  />
                  <span className="font-medium text-slate-800 truncate">{fp.name}</span>
                </div>
              ))}
            </div>
          </div>
        );
      })()}

      {/* Products Header */}
      <div className="flex items-center justify-between">
        <h3 className="text-base font-bold text-primary">Danh sách sản phẩm ({products.length})</h3>
        {can("products.create") && (
          <Button
            onClick={() =>
              setEditing({
                name: "",
                price_display: "Liên hệ báo giá",
                is_visible: 1,
                is_featured: 0,
                is_new: 1,
              })
            }
            className="gap-1.5"
          >
            <Plus className="h-4 w-4" /> Thêm sản phẩm
          </Button>
        )}
      </div>

      {/* Product Grid */}
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
        {products.map((p) => (
          <div key={p.id} className="rounded-xl border border-slate-200 bg-white p-3.5 flex flex-col justify-between gap-3">
            <div className="flex gap-3">
              <img
                src={p.thumbnail_url || "/lamlable-cover.jpg"}
                alt={p.name}
                className="h-16 w-16 rounded-lg object-cover border border-slate-200 shrink-0"
              />
              <div className="min-w-0 flex-1">
                <p className="font-bold text-sm text-slate-900 line-clamp-2">{p.name}</p>
                <p className="text-xs text-slate-500">{p.category_name || "Chưa phân danh mục"}</p>
                <div className="mt-1 flex flex-wrap gap-1">
                  <Badge variant={p.is_visible ? "default" : "secondary"} className="text-[10px]">
                    {p.is_visible ? "Đang hiện" : "Đang ẩn"}
                  </Badge>
                  {Boolean(p.is_featured) && (
                    <Badge variant="outline" className="text-[10px]">Nổi bật</Badge>
                  )}
                </div>
              </div>
            </div>

            <div className="flex items-center justify-end gap-1.5 border-t border-slate-100 pt-2">
              <a
                href={`/san-pham/${p.slug}`}
                target="_blank"
                rel="noreferrer"
                className="inline-flex h-8 w-8 items-center justify-center rounded-md text-slate-500 hover:bg-slate-100 hover:text-primary"
                title="Xem trước trên website"
              >
                <ExternalLink className="h-4 w-4" />
              </a>
              {can("products.toggle_visibility") && (
                <Button size="sm" variant="ghost" onClick={() => toggleVisibility(p)} title="Ẩn/hiện">
                  {p.is_visible ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                </Button>
              )}
              {can("products.update") && (
                <Button size="sm" variant="outline" onClick={() => openEditProduct(p)} className="gap-1">
                  <Edit className="h-3.5 w-3.5" /> Sửa
                </Button>
              )}
              {can("products.delete") && (
                <Button size="sm" variant="ghost" className="text-red-600" onClick={() => deleteProduct(p.id)}>
                  <Trash2 className="h-4 w-4" />
                </Button>
              )}
            </div>
          </div>
        ))}
      </div>

      {/* Product Edit/Create Modal */}
      <Dialog open={Boolean(editing)} onOpenChange={(v) => !v && setEditing(null)}>
        <DialogContent className="max-w-2xl max-h-[90vh] overflow-y-auto">
          {editing && (
            <form onSubmit={saveProduct} className="space-y-4">
              <DialogHeader>
                <DialogTitle>{editing.id ? "Cập nhật sản phẩm" : "Thêm sản phẩm mới"}</DialogTitle>
              </DialogHeader>

              <div className="grid gap-3 sm:grid-cols-3">
                <div className="sm:col-span-2">
                  <Label>Tên sản phẩm *</Label>
                  <Input
                    required
                    value={editing.name || ""}
                    onChange={(e) => setEditing({ ...editing, name: e.target.value })}
                    className="mt-1"
                  />
                </div>
                <div>
                  <Label>Mã sản phẩm (tùy chọn)</Label>
                  <Input
                    placeholder="VD: LL-PVC-01"
                    value={editing.product_code || ""}
                    onChange={(e) => setEditing({ ...editing, product_code: e.target.value })}
                    className="mt-1"
                  />
                </div>
                <div className="sm:col-span-3">
                  <Label>Danh mục</Label>
                  <select
                    value={editing.category_id || ""}
                    onChange={(e) => setEditing({ ...editing, category_id: e.target.value })}
                    className="mt-1 h-10 w-full rounded-lg border border-slate-200 px-3 text-sm"
                  >
                    <option value="">-- Chọn danh mục --</option>
                    {categories.map((c) => (
                      <option key={c.id} value={c.id}>{c.name}</option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="grid gap-3 sm:grid-cols-2">
                <div>
                  <Label>Giá bán / Giá ưu đãi (VNĐ) &amp; Đơn vị</Label>
                  <div className="mt-1 flex gap-2">
                    <Input
                      value={editing.price_display || ""}
                      onChange={(e) => setEditing({ ...editing, price_display: e.target.value })}
                      placeholder="VD: 300000 hoặc Liên hệ báo giá"
                      className="flex-1"
                    />
                    <select
                      aria-label="Chọn nhanh đơn vị"
                      value=""
                      onChange={(e) => {
                        const unit = e.target.value;
                        if (!unit) return;
                        const current = String(editing.price_display || "").trim();
                        const numPart = current.split("/")[0].replace(/[^\d]/g, "");
                        if (numPart) {
                          setEditing({
                            ...editing,
                            price_display: `${Number(numPart).toLocaleString("vi-VN")} đ/${unit}`,
                          });
                        }
                      }}
                      className="h-10 rounded-lg border border-slate-200 bg-white px-2 text-xs text-slate-700"
                    >
                      <option value="">+ Đơn vị</option>
                      <option value="tem">/ tem</option>
                      <option value="cái">/ cái</option>
                      <option value="cuộn">/ cuộn</option>
                      <option value="tờ">/ tờ</option>
                      <option value="1.000 tem">/ 1.000 tem</option>
                      <option value="hộp">/ hộp</option>
                    </select>
                  </div>
                  <p className="mt-1 text-[11px] text-primary font-medium">
                    Hiển thị trên web: {formatPriceDisplay(editing.price_display, editing.base_price)}
                  </p>
                  <div className="mt-2">
                    <Label className="text-xs text-slate-600">Giá gốc trước ưu đãi (tùy chọn — hiện gạch ngang)</Label>
                    <Input
                      type="number"
                      value={editing.original_price ?? ""}
                      onChange={(e) =>
                        setEditing({
                          ...editing,
                          original_price: e.target.value ? Number(e.target.value) : null,
                        })
                      }
                      placeholder="VD: 350000 (để trống nếu không giảm giá)"
                      className="mt-1 h-9 text-sm"
                    />
                    {Number(editing.original_price || 0) > 0 && (
                      <p className="mt-0.5 text-[11px] text-slate-500">
                        Giá gốc: <span className="line-through">{Number(editing.original_price).toLocaleString("vi-VN")} đ</span>
                      </p>
                    )}
                  </div>
                </div>
                <div>
                  <Label>Ảnh đại diện chính</Label>
                  <div className="mt-1 flex gap-2">
                    <Input
                      value={editing.thumbnail_url || ""}
                      onChange={(e) => setEditing({ ...editing, thumbnail_url: e.target.value })}
                      placeholder="/lamlable-cover.jpg"
                    />
                    <label className="inline-flex cursor-pointer items-center gap-1 rounded-lg border border-slate-200 px-3 text-xs font-medium hover:bg-slate-50 shrink-0">
                      <UploadCloud className="h-4 w-4" />
                      {uploading ? "..." : "Tải ảnh"}
                      <input type="file" accept="image/*" onChange={handleThumbUpload} className="hidden" />
                    </label>
                  </div>

                  <div className="mt-3 space-y-3 rounded-xl border border-slate-200 bg-slate-50/70 p-3">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div>
                        <Label className="text-xs font-bold text-primary">
                          Thư viện Media (Nhiều ảnh &amp; Nhiều video — Kéo thả sắp xếp)
                        </Label>
                        <p className="text-[11px] text-slate-500">Không giới hạn số lượng · Lưu trực tiếp trên R2</p>
                      </div>
                      <div className="flex flex-wrap gap-1.5">
                        <label className="inline-flex cursor-pointer items-center gap-1 rounded-md border border-slate-200 bg-white px-2.5 py-1.5 text-[11px] font-medium hover:bg-slate-100">
                          <ImageIcon className="h-3.5 w-3.5 text-primary" />
                          {uploadingGallery ? "Đang tải..." : "+ Tải nhiều ảnh"}
                          <input
                            type="file"
                            accept="image/*"
                            multiple
                            disabled={uploadingGallery}
                            onChange={async (e) => {
                              const files = Array.from(e.target.files || []);
                              if (files.length === 0 || !editing) return;
                              setUploadingGallery(true);
                              try {
                                const newItems: ProductMediaItem[] = [];
                                for (const f of files) {
                                  const res = await uploadAdminFile(f, "product");
                                  newItems.push({
                                    image_url: res.url,
                                    media_type: "image",
                                    media_role: "gallery",
                                    is_visible: 1,
                                  });
                                }
                                setEditing((prev) =>
                                  prev ? { ...prev, media: [...(prev.media || []), ...newItems] } : prev,
                                );
                                toast.success(`Đã tải thêm ${newItems.length} ảnh`);
                              } catch (err: any) {
                                toast.error(err.message || "Lỗi tải ảnh");
                              } finally {
                                setUploadingGallery(false);
                                e.target.value = "";
                              }
                            }}
                            className="hidden"
                          />
                        </label>
                        <label className="inline-flex cursor-pointer items-center gap-1 rounded-md border border-slate-200 bg-white px-2.5 py-1.5 text-[11px] font-medium hover:bg-slate-100">
                          <Film className="h-3.5 w-3.5 text-primary" />
                          {uploadingVideo ? "Đang tải..." : "+ Tải nhiều video"}
                          <input
                            type="file"
                            accept="video/mp4,video/webm,video/quicktime"
                            multiple
                            disabled={uploadingVideo}
                            onChange={async (e) => {
                              const files = Array.from(e.target.files || []);
                              if (files.length === 0 || !editing) return;
                              setUploadingVideo(true);
                              try {
                                const newVids: ProductMediaItem[] = [];
                                for (const f of files) {
                                  const res = await uploadAdminFile(f, "product");
                                  newVids.push({
                                    image_url: res.url,
                                    media_type: "video",
                                    media_role: "intro_video",
                                    poster_url: editing.thumbnail_url || null,
                                    is_visible: 1,
                                  });
                                }
                                setEditing((prev) =>
                                  prev
                                    ? {
                                        ...prev,
                                        video_url: prev.video_url || newVids[0]?.image_url || null,
                                        media: [...(prev.media || []), ...newVids],
                                      }
                                    : prev,
                                );
                                toast.success(`Đã tải thêm ${newVids.length} video`);
                              } catch (err: any) {
                                toast.error(err.message || "Không tải được video");
                              } finally {
                                setUploadingVideo(false);
                                e.target.value = "";
                              }
                            }}
                            className="hidden"
                          />
                        </label>
                      </div>
                    </div>

                    <div className="flex gap-2">
                      <Input
                        value={externalMediaUrl}
                        onChange={(e) => setExternalMediaUrl(e.target.value)}
                        placeholder="Hoặc dán link ảnh / link YouTube / MP4..."
                        className="h-8 bg-white text-xs"
                      />
                      <Button
                        type="button"
                        size="sm"
                        variant="outline"
                        className="h-8 text-xs shrink-0"
                        onClick={() => {
                          const url = externalMediaUrl.trim();
                          if (!url || !editing) return;
                          const isVid = /\.(mp4|webm|mov)(\?|$)/i.test(url) || /youtube\.com|youtu\.be/i.test(url);
                          setEditing({
                            ...editing,
                            media: [
                              ...(editing.media || []),
                              {
                                image_url: url,
                                media_type: isVid ? "video" : "image",
                                media_role: isVid ? "intro_video" : "gallery",
                                is_visible: 1,
                              },
                            ],
                          });
                          setExternalMediaUrl("");
                        }}
                      >
                        + Thêm link
                      </Button>
                    </div>

                    {(editing.media || []).length > 0 && (
                      <div className="space-y-2 max-h-64 overflow-y-auto pr-1">
                        {(editing.media || []).map((m, idx) => {
                          const isVid = m.media_type === "video";
                          const list = editing.media || [];
                          const moveItem = (toIdx: number) => {
                            if (toIdx < 0 || toIdx >= list.length || toIdx === idx) return;
                            const next = [...list];
                            const [item] = next.splice(idx, 1);
                            next.splice(toIdx, 0, item);
                            setEditing({ ...editing, media: next });
                          };
                          return (
                            <div
                              key={`${m.image_url}-${idx}`}
                              draggable
                              onDragStart={() => setDragIdx(idx)}
                              onDragOver={(e) => e.preventDefault()}
                              onDrop={() => {
                                if (dragIdx !== null) moveItem(idx);
                                setDragIdx(null);
                              }}
                              className={`flex flex-wrap items-center justify-between gap-2 rounded-lg border bg-white p-2 text-xs ${
                                (m.is_visible ?? 1) === 0 ? "opacity-55 border-dashed" : "border-slate-200"
                              }`}
                            >
                              <div className="flex items-center gap-2 min-w-0">
                                <GripVertical className="h-4 w-4 text-slate-400 cursor-grab shrink-0" />
                                <div className="relative h-12 w-14 rounded border border-slate-200 overflow-hidden bg-slate-100 shrink-0">
                                  {isVid ? (
                                    <img
                                      src={m.poster_url || editing.thumbnail_url || "/lamlable-cover.jpg"}
                                      alt=""
                                      className="h-full w-full object-cover"
                                    />
                                  ) : (
                                    <img src={m.image_url} alt="" className="h-full w-full object-cover" />
                                  )}
                                  {isVid && (
                                    <span className="absolute inset-0 bg-black/45 text-white text-[10px] font-bold flex items-center justify-center">
                                      VIDEO
                                    </span>
                                  )}
                                </div>
                                <div className="min-w-0 space-y-1">
                                  <p className="truncate max-w-[180px] font-medium text-slate-800">
                                    #{idx + 1} · {isVid ? "Video" : "Hình ảnh"}
                                    {editing.thumbnail_url === m.image_url && (
                                      <Badge className="ml-1.5 text-[9px] py-0 px-1">Đại diện</Badge>
                                    )}
                                  </p>
                                  {isVid && (
                                    <div className="flex flex-wrap items-center gap-1.5">
                                      <select
                                        value={m.media_role || "intro_video"}
                                        onChange={(e) => {
                                          const next = list.map((item, i) =>
                                            i === idx ? { ...item, media_role: e.target.value as any } : item,
                                          );
                                          setEditing({ ...editing, media: next });
                                        }}
                                        className="h-6 rounded border border-slate-200 bg-slate-50 px-1.5 text-[10px]"
                                      >
                                        <option value="intro_video">Video giới thiệu</option>
                                        <option value="operation_video">Video vận hành</option>
                                        <option value="gallery">Video gallery</option>
                                      </select>
                                      <label className="cursor-pointer rounded border border-slate-200 bg-slate-50 px-1.5 py-0.5 text-[10px] hover:bg-slate-100">
                                        {m.poster_url ? "Đổi thumbnail video" : "+ Thumbnail video"}
                                        <input
                                          type="file"
                                          accept="image/*"
                                          className="hidden"
                                          onChange={async (e) => {
                                            const f = e.target.files?.[0];
                                            if (!f) return;
                                            try {
                                              const res = await uploadAdminFile(f, "product");
                                              const next = list.map((item, i) =>
                                                i === idx ? { ...item, poster_url: res.url } : item,
                                              );
                                              setEditing({ ...editing, media: next });
                                              toast.success("Đã cập nhật thumbnail cho video");
                                            } catch (err: any) {
                                              toast.error(err.message);
                                            } finally {
                                              e.target.value = "";
                                            }
                                          }}
                                        />
                                      </label>
                                    </div>
                                  )}
                                </div>
                              </div>

                              <div className="flex items-center gap-1 shrink-0">
                                {!isVid && (
                                  <Button
                                    type="button"
                                    size="sm"
                                    variant="outline"
                                    className="h-7 text-[10px] px-2"
                                    onClick={() => setEditing({ ...editing, thumbnail_url: m.image_url })}
                                  >
                                    Đặt đại diện
                                  </Button>
                                )}
                                <Button
                                  type="button"
                                  size="sm"
                                  variant="ghost"
                                  className="h-7 w-7 p-0"
                                  onClick={() => moveItem(idx - 1)}
                                  disabled={idx === 0}
                                  title="Lên"
                                >
                                  <ArrowUp className="h-3.5 w-3.5" />
                                </Button>
                                <Button
                                  type="button"
                                  size="sm"
                                  variant="ghost"
                                  className="h-7 w-7 p-0"
                                  onClick={() => moveItem(idx + 1)}
                                  disabled={idx === list.length - 1}
                                  title="Xuống"
                                >
                                  <ArrowDown className="h-3.5 w-3.5" />
                                </Button>
                                <Button
                                  type="button"
                                  size="sm"
                                  variant="ghost"
                                  className="h-7 w-7 p-0"
                                  onClick={() => {
                                    const next = list.map((item, i) =>
                                      i === idx ? { ...item, is_visible: (item.is_visible ?? 1) === 1 ? 0 : 1 } : item,
                                    );
                                    setEditing({ ...editing, media: next });
                                  }}
                                  title={(m.is_visible ?? 1) === 1 ? "Ẩn media này" : "Hiện media này"}
                                >
                                  {(m.is_visible ?? 1) === 1 ? <Eye className="h-3.5 w-3.5" /> : <EyeOff className="h-3.5 w-3.5" />}
                                </Button>
                                <Button
                                  type="button"
                                  size="sm"
                                  variant="ghost"
                                  className="h-7 w-7 p-0 text-red-600"
                                  onClick={() =>
                                    setEditing({
                                      ...editing,
                                      media: list.filter((_, i) => i !== idx),
                                    })
                                  }
                                  title="Xóa media"
                                >
                                  <Trash2 className="h-3.5 w-3.5" />
                                </Button>
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    )}
                  </div>
                </div>
              </div>

              <div className="grid gap-3 sm:grid-cols-3">
                <div>
                  <Label>Chất liệu</Label>
                  <Input
                    value={editing.material || ""}
                    onChange={(e) => setEditing({ ...editing, material: e.target.value })}
                    className="mt-1"
                  />
                </div>
                <div>
                  <Label>Kích thước</Label>
                  <Input
                    value={editing.dimensions || ""}
                    onChange={(e) => setEditing({ ...editing, dimensions: e.target.value })}
                    className="mt-1"
                  />
                </div>
                <div>
                  <Label>Công nghệ in</Label>
                  <Input
                    value={editing.print_technology || ""}
                    onChange={(e) => setEditing({ ...editing, print_technology: e.target.value })}
                    className="mt-1"
                  />
                </div>
              </div>

              <div>
                <Label>Mô tả ngắn</Label>
                <Input
                  value={editing.short_description || ""}
                  onChange={(e) => setEditing({ ...editing, short_description: e.target.value })}
                  className="mt-1"
                />
              </div>
              <div>
                <Label>Mô tả chi tiết</Label>
                <Textarea
                  rows={3}
                  value={editing.description || ""}
                  onChange={(e) => setEditing({ ...editing, description: e.target.value })}
                  className="mt-1"
                />
              </div>

              <div className="grid gap-3 sm:grid-cols-2">
                <div>
                  <Label>Đặc tính sản phẩm</Label>
                  <Input
                    value={editing.features || ""}
                    onChange={(e) => setEditing({ ...editing, features: e.target.value })}
                    className="mt-1"
                  />
                </div>
                <div>
                  <Label>Ứng dụng thực tế</Label>
                  <Input
                    value={editing.applications || ""}
                    onChange={(e) => setEditing({ ...editing, applications: e.target.value })}
                    className="mt-1"
                  />
                </div>
              </div>

              <div className="grid gap-3 sm:grid-cols-2">
                <div>
                  <Label>Ngày đăng sản phẩm (tự động tính Mới trong 30 ngày)</Label>
                  <Input
                    type="date"
                    value={(editing.created_at || new Date().toISOString()).slice(0, 10)}
                    onChange={(e) => {
                      const d = e.target.value;
                      if (d) setEditing({ ...editing, created_at: `${d}T00:00:00.000Z` });
                    }}
                    className="mt-1"
                  />
                </div>
                <div className="flex items-end pb-2">
                  {(() => {
                    const ts = new Date(editing.created_at || new Date().toISOString()).getTime();
                    const isWithin30 = !Number.isNaN(ts) && Date.now() - ts <= 30 * 86400_000;
                    return (
                      <Badge variant={isWithin30 ? "default" : "secondary"} className="text-xs">
                        {isWithin30 ? "Trạng thái tự động: Sản phẩm Mới (≤ 30 ngày)" : "Trạng thái tự động: Đã quá 30 ngày"}
                      </Badge>
                    );
                  })()}
                </div>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5 pt-1 text-xs sm:text-sm rounded-xl border border-slate-200 bg-slate-50 p-3">
                <label className="flex items-center gap-2">
                  <input
                    type="checkbox"
                    checked={Boolean(editing.is_visible)}
                    onChange={(e) => setEditing({ ...editing, is_visible: e.target.checked ? 1 : 0 })}
                  />
                  Hiển thị website
                </label>
                <label className="flex items-center gap-2">
                  <input
                    type="checkbox"
                    checked={Boolean(editing.is_featured)}
                    onChange={(e) => setEditing({ ...editing, is_featured: e.target.checked ? 1 : 0 })}
                  />
                  Tiêu biểu (Trang chủ)
                </label>
                <label className="flex items-center gap-2">
                  <input
                    type="checkbox"
                    checked={(editing.show_in_gallery ?? 1) === 1}
                    onChange={(e) => setEditing({ ...editing, show_in_gallery: e.target.checked ? 1 : 0 })}
                  />
                  Hiện ở Gallery ngang
                </label>
                <label className="flex items-center gap-2">
                  <input
                    type="checkbox"
                    checked={(editing.auto_slide_images ?? 1) === 1}
                    onChange={(e) => setEditing({ ...editing, auto_slide_images: e.target.checked ? 1 : 0 })}
                  />
                  Tự động chuyển ảnh
                </label>
                <label className="flex items-center gap-2">
                  <input
                    type="checkbox"
                    checked={(editing.autoplay_video ?? 1) === 1}
                    onChange={(e) => setEditing({ ...editing, autoplay_video: e.target.checked ? 1 : 0 })}
                  />
                  Video tự phát
                </label>
              </div>

              <div className="flex justify-end gap-2 pt-2">
                <Button type="button" variant="outline" onClick={() => setEditing(null)}>Hủy</Button>
                <Button type="submit">Lưu sản phẩm</Button>
              </div>
            </form>
          )}
        </DialogContent>
      </Dialog>
        </>
      )}
    </div>
  );
}
