// bot.js – Premium, senior-level, category-support, bulk-create, edit, excel
// Node ESM format

import { Telegraf } from 'telegraf';
import express from 'express';
import dotenv from 'dotenv';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import ExcelJS from 'exceljs';

import { Product, Order, sequelize } from './db/models.js';

dotenv.config();

// ======================= PATH / CONFIG ==========================
const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const BOT_TOKEN = process.env.BOT_TOKEN;
const ADMIN_ID = parseInt(process.env.ADMIN_ID || '0', 10);
const WEB_APP_URL = process.env.WEB_APP_URL || '';

if (!BOT_TOKEN) {
  console.error('❌ BOT_TOKEN .env faylida ko‘rsatilmagan!');
  process.exit(1);
}

const bot = new Telegraf(BOT_TOKEN);

// Kategoriyalar (mini app va DB uchun yagona manba)
const CATEGORIES = ['Erkak', 'Ayol', 'Unisex', 'Flakon'];

// ======================= ADMIN STATE ============================
// Har bir admin uchun dialog state (create/edit flow)
const adminState = new Map(); // key: userId → { ... }

const getState = (ctx) => adminState.get(ctx.from.id) || null;

const setState = (ctx, patch) => {
  const prev = getState(ctx) || {};
  const next = { ...prev, ...patch };
  adminState.set(ctx.from.id, next);
  return next;
};

const clearState = (ctx) => {
  adminState.delete(ctx.from.id);
};

// ======================= HELPERS ================================

const isAdmin = (ctx) => ctx.from && ctx.from.id === ADMIN_ID;

// Katta matnlarni bo‘lib yuborish
async function replyInChunks(ctx, text, extra = {}) {
  const CHUNK_SIZE = 3500;
  for (let i = 0; i < text.length; i += CHUNK_SIZE) {
    const chunk = text.slice(i, i + CHUNK_SIZE);
    await ctx.reply(chunk, extra);
  }
}

// Uploads papkasini tekshirish
const UPLOAD_DIR = path.join(__dirname, 'uploads');
if (!fs.existsSync(UPLOAD_DIR)) {
  fs.mkdirSync(UPLOAD_DIR, { recursive: true });
}

// Rasmni Telegramdan yuklab, uploads/ ichiga saqlash
async function savePhotoFromTelegram(ctx, fileId) {
  const file = await ctx.telegram.getFile(fileId);
  const fileUrl = `https://api.telegram.org/file/bot${BOT_TOKEN}/${file.file_path}`;

  const resp = await fetch(fileUrl);
  const buffer = Buffer.from(await resp.arrayBuffer());

  const filename = `${Date.now()}.jpg`;
  const fullPath = path.join(UPLOAD_DIR, filename);
  fs.writeFileSync(fullPath, buffer);

  // Mini app uchun URL (server.js static /uploads dan beriladi)
  return `/uploads/${filename}`;
}

// Kategoriya inline tugmalari
function categoryKeyboard(prefix) {
  return {
    inline_keyboard: CATEGORIES.map((c) => [
      { text: c, callback_data: `${prefix}:${c}` },
    ]),
  };
}

// TOP/oddiy inline tugmalari
function topKeyboard(prefix) {
  return {
    inline_keyboard: [
      [
        { text: 'TOP', callback_data: `${prefix}:yes` },
        { text: 'Oddiy', callback_data: `${prefix}:no` },
      ],
    ],
  };
}

// Bulk tugmalar
const bulkKeyboard = {
  inline_keyboard: [
    [{ text: '➕ Yana mahsulot qo‘shish', callback_data: 'bulk_add_more' }],
    [{ text: '✔ Tugatdim', callback_data: 'bulk_finish' }],
  ],
};

// ======================= /start HANDLER =========================

bot.start(async (ctx) => {
  const admin = isAdmin(ctx);

  if (admin) {
    // ADMIN
    await ctx.reply('Admin paneli:', {
      reply_markup: {
        inline_keyboard: [
          [{ text: '🛍 Do‘konni ochish', web_app: { url: WEB_APP_URL } }],
        ],
      },
    });

    return ctx.reply('Admin buyruqlari:', {
      reply_markup: {
        keyboard: [
          ['/royhat', '/yaratish'],
          ['/tahrirlash', '/ochirish'],
          ['/buyurtmalar', '/excel'],
        ],
        resize_keyboard: true,
      },
    });
  }

  // MIJOZ
  await ctx.reply(
    "Parfumeriya do‘koniga xush kelibsiz! 😊\nDo‘konga o‘tish uchun tugmani bosing.",
    {
      reply_markup: {
        inline_keyboard: [
          [{ text: '🛍 Do‘konni ochish', web_app: { url: WEB_APP_URL } }],
        ],
      },
    }
  );

  return ctx.reply('Pastdagi tugmadan buyurtma tarixingizni ko‘ring 👇', {
    reply_markup: {
      keyboard: [['Buyurtma tarixim']],
      resize_keyboard: true,
    },
  });
});

// ======================= MIJOZ – BUYURTMA TARIXI ================

async function sendUserOrders(ctx) {
  if (isAdmin(ctx)) return;

  const tgId = ctx.from.id?.toString() || null;
  const tgUsername = ctx.from.username || null;
  const fullName = [ctx.from.first_name, ctx.from.last_name]
    .filter(Boolean)
    .join(' ');

  let orders = [];

  // 1) Telegram ID bo‘yicha
  if (tgId) {
    orders = await Order.findAll({
      where: sequelize.where(sequelize.json('user_data.telegram.id'), tgId),
      order: [['created_at', 'DESC']],
    });
  }

  // 2) Username bo‘yicha
  if (!orders.length && tgUsername) {
    orders = await Order.findAll({
      where: sequelize.where(
        sequelize.json('user_data.telegram.username'),
        tgUsername
      ),
      order: [['created_at', 'DESC']],
    });
  }

  // 3) Ism bo‘yicha (fallback)
  if (!orders.length && fullName) {
    orders = await Order.findAll({
      where: sequelize.where(sequelize.json('user_data.name'), fullName),
      order: [['created_at', 'DESC']],
    });
  }

  if (!orders.length) {
    return ctx.reply(
      '📭 Sizda hali buyurtma yo‘q.\n' +
        'Do‘kon tugmasini bosing va buyurtma bering.'
    );
  }

  let msg = '🛒 *Sizning buyurtma tarixingiz:*\n\n';

  for (const [index, o] of orders.entries()) {
    const items = (o.items || [])
      .map((it) => `• ${it.name} × ${it.quantity}`)
      .join('\n');
    const totalQty = (o.items || []).reduce(
      (sum, it) => sum + it.quantity,
      0
    );
    const time = new Date(o.created_at).toLocaleString('uz-UZ', {
      timeZone: 'Asia/Tashkent',
    });

    msg += `*${index + 1}.* 📅 ${time}\n`;
    msg += `📦 Jami: *${totalQty} dona*\n`;
    msg += `${items}\n\n────────────\n\n`;

    if (msg.length > 3500) {
      await ctx.replyWithMarkdown(msg);
      msg = '';
    }
  }

  if (msg) await ctx.replyWithMarkdown(msg);
}

bot.hears('Buyurtma tarixim', sendUserOrders);
bot.hears('/buyurtmalaringiz', sendUserOrders);

// ======================= ADMIN – /buyurtmalar ===================

bot.hears('/buyurtmalar', async (ctx) => {
  if (!isAdmin(ctx)) return ctx.reply('Ruxsat yo‘q');

  const orders = await Order.findAll({
    order: [['created_at', 'DESC']],
  });

  if (!orders.length) return ctx.reply('Buyurtma yo‘q');

  let msg = '📦 *Barcha buyurtmalar:*\n\n';

  for (const o of orders) {
    const u = o.user_data || {};
    const items = (o.items || [])
      .map((i) => `• ${i.name} × ${i.quantity}`)
      .join('\n');

    msg += `#${o.id} | ${u.name || 'Noma’lum'}\n`;
    msg += `📞 ${u.phone || '—'}\n`;
    msg += `📍 ${u.address || '—'}\n`;
    msg += `${items}\n\n`;

    if (msg.length > 3500) {
      await ctx.replyWithMarkdown(msg);
      msg = '';
    }
  }

  if (msg) await ctx.replyWithMarkdown(msg);
});

// ======================= ADMIN – /royhat ========================

bot.hears('/royhat', async (ctx) => {
  if (!isAdmin(ctx)) return;

  const products = await Product.findAll({
    order: [['id', 'ASC']],
  });

  if (!products.length) return ctx.reply('Mahsulot yo‘q.');

  const list = products
    .map(
      (p) =>
        `#${p.id} | ${p.name}\n` +
        `Kategoriya: ${p.category || '—'}\n` +
        `Qoldiq: ${p.stock} dona ${p.is_top ? ' (TOP)' : ''}`
    )
    .join('\n\n');

  await replyInChunks(ctx, `🛍 *Mahsulotlar ro‘yxati:*\n\n${list}`, {
    parse_mode: 'Markdown',
  });
});

// ======================= ADMIN – /yaratish ======================
// Flow:
//   1) /yaratish → kategoriya tanlash (inline)
//   2) rasm
//   3) nom
//   4) stock
//   5) TOP / Oddiy
//   6) bulk qo‘shish yoki tugatish

bot.hears('/yaratish', (ctx) => {
  if (!isAdmin(ctx)) return;

  setState(ctx, {
    mode: 'create',
    step: 'create_choose_category',
    // product draft
    category: null,
    image: null,
    name: null,
    stock: 0,
  });

  ctx.reply(
    "Mahsulot qo‘shishni boshlaymiz.\n\nAvval kategoriya tanlang:",
    {
      reply_markup: categoryKeyboard('create_cat'),
    }
  );
});

// ======================= ADMIN – /tahrirlash ====================
// Flow:
//   1) /tahrirlash → ID
//   2) rasm (yoki /otkaz)
//   3) nom
//   4) stock
//   5) kategoriya (inline)
//   6) TOP / Oddiy (inline, va DB update)

bot.hears('/tahrirlash', (ctx) => {
  if (!isAdmin(ctx)) return;

  setState(ctx, {
    mode: 'edit',
    step: 'edit_id',
  });

  ctx.reply('Tahrirlamoqchi bo‘lgan mahsulot ID sini yuboring:');
});

// ======================= ADMIN – /ochirish ======================

bot.hears('/ochirish', (ctx) => {
  if (!isAdmin(ctx)) return;

  setState(ctx, {
    mode: 'edit',
    step: 'delete_id',
  });

  ctx.reply("O‘chirmoqchi bo‘lgan mahsulot ID sini yuboring:");
});

// ======================= ADMIN – /excel =========================

bot.hears('/excel', async (ctx) => {
  if (!isAdmin(ctx)) return;

  try {
    const orders = await Order.findAll({
      order: [['created_at', 'DESC']],
    });

    if (!orders.length) {
      return ctx.reply('📭 Buyurtmalar mavjud emas');
    }

    // --------- 1) FULL ORDERS REPORT ----------
    const wb1 = new ExcelJS.Workbook();
    const sh1 = wb1.addWorksheet('Buyurtmalar');

    sh1.columns = [
      { header: '№', key: 'no', width: 6 },
      { header: 'Ism', key: 'name', width: 18 },
      { header: 'Telefon', key: 'phone', width: 16 },
      { header: 'Manzil', key: 'address', width: 22 },
      { header: 'Mahsulotlar', key: 'items', width: 50 },
      { header: 'Umumiy soni', key: 'total', width: 14 },
      { header: 'Sana / vaqt', key: 'time', width: 20 },
    ];

    orders.forEach((o, i) => {
      const u = o.user_data || {};
      const items = (o.items || [])
        .map((it) => `${it.name} × ${it.quantity}`)
        .join(', ');
      const total = (o.items || []).reduce(
        (sum, it) => sum + it.quantity,
        0
      );

      sh1.addRow({
        no: i + 1,
        name: u.name || '',
        phone: u.phone || '',
        address: u.address || '',
        items,
        total,
        time: new Date(o.created_at).toLocaleString('uz-UZ', {
          timeZone: 'Asia/Tashkent',
        }),
      });
    });

    const file1 = `Orders_Full_${Date.now()}.xlsx`;
    await wb1.xlsx.writeFile(file1);

    // --------- 2) MONTHLY STATS REPORT ----------
    const wb2 = new ExcelJS.Workbook();

    // Oylik statistika
    const monthlySheet = wb2.addWorksheet('Oylik statistika');
    monthlySheet.columns = [
      { header: 'Oy', key: 'month', width: 14 },
      { header: 'Buyurtmalar soni', key: 'count', width: 18 },
      { header: 'Jami mahsulot', key: 'total', width: 18 },
      { header: 'Eng ko‘p mahsulot', key: 'top', width: 28 },
    ];

    const monthly = {};

    for (const o of orders) {
      const d = new Date(o.created_at);
      const key = `${d.getFullYear()}-${String(
        d.getMonth() + 1
      ).padStart(2, '0')}`;

      if (!monthly[key]) {
        monthly[key] = { count: 0, total: 0, products: {} };
      }
      monthly[key].count++;

      for (const it of o.items || []) {
        monthly[key].total += it.quantity;
        if (!monthly[key].products[it.name]) {
          monthly[key].products[it.name] = 0;
        }
        monthly[key].products[it.name] += it.quantity;
      }
    }

    for (const [month, data] of Object.entries(monthly)) {
      const topProduct =
        Object.entries(data.products).sort((a, b) => b[1] - a[1])[0]?.[0] ||
        '-';

      monthlySheet.addRow({
        month,
        count: data.count,
        total: data.total,
        top: topProduct,
      });
    }

    // TOP mijozlar
    const customerSheet = wb2.addWorksheet('Top mijozlar');
    customerSheet.columns = [
      { header: 'Ism', key: 'name', width: 20 },
      { header: 'Telefon', key: 'phone', width: 18 },
      { header: 'Buyurtmalar soni', key: 'count', width: 18 },
      { header: 'Jami mahsulot', key: 'total', width: 18 },
    ];

    const customers = {};

    for (const o of orders) {
      const u = o.user_data || {};
      const phone = u.phone || "Noma'lum";

      if (!customers[phone]) {
        customers[phone] = {
          name: u.name || '',
          phone,
          count: 0,
          total: 0,
        };
      }

      customers[phone].count++;
      for (const it of o.items || []) {
        customers[phone].total += it.quantity;
      }
    }

    Object.values(customers)
      .sort((a, b) => b.total - a.total)
      .forEach((c) => customerSheet.addRow(c));

    const file2 = `Monthly_Stats_${Date.now()}.xlsx`;
    await wb2.xlsx.writeFile(file2);

    await ctx.replyWithDocument({ source: file1 });
    await ctx.replyWithDocument({ source: file2 });

    fs.unlinkSync(file1);
    fs.unlinkSync(file2);
  } catch (e) {
    console.error(e);
    ctx.reply('❌ Excel yaratishda xatolik!');
  }
});

// ======================= ADMIN – /otkaz =========================
// Edit flowda rasmni o‘tkazib yuborish uchun

bot.hears('/otkaz', (ctx) => {
  if (!isAdmin(ctx)) return;

  const s = getState(ctx);
  if (!s || s.step !== 'edit_photo') return;

  setState(ctx, { step: 'edit_name' });
  ctx.reply('Rasm o‘zgartirilmaydi. Yangi nomni yuboring:');
});

// ======================= FOTO HANDLER ===========================

bot.on('photo', async (ctx) => {
  if (!isAdmin(ctx)) return;
  const s = getState(ctx);
  if (!s) return;

  const step = s.step;
  if (!['create_photo', 'edit_photo'].includes(step)) return;

  try {
    const photo = ctx.message.photo.at(-1);
    const imageUrl = await savePhotoFromTelegram(ctx, photo.file_id);

    if (step === 'create_photo') {
      setState(ctx, { image: imageUrl, step: 'create_name' });
      return ctx.reply('Rasm qabul qilindi ✅\nEndi mahsulot nomini yuboring:');
    }

    if (step === 'edit_photo') {
      setState(ctx, { image: imageUrl, step: 'edit_name' });
      return ctx.reply(
        'Rasm yangilandi ✅\nEndi yangi mahsulot nomini yuboring:'
      );
    }
  } catch (err) {
    console.error('Rasm saqlash xatosi:', err);
    ctx.reply('❌ Rasmni saqlashda xato yuz berdi. Qayta urinib ko‘ring.');
  }
});

// ======================= TEXT BOSQICHLAR ========================

bot.on('text', async (ctx) => {
  if (!isAdmin(ctx)) return;

  const s = getState(ctx);
  if (!s) return; // Dialog yo‘q – boshqa komandalar ishlasin

  const text = ctx.message.text.trim();
  const step = s.step;

  // ------ DELETE FLOW ------
  if (step === 'delete_id') {
    const id = parseInt(text, 10);
    if (Number.isNaN(id)) return ctx.reply('ID noto‘g‘ri.');

    const product = await Product.findByPk(id);
    if (!product) return ctx.reply('Bunday ID topilmadi.');

    await product.destroy();
    clearState(ctx);
    return ctx.reply(`Mahsulot #${id} o‘chirildi ✅`);
  }

  // ------ EDIT ID FLOW ------
  if (step === 'edit_id') {
    const id = parseInt(text, 10);
    if (Number.isNaN(id)) return ctx.reply('ID noto‘g‘ri.');

    const product = await Product.findByPk(id);
    if (!product) return ctx.reply('Bunday ID topilmadi.');

    setState(ctx, {
      mode: 'edit',
      step: 'edit_photo',
      productId: product.id,
      image: product.image || null,
      name: product.name,
      stock: product.stock,
      category: product.category || 'other',
    });

    return ctx.reply(
      `#${product.id} | ${product.name}\nKategoriya: ${
        product.category || '—'
      }\n\nYangi rasm yuboring (yoki /otkaz deb yozib o‘tkazib yuboring).`
    );
  }

  // ------ NOM (CREATE / EDIT) ------
  if (step === 'create_name' || step === 'edit_name') {
    if (!text) return ctx.reply('Nom bo‘sh bo‘lmasin.');

    setState(ctx, {
      name: text,
      step: step === 'create_name' ? 'create_stock' : 'edit_stock',
    });

    return ctx.reply('Qoldiq sonini yuboring (masalan: 10):');
  }

  // ------ STOCK (CREATE / EDIT) ------
  if (step === 'create_stock' || step === 'edit_stock') {
    const stock = parseInt(text, 10);
    if (Number.isNaN(stock) || stock < 0) {
      return ctx.reply('Son kiriting (0 yoki undan yuqori).');
    }

    if (step === 'create_stock') {
      // Create flow → keyingi step: TOP
      setState(ctx, {
        stock,
        step: 'create_top',
      });

      return ctx.reply('TOP mahsulotmi?', {
        reply_markup: topKeyboard('create_top'),
      });
    }

    // Edit flow → stock o‘zgardi, endi kategoriya tanlash
    setState(ctx, {
      stock,
      step: 'edit_choose_category',
    });

    return ctx.reply('Yangi kategoriya tanlang:', {
      reply_markup: categoryKeyboard('edit_cat'),
    });
  }

  // Agar shu yerga kelsa, lekin step mos bo‘lmasa – hech narsa qilmaymiz
});

// ======================= CALLBACK QUERY =========================

bot.on('callback_query', async (ctx) => {
  if (!isAdmin(ctx)) {
    return ctx.answerCbQuery();
  }

  const s = getState(ctx);
  const data = ctx.callbackQuery.data;

  // ---------- BULK CREATE FLOW ----------
  if (data === 'bulk_add_more') {
    if (!s || s.mode !== 'create') {
      await ctx.answerCbQuery('Holat topilmadi');
      return;
    }

    setState(ctx, {
      mode: 'create',
      step: 'create_choose_category',
      category: null,
      image: null,
      name: null,
      stock: 0,
    });

    await ctx.answerCbQuery();
    return ctx.reply('Keyingi mahsulot kategoriyasini tanlang:', {
      reply_markup: categoryKeyboard('create_cat'),
    });
  }

  if (data === 'bulk_finish') {
    clearState(ctx);
    await ctx.answerCbQuery('Yakunlandi');
    return ctx.reply('Mahsulotlar qo‘shish jarayoni tugadi ✅');
  }

  // ---------- KATEGORIYA TANLASH (CREATE / EDIT) ----------
  if (data.startsWith('create_cat:') || data.startsWith('edit_cat:')) {
    if (!s) {
      await ctx.answerCbQuery('Holat topilmadi');
      return;
    }

    const [prefix, category] = data.split(':');
    if (!CATEGORIES.includes(category)) {
      await ctx.answerCbQuery('Noto‘g‘ri kategoriya');
      return;
    }

    // CREATE flow
    if (prefix === 'create_cat') {
      setState(ctx, {
        category,
        step: 'create_photo',
      });

      await ctx.answerCbQuery(`${category} tanlandi`);
      return ctx.reply('Kategoriya saqlandi ✅\nEndi mahsulot rasmini yuboring:');
    }

    // EDIT flow
    if (prefix === 'edit_cat') {
      setState(ctx, {
        category,
        step: 'edit_top',
      });

      await ctx.answerCbQuery(`${category} tanlandi`);
      return ctx.reply('TOP mahsulotmi?', {
        reply_markup: topKeyboard('edit_top'),
      });
    }
  }

  // ---------- TOP TANLASH (CREATE / EDIT) ----------
  if (
    data.startsWith('create_top:') ||
    data.startsWith('edit_top:')
  ) {
    if (!s) {
      await ctx.answerCbQuery('Holat topilmadi');
      return;
    }

    const [prefix, flag] = data.split(':');
    const isTop = flag === 'yes';

    try {
      // CREATE TOP
      if (prefix === 'create_top' && s.step === 'create_top') {
        const { name, image, stock, category } = s;

        if (!name || !category) {
          await ctx.answerCbQuery('Ma’lumot yetarli emas');
          return;
        }

        const product = await Product.create({
          name,
          image,
          stock,
          category,
          is_top: isTop,
        });

        await ctx.answerCbQuery('Mahsulot yaratildi!');
        await ctx.reply(
          `Yaratildi:\n\n#${product.id} | ${product.name}\n` +
            `Kategoriya: ${product.category}\n` +
            `Qoldiq: ${product.stock} dona\n` +
            `${product.is_top ? 'TOP' : 'Oddiy'}`
        );

        // Bulk flow
        setState(ctx, { mode: 'create', step: 'create_after' });

        return ctx.reply('Yana mahsulot qo‘shasizmi?', {
          reply_markup: bulkKeyboard,
        });
      }

      // EDIT TOP
      if (prefix === 'edit_top' && s.step === 'edit_top') {
        const { productId, name, image, stock, category } = s;
        const product = await Product.findByPk(productId);

        if (!product) {
          await ctx.answerCbQuery('Mahsulot topilmadi');
          clearState(ctx);
          return;
        }

        await product.update({
          name: name || product.name,
          image: image ?? product.image,
          stock: typeof stock === 'number' ? stock : product.stock,
          category: category || product.category || 'other',
          is_top: isTop,
        });

        await ctx.answerCbQuery('Mahsulot tahrirlandi!');
        await ctx.reply(
          `Tahrirlandi:\n\n#${product.id} | ${product.name}\n` +
            `Kategoriya: ${product.category}\n` +
            `Qoldiq: ${product.stock} dona\n` +
            `${product.is_top ? 'TOP' : 'Oddiy'}`
        );

        clearState(ctx);
      }
    } catch (err) {
      console.error('TOP callback xatosi:', err);
      await ctx.answerCbQuery('Xatolik!');
      clearState(ctx);
    }

    return;
  }

  // Default
  return ctx.answerCbQuery();
});

// ======================= HTTP WEBHOOK (ixtiyoriy) ===============
// Agar server.js /send-order ishlatsa – shu yerda qabul qilsa ham bo‘ladi.
// Hozir faqat "OK" qaytarib qo‘yadigan variant.

const webhookApp = express();
webhookApp.use(express.json());

webhookApp.post('/send-order', async (req, res) => {
  // Hozirda server.js allaqachon adminlarga xabar yuborayapti,
  // shuning uchun bu endpoint faqat moslik uchun turibdi.
  res.send('OK');
});

webhookApp.listen(3001, () => {
  console.log('Bot webhook tinglayapti → http://localhost:3001/send-order');
});

// ======================= BOT START ==============================

bot.launch();
console.log('🤖 Bot ishga tushdi! /start yuboring.');
