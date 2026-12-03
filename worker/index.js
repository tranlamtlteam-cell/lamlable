/**
 * Cloudflare Worker entrypoint for Lamlable Print & Label System (modeled after KITECH).
 * Serves Vite SPA assets from `env.ASSETS` and handles `/api/v1/*` with D1 (`env.DB`) & R2 (`env.R2`).
 */
import { HttpError, checkOrigin, json } from "./lib/http.js";
import { ensureSeeded } from "./lib/seed.js";
import { handleAuthRoutes } from "./routes/auth.js";
import { handlePublicRoutes } from "./routes/public.js";
import { handleFileRoutes } from "./routes/files.js";
import { handleAiPublicRoutes } from "./routes/ai.js";
import { handleAdminRoutes } from "./routes/admin.js";
import { handleQuoteAdminRoutes } from "./routes/quotes.js";

async function handleApi(request, env, url) {
  if (request.method !== "GET") checkOrigin(request, url);

  if (url.pathname === "/api/health" || url.pathname === "/api/v1/health") {
    return json({ ok: true, service: "lamlable", version: "1.0.0" });
  }

  if (!env.DB) {
    throw new HttpError(500, "Chưa kết nối D1 Database (env.DB)");
  }

  await ensureSeeded(env.DB, env);

  const handlers = [
    handleAuthRoutes,
    handlePublicRoutes,
    handleFileRoutes,
    handleAiPublicRoutes,
    handleQuoteAdminRoutes,
    handleAdminRoutes,
  ];

  for (const handler of handlers) {
    const response = await handler(request, env, url);
    if (response) return response;
  }

  throw new HttpError(404, "Không tìm thấy API endpoint");
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    const loopback = url.hostname.includes("localhost") || url.hostname.includes("127.0.0.1");
    const localDev = request.headers.has("mf-original-hostname");

    if (url.protocol === "http:" && !loopback && !localDev) {
      url.protocol = "https:";
      return Response.redirect(url.toString(), 301);
    }

    if (url.pathname === "/robots.txt") {
      return new Response(
        `User-agent: *\nAllow: /\nDisallow: /admin\nDisallow: /api/\n\nSitemap: https://lamlable.com/sitemap.xml`,
        { headers: { "content-type": "text/plain; charset=utf-8" } },
      );
    }

    if (url.pathname === "/sitemap.xml") {
      const base = url.hostname.endsWith("lamlable.com") ? "https://lamlable.com" : url.origin;
      const staticUrls = [
        { loc: `${base}/`, priority: "1.0", freq: "daily" },
        { loc: `${base}/san-pham`, priority: "0.9", freq: "daily" },
        { loc: `${base}/tu-van`, priority: "0.8", freq: "weekly" },
        { loc: `${base}/dat-hang`, priority: "0.8", freq: "weekly" },
        { loc: `${base}/tra-cuu`, priority: "0.5", freq: "monthly" },
      ];
      let dynamicUrls = [];
      if (env.DB) {
        try {
          await ensureSeeded(env.DB, env);
          const { results: cats } = await env.DB
            .prepare("SELECT slug, updated_at FROM categories WHERE is_active = 1 AND deleted_at IS NULL")
            .all();
          for (const c of cats || []) {
            dynamicUrls.push({
              loc: `${base}/san-pham?category=${encodeURIComponent(c.slug)}`,
              lastmod: c.updated_at?.slice(0, 10),
              priority: "0.8",
              freq: "weekly",
            });
          }
          const { results: prods } = await env.DB
            .prepare("SELECT slug, updated_at FROM products WHERE is_visible = 1 AND deleted_at IS NULL")
            .all();
          for (const p of prods || []) {
            dynamicUrls.push({
              loc: `${base}/san-pham/${encodeURIComponent(p.slug)}`,
              lastmod: p.updated_at?.slice(0, 10),
              priority: "0.9",
              freq: "weekly",
            });
          }
        } catch {
          // fallback to static urls if DB unavailable
        }
      }
      const xmlEntries = [...staticUrls, ...dynamicUrls]
        .map(
          (u) =>
            `  <url>\n    <loc>${u.loc}</loc>\n${u.lastmod ? `    <lastmod>${u.lastmod}</lastmod>\n` : ""}    <changefreq>${u.freq}</changefreq>\n    <priority>${u.priority}</priority>\n  </url>`,
        )
        .join("\n");
      return new Response(
        `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${xmlEntries}\n</urlset>`,
        { headers: { "content-type": "application/xml; charset=utf-8", "cache-control": "public, max-age=3600" } },
      );
    }

    if (!url.pathname.startsWith("/api/")) {
      if (!env.ASSETS) {
        return new Response("Not Found", { status: 404 });
      }
      let res = await env.ASSETS.fetch(request);
      if (res.status === 404 && !url.pathname.includes(".")) {
        res = await env.ASSETS.fetch(new Request(new URL("/", request.url), request));
      }
      return res;
    }

    try {
      return await handleApi(request, env, url);
    } catch (err) {
      if (err instanceof HttpError) {
        return json({ error: err.message, details: err.details }, err.status);
      }
      console.error("[lamlable-worker]", err);
      return json({ error: err?.message || "Lỗi hệ thống" }, 500);
    }
  },
};
