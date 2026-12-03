import React, { useEffect, useState } from "react";
import { Link, useLocation } from "react-router-dom";
import { Menu, Phone, Search, FileCheck2, MessageSquare, LogIn, ShoppingCart, ChevronDown } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Sheet, SheetContent, SheetTrigger, SheetTitle } from "@/components/ui/sheet";
import { useSiteData } from "./SiteContext";
import { useCart } from "./CartContext";
import { AiChatWidget } from "./AiChatWidget";
import { ConsultantContactWidget } from "./ConsultantContactWidget";
import { trackEvent } from "@/lib/lamlable-api";

export function PublicLayout({
  children,
  hasStickyMobileBar = false,
}: {
  children: React.ReactNode;
  hasStickyMobileBar?: boolean;
}) {
  const { settings, categories, consultants } = useSiteData();
  const { totalCount } = useCart();
  const [mobileOpen, setMobileOpen] = useState(false);
  const [prodMenuOpen, setProdMenuOpen] = useState(false);
  const [mobileProdOpen, setMobileProdOpen] = useState(false);
  const location = useLocation();

  useEffect(() => {
    trackEvent({ event_type: "page_view", path: location.pathname });
    setProdMenuOpen(false);
    window.scrollTo(0, 0);
  }, [location.pathname, location.search]);

  const brandName = settings.brand_name || "Lamlable";
  const logoUrl = settings.logo_url || "/lamlable-logo.jpg";
  const hotline = settings.hotline || "0901 234 567";

  const navItems = [
    { label: "Trang chủ", to: "/" },
    { label: "Sản phẩm", to: "/san-pham", hasDropdown: true },
    { label: "Tra cứu đơn", to: "/tra-cuu" },
  ];

  return (
    <div className="flex min-h-screen flex-col bg-slate-50 overflow-x-clip">
      {/* Mobile-First Fixed Header */}
      <header className="fixed top-0 inset-x-0 z-40 border-b border-slate-200 bg-white/95 backdrop-blur">
        <div className="mx-auto flex h-14 sm:h-16 max-w-[1440px] items-center justify-between px-3 sm:px-6">
          <Link to="/" className="flex items-center gap-2 min-w-0">
            <img
              src={logoUrl}
              alt={brandName}
              className="h-8 w-8 sm:h-10 sm:w-10 rounded-lg object-cover border border-slate-200 shrink-0"
            />
            <div className="min-w-0">
              <span className="block text-sm sm:text-lg font-extrabold tracking-tight text-primary truncate">
                {brandName}
              </span>
              <span className="hidden sm:block text-[11px] text-slate-500 truncate">
                {settings.brand_tagline || "In tem mác chuyên nghiệp"}
              </span>
            </div>
          </Link>

          {/* Desktop Navigation */}
          <nav className="hidden md:flex items-center gap-1">
            {navItems.map((item) => {
              const active = location.pathname === item.to || (item.hasDropdown && location.pathname.startsWith("/san-pham"));
              if (item.hasDropdown) {
                return (
                  <div
                    key={item.to}
                    className="relative"
                    onMouseEnter={() => setProdMenuOpen(true)}
                    onMouseLeave={() => setProdMenuOpen(false)}
                  >
                    <button
                      type="button"
                      onClick={() => setProdMenuOpen((v) => !v)}
                      className={`inline-flex items-center gap-1 rounded-lg px-3.5 py-2 text-sm font-medium transition ${
                        active ? "bg-primary/10 text-primary font-semibold" : "text-slate-700 hover:bg-slate-100"
                      }`}
                    >
                      {item.label}
                      <ChevronDown className={`h-3.5 w-3.5 transition-transform ${prodMenuOpen ? "rotate-180" : ""}`} />
                    </button>
                    {prodMenuOpen && (
                      <div className="absolute left-0 top-full pt-1.5 z-50 w-64">
                        <div className="rounded-xl border border-slate-200 bg-white p-1.5 shadow-lg">
                          <Link
                            to="/san-pham"
                            onClick={() => setProdMenuOpen(false)}
                            className="block rounded-lg px-3 py-2 text-sm font-semibold text-primary hover:bg-primary/5"
                          >
                            Tất cả sản phẩm
                          </Link>
                          <div className="my-1 border-t border-slate-100" />
                          <div className="max-h-72 overflow-y-auto space-y-0.5">
                            {categories.map((c) => (
                              <Link
                                key={c.id}
                                to={`/san-pham?category=${encodeURIComponent(c.slug)}`}
                                onClick={() => setProdMenuOpen(false)}
                                className="flex items-center justify-between rounded-lg px-3 py-2 text-sm text-slate-700 hover:bg-slate-100 hover:text-primary"
                              >
                                <span className="truncate">{c.name}</span>
                                {c.product_count !== undefined && (
                                  <span className="text-[11px] text-slate-400">{c.product_count}</span>
                                )}
                              </Link>
                            ))}
                          </div>
                        </div>
                      </div>
                    )}
                  </div>
                );
              }
              return (
                <Link
                  key={item.to}
                  to={item.to}
                  className={`rounded-lg px-3.5 py-2 text-sm font-medium transition ${active
                      ? "bg-primary/10 text-primary font-semibold"
                      : "text-slate-700 hover:bg-slate-100"
                    }`}
                >
                  {item.label}
                </Link>
              );
            })}
          </nav>

          {/* Desktop CTA + Mobile Hamburger */}
          <div className="flex items-center gap-2">
            <a
              href={`tel:${hotline.replace(/[^\d+]/g, "")}`}
              className="hidden lg:inline-flex items-center gap-1.5 rounded-lg border border-slate-200 px-3 py-2 text-sm font-semibold text-primary hover:bg-slate-50"
            >
              <Phone className="h-4 w-4 text-accent" />
              {hotline}
            </a>

            <Link to="/gio-hang">
              <Button
                type="button"
                size="sm"
                variant="outline"
                className="relative gap-1.5 font-semibold"
                aria-label="Mở giỏ hàng & đặt hàng"
              >
                <ShoppingCart className="h-4 w-4 text-primary" />
                <span className="hidden sm:inline">Giỏ hàng</span>
                {totalCount > 0 && (
                  <span className="inline-flex h-5 min-w-[20px] items-center justify-center rounded-full bg-primary px-1 text-[11px] font-bold text-white">
                    {totalCount}
                  </span>
                )}
              </Button>
            </Link>

            <Link to="/admin" className="hidden sm:inline-flex">
              <Button size="sm" variant="outline" className="gap-1.5 font-semibold">
                <LogIn className="h-4 w-4" />
                Đăng nhập
              </Button>
            </Link>

            <Sheet open={mobileOpen} onOpenChange={setMobileOpen}>
              <SheetTrigger asChild>
                <Button variant="outline" size="icon" className="md:hidden h-10 w-10" aria-label="Menu">
                  <Menu className="h-5 w-5" />
                </Button>
              </SheetTrigger>
              <SheetContent side="right" className="w-[290px] p-0">
                <div className="border-b border-slate-200 p-4 flex items-center gap-3">
                  <img src={logoUrl} alt={brandName} className="h-10 w-10 rounded-lg object-cover" />
                  <SheetTitle className="text-base font-bold text-primary">{brandName}</SheetTitle>
                </div>
                <div className="flex flex-col p-3 gap-1 overflow-y-auto">
                  {navItems.map((item) =>
                    item.hasDropdown ? (
                      <div key={item.to} className="space-y-1">
                        <button
                          type="button"
                          onClick={() => setMobileProdOpen((v) => !v)}
                          className={`flex w-full items-center justify-between rounded-xl px-4 py-3 text-base font-medium ${
                            location.pathname.startsWith("/san-pham")
                              ? "bg-primary text-white"
                              : "text-slate-800 hover:bg-slate-100"
                          }`}
                        >
                          <span>{item.label}</span>
                          <ChevronDown className={`h-4 w-4 transition-transform ${mobileProdOpen ? "rotate-180" : ""}`} />
                        </button>
                        {mobileProdOpen && (
                          <div className="pl-3 space-y-0.5">
                            <Link
                              to="/san-pham"
                              onClick={() => setMobileOpen(false)}
                              className="block rounded-lg px-3 py-2 text-sm font-semibold text-primary hover:bg-slate-100"
                            >
                              Tất cả sản phẩm
                            </Link>
                            {categories.map((c) => (
                              <Link
                                key={c.id}
                                to={`/san-pham?category=${encodeURIComponent(c.slug)}`}
                                onClick={() => setMobileOpen(false)}
                                className="block rounded-lg px-3 py-2 text-sm text-slate-600 hover:bg-slate-100"
                              >
                                {c.name}
                              </Link>
                            ))}
                          </div>
                        )}
                      </div>
                    ) : (
                      <Link
                        key={item.to}
                        to={item.to}
                        onClick={() => setMobileOpen(false)}
                        className={`rounded-xl px-4 py-3 text-base font-medium ${location.pathname === item.to
                            ? "bg-primary text-white"
                            : "text-slate-800 hover:bg-slate-100"
                          }`}
                      >
                        {item.label}
                      </Link>
                    ),
                  )}
                  <div className="mt-4 border-t border-slate-200 pt-4 space-y-2.5 px-1">
                    <a
                      href={`tel:${hotline.replace(/[^\d+]/g, "")}`}
                      className="flex w-full items-center justify-center gap-2 rounded-xl border border-primary/20 bg-primary/5 py-3 text-sm font-semibold text-primary"
                    >
                      <Phone className="h-4 w-4" /> Liên hệ ngay: {hotline}
                    </a>
                    <a
                      href={`https://zalo.me/${hotline.replace(/[^\d]/g, "")}`}
                      target="_blank"
                      rel="noreferrer"
                      className="flex w-full items-center justify-center gap-2 rounded-xl border border-blue-200 bg-blue-50 py-2.5 text-sm font-semibold text-blue-700"
                    >
                      <MessageSquare className="h-4 w-4" /> Chat Zalo ngay
                    </a>
                    <Link to="/tra-cuu" onClick={() => setMobileOpen(false)} className="block">
                      <Button variant="outline" className="w-full h-11 gap-2">
                        <FileCheck2 className="h-4 w-4" /> Tra cứu đơn hàng
                      </Button>
                    </Link>
                    <Link to="/admin" onClick={() => setMobileOpen(false)} className="block">
                      <Button variant="outline" className="w-full h-11 gap-2">
                        <LogIn className="h-4 w-4" /> Đăng nhập
                      </Button>
                    </Link>
                  </div>
                </div>
              </SheetContent>
            </Sheet>
          </div>
        </div>
      </header>

      <main className={`flex-1 pt-14 sm:pt-16 ${hasStickyMobileBar ? "pb-20 md:pb-0" : ""}`}>{children}</main>

      {/* Footer */}
      <footer className="border-t border-slate-200 bg-primary text-slate-200">
        <div className="mx-auto grid max-w-[1440px] gap-8 px-4 py-10 sm:px-6 md:grid-cols-2 lg:grid-cols-4">
          <div>
            <div className="flex items-center gap-3 mb-3">
              <img src={logoUrl} alt={brandName} className="h-10 w-10 rounded-lg object-cover bg-white" />
              <div>
                <h3 className="text-lg font-bold text-white">{brandName}</h3>
                <p className="text-xs text-slate-300">{settings.brand_tagline}</p>
              </div>
            </div>
            <p className="text-sm text-slate-300 leading-relaxed">
              {settings.about_description ||
                "Chuyên thiết kế và in ấn tem nhãn sản phẩm, tem decal, tem bảo hành, tem QR Code trên mọi chất liệu."}
            </p>
          </div>

          <div>
            <h4 className="mb-3 text-sm font-semibold uppercase tracking-wider text-accent">
              Liên kết nhanh
            </h4>
            <ul className="space-y-2 text-sm">
              <li>
                <Link to="/san-pham" className="hover:text-white inline-flex items-center gap-1.5">
                  <Search className="h-3.5 w-3.5" /> Danh mục sản phẩm
                </Link>
              </li>
              <li>
                <Link to="/tu-van" className="hover:text-white inline-flex items-center gap-1.5">
                  <MessageSquare className="h-3.5 w-3.5" /> Yêu cầu tư vấn báo giá
                </Link>
              </li>
              <li>
                <Link to="/dat-hang" className="hover:text-white inline-flex items-center gap-1.5">
                  <FileCheck2 className="h-3.5 w-3.5" /> Đặt hàng &amp; Gửi file thiết kế
                </Link>
              </li>
              <li>
                <Link to="/tra-cuu" className="hover:text-white">
                  Tra cứu tiến độ đơn hàng
                </Link>
              </li>
            </ul>
          </div>

          <div>
            <h4 className="mb-3 text-sm font-semibold uppercase tracking-wider text-accent">
              Thông tin liên hệ
            </h4>
            <div className="space-y-2 text-sm text-slate-300">
              <p>
                <strong className="text-white">Hotline:</strong>{" "}
                <a href={`tel:${hotline.replace(/[^\d+]/g, "")}`} className="hover:text-white">
                  {hotline}
                </a>
                {" · "}
                <a
                  href={`https://zalo.me/${hotline.replace(/[^\d]/g, "")}`}
                  target="_blank"
                  rel="noreferrer"
                  className="text-accent hover:underline font-medium"
                >
                  Zalo
                </a>
              </p>
              {settings.contact_email && (
                <p>
                  <strong className="text-white">Email:</strong> {settings.contact_email}
                </p>
              )}
              {settings.company_address && (
                <p>
                  <strong className="text-white">Xưởng &amp; Văn phòng:</strong> {settings.company_address}
                </p>
              )}
              {settings.working_hours && (
                <p>
                  <strong className="text-white">Giờ làm việc:</strong> {settings.working_hours}
                </p>
              )}
            </div>
          </div>

          <div>
            <h4 className="mb-3 text-sm font-semibold uppercase tracking-wider text-accent">
              Nhân viên tư vấn trực tiếp
            </h4>
            {consultants && consultants.length > 0 ? (
              <div className="space-y-3 text-xs text-slate-300">
                {consultants.map((c) => {
                  const pDigits = (c.phone || "").replace(/[^\d]/g, "");
                  const zaloHref = c.zalo_url
                    ? /^https?:\/\/zalo\.me\//i.test(c.zalo_url)
                      ? `https://zalo.me/${c.zalo_url.replace(/^https?:\/\/zalo\.me\//i, "").replace(/[^\d]/g, "")}`
                      : c.zalo_url
                    : pDigits
                      ? `https://zalo.me/${pDigits}`
                      : null;
                  return (
                    <div key={c.id} className="space-y-0.5">
                      <p className="font-semibold text-white">
                        {c.name}
                        {c.role_title ? <span className="font-normal text-slate-400"> · {c.role_title}</span> : null}
                      </p>
                      <div className="flex flex-wrap items-center gap-x-2.5 gap-y-0.5">
                        {c.phone && (
                          <a href={`tel:${c.phone.replace(/[^\d+]/g, "")}`} className="hover:text-white">
                            {c.phone}
                          </a>
                        )}
                        {zaloHref && (
                          <a
                            href={zaloHref}
                            target="_blank"
                            rel="noreferrer"
                            className="text-accent hover:underline font-medium"
                          >
                            Zalo
                          </a>
                        )}
                        {c.messenger_url && (
                          <a
                            href={c.messenger_url}
                            target="_blank"
                            rel="noreferrer"
                            className="text-sky-300 hover:underline font-medium"
                          >
                            Messenger
                          </a>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            ) : (
              <p className="text-xs text-slate-400">Hỗ trợ nhanh qua Hotline, Zalo hoặc Chatbot trực tuyến 24/7.</p>
            )}
          </div>
        </div>
        <div className="border-t border-white/10 py-4 text-center text-xs text-slate-400">
          {settings.footer_note || `© ${new Date().getFullYear()} ${brandName}.`}
        </div>
      </footer>

      <ConsultantContactWidget
        bottomOffsetClass={hasStickyMobileBar ? "bottom-32 md:bottom-[5.25rem]" : "bottom-[4.75rem] sm:bottom-[5.25rem]"}
      />
      <AiChatWidget bottomOffsetClass={hasStickyMobileBar ? "bottom-16 md:bottom-4" : "bottom-3 sm:bottom-4"} />
    </div>
  );
}
