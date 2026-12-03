import { hashPassword } from "./auth.js";
import { ALL_PERMISSIONS } from "./rbac.js";

let seededPromise = null;

export async function ensureSeeded(db, env = {}) {
  if (!db) return;
  if (!seededPromise) {
    seededPromise = runSeed(db, env).catch((err) => {
      seededPromise = null;
      throw err;
    });
  }
  await seededPromise;
}

export function resetSeedCache() {
  seededPromise = null;
}

async function runSeed(db, env) {
  // 1. Seed permissions
  for (const perm of ALL_PERMISSIONS) {
    await db
      .prepare(
        `INSERT OR IGNORE INTO permissions (id, code, module, name, description)
         VALUES (?, ?, ?, ?, ?)`,
      )
      .bind(crypto.randomUUID(), perm.code, perm.module, perm.name, perm.name)
      .run();
  }

  // 2. Seed default roles
  const defaultRoles = [
    { code: "super_admin", name: "Super Admin", description: "Toàn quyền quản trị hệ thống", isSystem: 1 },
    { code: "manager", name: "Quản lý", description: "Quản lý sản phẩm, đơn hàng, khách hàng và AI", isSystem: 1 },
    { code: "sales", name: "Nhân viên tư vấn", description: "Tiếp nhận tư vấn, xử lý đơn hàng được phân công", isSystem: 0 },
    { code: "production", name: "Nhân viên sản xuất", description: "Xem và cập nhật tiến độ sản xuất đơn hàng", isSystem: 0 },
  ];

  for (const r of defaultRoles) {
    await db
      .prepare(
        `INSERT OR IGNORE INTO roles (id, code, name, description, is_system)
         VALUES (?, ?, ?, ?, ?)`,
      )
      .bind(crypto.randomUUID(), r.code, r.name, r.description, r.isSystem)
      .run();
  }

  // Assign permissions to default roles if role_permissions is empty
  const rpCount = await db.prepare("SELECT COUNT(*) AS cnt FROM role_permissions").first();
  if ((rpCount?.cnt || 0) === 0) {
    const { results: perms } = await db.prepare("SELECT id, code FROM permissions").all();
    const { results: roles } = await db.prepare("SELECT id, code FROM roles").all();
    const permByCode = Object.fromEntries((perms || []).map((p) => [p.code, p.id]));
    const roleByCode = Object.fromEntries((roles || []).map((r) => [r.code, r.id]));

    const roleMap = {
      super_admin: ALL_PERMISSIONS.map((p) => p.code),
      manager: [
        "products.view", "products.create", "products.update", "products.delete", "products.toggle_visibility",
        "categories.view", "categories.manage",
        "orders.view", "orders.create", "orders.update", "orders.assign", "orders.export",
        "customers.view", "customers.update", "customers.export",
        "settings.view", "settings.update",
        "ai.view", "ai.manage", "ai.knowledge.manage",
        "files.view",
      ],
      sales: [
        "products.view", "categories.view",
        "orders.view", "orders.create", "orders.update",
        "customers.view", "customers.update",
        "ai.view", "ai.manage",
        "files.view",
      ],
      production: ["products.view", "orders.view", "orders.update", "files.view"],
    };

    for (const [roleCode, codes] of Object.entries(roleMap)) {
      const roleId = roleByCode[roleCode];
      if (!roleId) continue;
      for (const code of codes) {
        const permId = permByCode[code];
        if (!permId) continue;
        await db
          .prepare("INSERT OR IGNORE INTO role_permissions (role_id, permission_id) VALUES (?, ?)")
          .bind(roleId, permId)
          .run();
      }
    }
  }

  // 3. Seed Super Admin if none exists
  const adminCheck = await db.prepare("SELECT id FROM users WHERE is_super_admin = 1 LIMIT 1").first();
  if (!adminCheck) {
    const adminId = crypto.randomUUID();
    const defaultPwd = env?.ADMIN_DEFAULT_PASSWORD || "Lamlable@2026";
    const passwordHash = await hashPassword(defaultPwd);
    await db
      .prepare(
        `INSERT INTO users (id, username, email, phone, full_name, password_hash, is_super_admin, is_active, data_scope, must_change_password)
         VALUES (?, ?, ?, ?, ?, ?, 1, 1, 'all', 0)`,
      )
      .bind(adminId, "admin", "admin@lamlable.vn", "0900000000", "Super Admin Lamlable", passwordHash)
      .run();

    const superRole = await db.prepare("SELECT id FROM roles WHERE code = 'super_admin' LIMIT 1").first();
    if (superRole) {
      await db
        .prepare("INSERT OR IGNORE INTO user_roles (user_id, role_id) VALUES (?, ?)")
        .bind(adminId, superRole.id)
        .run();
    }
  }

  // 4. Seed System Settings if empty
  const settingsCount = await db.prepare("SELECT COUNT(*) AS cnt FROM system_settings").first();
  if ((settingsCount?.cnt || 0) === 0) {
    const defaults = {
      brand_name: "Lamlable",
      brand_tagline: "In tem mác chuyên nghiệp — Uy tín toàn quốc",
      logo_url: "/lamlable-logo.jpg",
      cover_url: "/lamlable-cover.jpg",
      hotline: "0901 234 567",
      zalo_url: "https://zalo.me/0901234567",
      contact_email: "lienhe@lamlable.vn",
      company_address: "120 Đường số 7, KCN Tân Bình, TP. Hồ Chí Minh",
      working_hours: "Thứ 2 - Thứ 7: 08:00 - 17:30",
      hero_title: "Giải pháp In Tem Mác & Nhãn Dán Chuyên Nghiệp",
      hero_subtitle: "Thiết kế theo yêu cầu — In sắc nét trên mọi chất liệu — Giao hàng nhanh toàn quốc từ số lượng ít đến sản xuất công nghiệp.",
      about_title: "Năng lực sản xuất & Công nghệ in hiện đại",
      about_description: "Lamlable đầu tư hệ thống máy in Offset, Flexo cuộn, In kỹ thuật số và bế CNC tự động, đáp ứng chuẩn màu thương hiệu, độ bám dính cao và tiến độ gấp.",
      capabilities_json: JSON.stringify([
        { title: "In sắc nét chuẩn màu", desc: "Công nghệ Offset, Flexo & Digital độ phân giải cao, mực bám bền." },
        { title: "Đa dạng chất liệu", desc: "Decal giấy, decal nhựa PVC/PP chống nước, xi bạc, tem vỡ, kraft, vải satin." },
        { title: "Gia công hoàn thiện", desc: "Cán màng mờ/bóng, ép kim, phủ UV định hình, bế demi mọi hình dáng." },
        { title: "Hỗ trợ thiết kế & mẫu thử", desc: "Kiểm tra file miễn phí, tư vấn chất liệu phù hợp môi trường sử dụng." },
      ]),
      services_json: JSON.stringify([
        { title: "In tem nhãn cuộn công nghiệp", desc: "Phù hợp máy dán nhãn tự động cho thực phẩm, mỹ phẩm, dược phẩm." },
        { title: "In tem bảo hành & chống giả", desc: "Tem vỡ giòn, tem hologram 7 màu, tem QR Code truy xuất nguồn gốc." },
        { title: "In nhãn mác & thẻ treo thời trang", desc: "Hangtag giấy mỹ thuật, nhãn dệt, satin, tem size chuẩn xuất khẩu." },
        { title: "Thiết kế & gia công theo yêu cầu", desc: "Nhận file AI/PDF/PSD hoặc hỗ trợ lên layout nhanh trong ngày." },
      ]),
      process_steps_json: JSON.stringify([
        { step: "01", title: "Tiếp nhận yêu cầu", desc: "Chọn sản phẩm hoặc gửi file thiết kế, kích thước và số lượng dự kiến." },
        { step: "02", title: "Tư vấn & Báo giá", desc: "Chuyên viên đề xuất chất liệu tối ưu và gửi báo giá chi tiết." },
        { step: "03", title: "Duyệt mẫu & In ấn", desc: "Kiểm tra file chuẩn in, sản xuất trên dây chuyền hiện đại." },
        { step: "04", title: "Kiểm tra & Giao hàng", desc: "Đóng gói cẩn thận, giao tận nơi đúng tiến độ cam kết." },
      ]),
      footer_note: "© 2026 Lamlable. Hệ thống in ấn tem mác chuyên nghiệp.",
    };
    for (const [k, v] of Object.entries(defaults)) {
      await db.prepare("INSERT OR IGNORE INTO system_settings (key, value) VALUES (?, ?)").bind(k, v).run();
    }
  }

  // 5. Seed Banner if empty
  const bannerCount = await db.prepare("SELECT COUNT(*) AS cnt FROM banners").first();
  if ((bannerCount?.cnt || 0) === 0) {
    await db
      .prepare(
        `INSERT INTO banners (id, title, subtitle, image_url, cta_label, cta_link, sort_order, is_active)
         VALUES (?, ?, ?, ?, ?, ?, 1, 1)`,
      )
      .bind(
        crypto.randomUUID(),
        "Dịch vụ In Tem Mác Uy Tín Toàn Quốc",
        "In tem nhãn decal, tem bảo hành, tem QR Code, nhãn mác quần áo theo yêu cầu.",
        "/lamlable-cover.jpg",
        "Đặt in ngay",
        "/dat-hang",
      )
      .run();
  }

  // 6. Seed Categories & Sample Products if empty
  const catCount = await db.prepare("SELECT COUNT(*) AS cnt FROM categories").first();
  if ((catCount?.cnt || 0) === 0) {
    const categories = [
      { name: "Tem nhãn sản phẩm", slug: "tem-nhan-san-pham", desc: "Tem nhãn dán chai lọ, bao bì thực phẩm, mỹ phẩm, đồ uống." },
      { name: "Tem decal", slug: "tem-decal", desc: "Decal giấy, decal nhựa PVC chống nước, decal trong, decal kraft." },
      { name: "Tem bảo hành", slug: "tem-bao-hanh", desc: "Tem vỡ giòn tự hủy khi bóc, bảo vệ linh kiện điện tử & thiết bị." },
      { name: "Tem chống giả", slug: "tem-chong-gia", desc: "Tem hologram 7 màu, tem phủ cào xác thực chính hãng." },
      { name: "Tem QR Code", slug: "tem-qr-code", desc: "Tem biến đổi dữ liệu QR Code truy xuất nguồn gốc và bảo hành điện tử." },
      { name: "Tem mã vạch", slug: "tem-ma-vach", desc: "Tem cuộn mã vạch EAN-13, Code 128 cho kho vận và bán lẻ." },
      { name: "Nhãn mác quần áo", slug: "nhan-mac-quan-ao", desc: "Mác dệt, mác in satin, cotton cho thương hiệu thời trang." },
      { name: "Thẻ treo sản phẩm", slug: "the-treo-san-pham", desc: "Hangtag giấy Couche, Ivory, Kraft bế hình & đục lỗ." },
      { name: "Tem niêm phong", slug: "tem-niem-phong", desc: "Tem niêm phong hộp, chai lọ, chống tráo đổi hàng hóa." },
    ];

    const catIds = {};
    for (let i = 0; i < categories.length; i++) {
      const id = crypto.randomUUID();
      catIds[categories[i].slug] = id;
      await db
        .prepare(
          `INSERT INTO categories (id, name, slug, description, sort_order, is_active)
           VALUES (?, ?, ?, ?, ?, 1)`,
        )
        .bind(id, categories[i].name, categories[i].slug, categories[i].desc, i + 1)
        .run();
    }

    const sampleProducts = [
      {
        cat: "tem-nhan-san-pham",
        name: "Tem nhãn Decal nhựa PVC chống nước",
        slug: "tem-nhan-decal-nhua-pvc-chong-nuoc",
        short: "Chống thấm nước tuyệt đối, bám dính chắc trên chai lọ lạnh, mỹ phẩm và thực phẩm.",
        desc: "Tem nhãn Decal nhựa PVC cao cấp có khả năng kháng nước, kháng dầu nhẹ và chịu nhiệt độ tủ mát/tủ đông. Phù hợp cho thương hiệu đồ uống, mỹ phẩm, hóa mỹ phẩm cần độ bền đẹp lâu dài.",
        material: "Decal nhựa PVC trắng sữa / trong suốt",
        dimensions: "Tùy chỉnh theo yêu cầu (từ 20x20mm đến 300x400mm)",
        tech: "In Offset / Flexo cuộn / Kỹ thuật số sắc nét",
        features: "Chống nước 100%, khó xé rách, cán màng bóng hoặc mờ chống trầy",
        apps: "Chai nước ép, hũ mỹ phẩm, hộp thực phẩm đông lạnh, chai dầu gội",
        featured: 1,
        isNew: 1,
      },
      {
        cat: "tem-decal",
        name: "Tem Decal giấy Couche cán màng",
        slug: "tem-decal-giay-couche-can-mang",
        short: "Giải pháp tem nhãn phổ biến, màu sắc tươi sáng, chi phí tối ưu cho bao bì khô.",
        desc: "Decal giấy bề mặt láng mịn cho chất lượng in sắc nét, kết hợp lớp cán màng bóng hoặc mờ giúp tăng tính thẩm mỹ và chống ẩm bề mặt.",
        material: "Decal giấy Fasson / Amazon đế vàng hoặc trắng",
        dimensions: "Cắt bế mọi hình dáng (tròn, elip, chữ nhật, bo góc)",
        tech: "In Offset công nghiệp / In nhanh KTS",
        features: "Bám mực tốt, giá thành tiết kiệm, gia công nhanh",
        apps: "Hộp bánh kẹo, túi cà phê, hộp quà tặng, nhãn phụ hàng hóa",
        featured: 1,
        isNew: 0,
      },
      {
        cat: "tem-bao-hanh",
        name: "Tem bảo hành bể giòn (Tem vỡ)",
        slug: "tem-bao-hanh-be-gion-tem-vo",
        short: "Tự vỡ vụn khi có tác động bóc gỡ, chống tái sử dụng hiệu quả.",
        desc: "Tem vỡ chuyên dụng dùng để niêm phong ốc vít, linh kiện điện tử, điện thoại, laptop và thiết bị gia dụng. Keo bám cực chắc sau 24 giờ dán.",
        material: "Decal vỡ giòn / Decal vỡ dai",
        dimensions: "10x20mm, 15x30mm, tròn Ø10mm hoặc theo yêu cầu",
        tech: "In Offset siêu nét chống nhòe chữ nhỏ",
        features: "Rách vỡ ngay khi bóc, in được số nhảy hoặc ngày tháng bảo hành",
        apps: "Linh kiện máy tính, điện thoại, mỹ phẩm, thiết bị y tế",
        featured: 1,
        isNew: 1,
      },
      {
        cat: "tem-qr-code",
        name: "Tem QR Code biến đổi dữ liệu",
        slug: "tem-qr-code-bien-doi-du-lieu",
        short: "Mỗi tem mang một mã QR duy nhất phục vụ truy xuất nguồn gốc và chống giả.",
        desc: "Hỗ trợ in dữ liệu biến đổi hàng loạt từ file Excel/CSV với độ tương phản cao, đảm bảo mọi smartphone đều quét nhanh trong 0.5 giây.",
        material: "Decal PVC, Decal vỡ, hoặc Xi bạc",
        dimensions: "15x15mm, 20x20mm, 25x35mm",
        tech: "In biến đổi kỹ thuật số độ phân giải 1200 DPI",
        features: "Không trùng lặp mã, tùy chọn phủ cào mã PIN xác thực",
        apps: "Truy xuất nông sản, kích hoạt bảo hành điện tử, quản lý tài sản",
        featured: 1,
        isNew: 1,
      },
      {
        cat: "nhan-mac-quan-ao",
        name: "Thẻ treo quần áo (Hangtag) giấy Ivory / Kraft",
        slug: "the-treo-quan-ao-hangtag-ivory-kraft",
        short: "Định lượng giấy dày dặn 300-400gsm, tạo điểm nhấn sang trọng cho sản phẩm thời trang.",
        desc: "Hangtag được in trên giấy Ivory, Couche hoặc Kraft nâu cổ điển, hỗ trợ đục lỗ 3-5mm, bo góc, ép kim logo hoặc dập nổi theo nhận diện thương hiệu.",
        material: "Giấy Ivory 350gsm / Kraft Nhật 300gsm / Giấy mỹ thuật",
        dimensions: "40x90mm, 50x90mm, 54x90mm hoặc bế khuôn riêng",
        tech: "In Offset 4 màu + Ép kim / Phủ UV",
        features: "Cứng cáp, không cong vênh, sang trọng",
        apps: "Quần áo thời trang, túi xách, phụ kiện, quà tặng handmade",
        featured: 0,
        isNew: 1,
      },
      {
        cat: "tem-niem-phong",
        name: "Tem xi bạc & Tem niêm phong hộp",
        slug: "tem-xi-bac-tem-niem-phong-hop",
        short: "Bề mặt ánh kim sang trọng, chịu nhiệt cao, chống xé rách cho ngành điện – cơ khí.",
        desc: "Tem xi bạc (nhôm) có độ bền vượt trội trong môi trường khắc nghiệt, chịu nhiệt, chống hóa chất nhẹ, thường dùng làm tem thông số máy móc và niêm phong.",
        material: "Decal xi bạc mờ / bóng",
        dimensions: "Theo kích thước thiết bị hoặc hộp sản phẩm",
        tech: "In Ribbon Resin / Flexo / KTS",
        features: "Không rách, chịu nhiệt tốt, bám dính cao trên kim loại & nhựa nhám",
        apps: "Máy móc công nghiệp, thiết bị điện tử, hộp sản phẩm cao cấp",
        featured: 0,
        isNew: 0,
      },
    ];

    for (let i = 0; i < sampleProducts.length; i++) {
      const p = sampleProducts[i];
      await db
        .prepare(
          `INSERT INTO products (
            id, category_id, name, slug, short_description, description,
            material, dimensions, print_technology, features, applications,
            price_display, thumbnail_url, is_featured, is_new, is_visible, sort_order
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'Liên hệ báo giá', ?, ?, ?, 1, ?)`,
        )
        .bind(
          crypto.randomUUID(),
          catIds[p.cat] || null,
          p.name,
          p.slug,
          p.short,
          p.desc,
          p.material,
          p.dimensions,
          p.tech,
          p.features,
          p.apps,
          "/lamlable-cover.jpg",
          p.featured,
          p.isNew,
          i + 1,
        )
        .run();
    }
  }

  // 7. Seed AI Settings & Initial Knowledge Base if empty
  const aiCount = await db.prepare("SELECT COUNT(*) AS cnt FROM ai_settings").first();
  if ((aiCount?.cnt || 0) === 0) {
    const aiDefaults = {
      ai_enabled: "true",
      assistant_name: "Trợ lý tư vấn Lamlable",
      welcome_message: "Xin chào! Em là trợ lý AI của Lamlable. Anh/chị cần tư vấn chất liệu tem, kích thước, hay đặt in mẫu nào ạ?",
      system_prompt:
        "Bạn là chuyên viên tư vấn in ấn tem mác của Lamlable. Luôn trả lời lịch sự, ngắn gọn, chính xác bằng tiếng Việt. Chỉ tư vấn dựa trên dữ liệu công ty và danh mục sản phẩm được cung cấp. Tuyệt đối KHÔNG tự bịa giá tiền, thông số kỹ thuật hoặc cam kết thời gian nếu không có trong dữ liệu; khi thiếu thông tin hãy đề nghị khách để lại số điện thoại hoặc bấm 'Chuyển nhân viên tư vấn'.",
      llm_provider: "openai_compatible",
      llm_model: "gpt-4o-mini",
      llm_endpoint: "https://api.openai.com/v1/chat/completions",
      llm_api_key: "",
    };
    for (const [k, v] of Object.entries(aiDefaults)) {
      await db.prepare("INSERT OR IGNORE INTO ai_settings (key, value) VALUES (?, ?)").bind(k, v).run();
    }
  }

  const kbCount = await db.prepare("SELECT COUNT(*) AS cnt FROM ai_knowledge_sources").first();
  if ((kbCount?.cnt || 0) === 0) {
    const kbItems = [
      {
        title: "Hướng dẫn chọn chất liệu tem nhãn",
        type: "faq",
        content:
          "Decal giấy Couche phù hợp sản phẩm khô (hộp bánh, túi cà phê, hộp giấy) với chi phí tiết kiệm. Decal nhựa PVC chống nước 100%, không rách, phù hợp chai lọ lạnh, mỹ phẩm, thực phẩm đông lạnh. Decal xi bạc chịu nhiệt tốt cho thiết bị điện tử, cơ khí. Tem vỡ dùng để niêm phong bảo hành.",
      },
      {
        title: "Định dạng file thiết kế nhận in",
        type: "faq",
        content:
          "Lamlable nhận file thiết kế định dạng AI, PDF, PSD, SVG, PNG, JPG, WEBP độ phân giải từ 300 DPI. Nếu khách hàng chưa có file thiết kế hoàn chỉnh, có thể gửi ảnh mẫu hoặc mô tả ý tưởng để nhân viên kỹ thuật hỗ trợ kiểm tra và lên layout.",
      },
      {
        title: "Chính sách báo giá",
        type: "faq",
        content:
          "Giá in tem nhãn phụ thuộc vào chất liệu, kích thước, số lượng và quy cách gia công (cán màng, ép kim, bế hình, cuộn hay tờ). Quý khách vui lòng gửi thông số hoặc bấm Đặt hàng / Yêu cầu tư vấn để nhận báo giá chính xác từ nhân viên.",
      },
    ];
    for (const item of kbItems) {
      const sourceId = crypto.randomUUID();
      await db
        .prepare(
          `INSERT INTO ai_knowledge_sources (id, title, source_type, content, is_active)
           VALUES (?, ?, ?, ?, 1)`,
        )
        .bind(sourceId, item.title, item.type, item.content)
        .run();
      await db
        .prepare(
          `INSERT INTO ai_knowledge_chunks (id, source_id, chunk_index, chunk_text, keywords)
           VALUES (?, ?, 0, ?, ?)`,
        )
        .bind(crypto.randomUUID(), sourceId, `${item.title}: ${item.content}`, item.title.toLowerCase())
        .run();
    }
  }

  // 8. Seed Notification Settings if empty
  const notifCount = await db.prepare("SELECT COUNT(*) AS cnt FROM notification_settings").first();
  if ((notifCount?.cnt || 0) === 0) {
    const notifDefaults = {
      email_enabled: "false",
      notification_emails: "",
      from_email: "Lamlable <onboarding@resend.dev>",
      email_provider: "resend",
      resend_api_key: "",
    };
    for (const [k, v] of Object.entries(notifDefaults)) {
      await db.prepare("INSERT OR IGNORE INTO notification_settings (key, value) VALUES (?, ?)").bind(k, v).run();
    }
  }

  // 9. Seed Default Support Consultants if empty
  const scCount = await db.prepare("SELECT COUNT(*) AS cnt FROM support_contacts").first().catch(() => ({ cnt: 1 }));
  if ((scCount?.cnt || 0) === 0) {
    const defaultContacts = [
      {
        name: "Tư vấn viên 1",
        role: "Chuyên viên tư vấn chất liệu & báo giá",
        phone: "0901234567",
        zalo: "https://zalo.me/0901234567",
        mess: "https://m.me/Vertx.Consequences",
      },
      {
        name: "Kỹ thuật viên thiết kế",
        role: "Hỗ trợ kiểm tra file in AI / PDF / PSD",
        phone: "0901234568",
        zalo: "https://zalo.me/0901234568",
        mess: "https://m.me/Vertx.Consequences",
      },
    ];
    for (let i = 0; i < defaultContacts.length; i++) {
      const c = defaultContacts[i];
      await db
        .prepare(
          `INSERT INTO support_contacts (id, name, role_title, phone, zalo_url, messenger_url, sort_order, is_active)
           VALUES (?, ?, ?, ?, ?, ?, ?, 1)`,
        )
        .bind(crypto.randomUUID(), c.name, c.role, c.phone, c.zalo, c.mess, i + 1)
        .run();
    }
  }
}
