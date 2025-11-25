import express from "express";
import path from "path";
import cors from "cors";
import dotenv from "dotenv";
import fetch from "node-fetch";
import { fileURLToPath } from "url";
import { Product, Order, Op } from "./db/models.js";

dotenv.config();

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const app = express();
const PORT = process.env.PORT || 3000;

// =============================================
//               GLOBAL SETTINGS
// =============================================
app.use(
  cors({
    origin: "*",
    methods: "GET,POST",
  })
);

app.use(
  express.json({
    limit: "10mb",
  })
);

// Web mini app frontend
app.use(express.static(path.join(__dirname, "web")));

// Images (local uploads)
app.use(
  "/uploads",
  express.static(path.join(__dirname, "uploads"), {
    maxAge: "7d",
    etag: true,
    cacheControl: true,
    setHeaders: (res) => {
      res.setHeader("Content-Type", "image/jpeg");
      res.setHeader("Access-Control-Allow-Origin", "*");
    },
  })
);

// =============================================
//      TELEGRAM BOTGA YUBORISH FUNKSIYASI
// =============================================
const BOT_TOKEN = process.env.BOT_TOKEN?.trim();
const ADMIN_ID = process.env.ADMIN_ID?.trim();

async function sendToAdmin(order) {
  if (!BOT_TOKEN || !ADMIN_ID) return;

  try {
    const u = order.user_data;
    const tg = u.telegram || {};

    const userTitle = tg.username
      ? `@${tg.username}`
      : u.name || tg.first_name || "Mijoz";

    const items = order.items
      .map((i) => `• <b>${i.name}</b> — ${i.quantity} dona`)
      .join("\n");

    const text = `
<b>🆕 YANGI BUYURTMA #${order.id}</b>

<b>Mijoz:</b> ${u.name}
<b>Manzil:</b> ${u.address}
<b>Telefon:</b> <code>${u.phone}</code>

<b>Telegram:</b> ${userTitle}
<b>ID:</b> <code>${tg.id || "0"}</code>

<b>Mahsulotlar:</b>
${items}

<i>${new Date().toLocaleString("uz-UZ", {
      timeZone: "Asia/Tashkent",
    })}</i>
`.trim();

    await fetch(
      `https://api.telegram.org/bot${BOT_TOKEN}/sendMessage`,
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          chat_id: ADMIN_ID,
          text,
          parse_mode: "HTML",
          disable_web_page_preview: true,
        }),
      }
    );
  } catch (err) {
    console.error("ADMINGA YUBORISH XATOSI:", err);
  }
}

// =============================================
//                BUYURTMA API
// =============================================
app.post("/api/order", async (req, res) => {
  const { cart, user } = req.body;

  if (!cart?.length || !user?.name || !user?.address || !user?.phone) {
    return res.status(400).json({ error: "Ma'lumotlar to‘liq emas" });
  }

  try {
    // 1) Stock verification
    for (const item of cart) {
      const p = await Product.findByPk(item.id);
      if (!p || p.stock < item.quantity) {
        return res.status(400).json({
          error: `${item.name} uchun yetarli mahsulot yo‘q`,
        });
      }
    }

    // 2) Stock decrement
    for (const item of cart) {
      await Product.decrement("stock", {
        by: item.quantity,
        where: { id: item.id },
      });
    }

    // 3) Telegram fallback
    let tg = user.telegram || {};
    if (!tg.id) tg.id = 0;

    // 4) Create order
    const order = await Order.create({
      user_data: {
        ...user,
        telegram: tg,
      },
      items: cart.map((i) => ({
        id: i.id,
        name: i.name,
        quantity: i.quantity,
      })),
    });

    // 5) Notify admin
    await sendToAdmin(order);

    res.json({
      success: true,
      message: "Buyurtma qabul qilindi!",
      orderId: order.id,
    });
  } catch (err) {
    console.error("ORDER ERROR:", err);
    res.status(500).json({ error: "Server xatosi" });
  }
});

// =============================================
//           MAHSULOTLAR API (PREMIUM)
// =============================================
app.get("/api/products", async (req, res) => {
  try {
    const page = parseInt(req.query.page || "1");
    const limit = parseInt(req.query.limit || "20");

    const search = req.query.search?.trim() || "";
    const category = req.query.category?.trim() || "all";

    const offset = (page - 1) * limit;

    // 🔥 FILTER — SENIOR LEVEL
    const where = {
      stock: { [Op.gt]: 0 },
    };

    if (search) {
      where.name = { [Op.iLike]: `%${search}%` };
    }

    if (category !== "all") {
      where.category = category;
    }

    const { count, rows } = await Product.findAndCountAll({
      where,
      attributes: ["id", "name", "image", "stock", "is_top", "category"],
      order: [
        ["is_top", "DESC"],
        ["id", "DESC"],
      ],
      limit,
      offset,
    });

    const baseUrl = `${req.protocol}://${req.get("host")}`;

    const products = rows.map((p) => ({
      ...p.dataValues,
      image: p.image
        ? `${baseUrl}${p.image.startsWith("/") ? p.image : "/" + p.image}`
        : null,
    }));

    res.json({
      products,
      pagination: {
        total: count,
        limit,
        page,
        pages: Math.ceil(count / limit),
        hasMore: offset + rows.length < count,
      },
    });
  } catch (err) {
    console.error("PRODUCT API ERROR:", err);
    res.status(500).json({ error: "Server xatosi" });
  }
});

// =============================================
//      FRONTEND ROUTING (SPA)
// =============================================
app.get("*", (req, res) => {
  res.sendFile(path.join(__dirname, "web", "index.html"));
});

// =============================================
//               START SERVER
// =============================================
app.listen(PORT, () => {
  console.log(`🚀 Server ishlayapti → http://localhost:${PORT}`);
});
