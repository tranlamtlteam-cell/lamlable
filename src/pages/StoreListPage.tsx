import { useQuery } from "@tanstack/react-query";
import { api } from "@/lib/api";
import { Link } from "react-router-dom";
import { ArrowLeft, Store } from "lucide-react";
import logo from "@/assets/logo.png";

export default function StoreListPage() {
  const { data: stores = [], isLoading } = useQuery({
    queryKey: ["stores"],
    queryFn: async () => {
      const { data, error } = await api.from("stores").select("*").order("created_at");
      if (error) throw error;
      return data;
    },
  });

  return (
    <div className="min-h-screen bg-background">
      <header className="bg-primary text-primary-foreground">
        <div className="container mx-auto px-4 py-3 flex items-center gap-3">
          <Link to="/" className="hover:bg-primary-foreground/20 rounded p-1 transition-colors">
            <ArrowLeft className="w-5 h-5" />
          </Link>
          <img src={logo} alt="ShopHome" className="w-8 h-8 rounded-full" />
          <div>
            <h1 className="font-bold">Food & Cửa hàng</h1>
            <p className="text-xs opacity-80">Chọn cửa hàng để đặt món</p>
          </div>
        </div>
      </header>

      <main className="container mx-auto px-4 py-6 max-w-2xl">
        {isLoading ? (
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            {[1, 2, 3, 4].map((i) => (
              <div key={i} className="bg-muted animate-pulse rounded-lg h-40" />
            ))}
          </div>
        ) : stores.length === 0 ? (
          <div className="text-center py-16 text-muted-foreground">
            <Store className="w-16 h-16 mx-auto mb-4 opacity-50" />
            <p className="text-lg">Chưa có cửa hàng nào</p>
          </div>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            {stores.map((store: any) => (
              <Link
                key={store.id}
                to={store.slug ? `/s/${store.slug}` : `/cua-hang/${store.id}`}
                className="bg-card border rounded-lg overflow-hidden hover:shadow-md transition-shadow group"
              >
                <div className="p-4 flex items-center gap-4">
                  <div className="w-16 h-16 rounded-full bg-muted flex-shrink-0 overflow-hidden flex items-center justify-center">
                    {store.logo ? (
                      <img src={store.logo} alt={store.name} className="w-full h-full object-cover" />
                    ) : (
                      <Store className="w-8 h-8 text-muted-foreground" />
                    )}
                  </div>
                  <div className="flex-1 min-w-0">
                    <h3 className="font-bold text-foreground group-hover:text-primary transition-colors">{store.name}</h3>
                    {store.description && (
                      <p className="text-sm text-muted-foreground line-clamp-2 mt-1">{store.description}</p>
                    )}
                    <div className="mt-2">
                      <span className={`text-xs px-2 py-0.5 rounded-full font-medium ${
                        store.is_open
                          ? "bg-green-100 text-green-700 dark:bg-green-900/30 dark:text-green-400"
                          : "bg-red-100 text-red-700 dark:bg-red-900/30 dark:text-red-400"
                      }`}>
                        {store.is_open ? "🟢 Đang mở" : "🔴 Đã đóng"}
                      </span>
                    </div>
                  </div>
                </div>
                {store.contact_phone && (
                  <div className="border-t px-4 py-2 text-xs text-muted-foreground">
                    📞 {store.contact_phone}
                  </div>
                )}
              </Link>
            ))}
          </div>
        )}
      </main>
    </div>
  );
}
