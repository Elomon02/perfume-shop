// db/migrate.js
import { Product, syncDatabase } from './models.js';

//
// === TEST MAHSULOTLAR (kategoriya qo‘shildi) ===
//
const testProducts = [
  { 
    name: "Marc-Antoine Barrois Ganymede - TOP",
    image: "https://i.imgur.com/5eXKp9L.png",
    is_top: true,
    stock: 10,
    category: "Erkak"
  },
  { 
    name: "Sospiro Erba Pura - Standard",
    image: "https://i.imgur.com/8mPqR7s.png",
    is_top: false,
    stock: 15,
    category: "Unisex"
  },
  { 
    name: "Le Labo Santal 33 - TOP",
    image: "https://i.imgur.com/3kLmN9v.png",
    is_top: true,
    stock: 8,
    category: "Erkak"
  },
  { 
    name: "Creed Aventus",
    image: "https://i.imgur.com/7vZkR2j.png",
    is_top: false,
    stock: 20,
    category: "Erkak"
  },
  { 
    name: "Maison Francis Kurkdjian Baccarat Rouge 540",
    image: "https://i.imgur.com/9kLmP3s.png",
    is_top: true,
    stock: 5,
    category: "Ayol"
  },
];

//
// === MIGRATSIYA ICHIDA SAFELY UPDATE — hech narsa buzilmaydi ===
//
const runMigration = async () => {
  try {
    console.log("Baza sinxronizatsiya qilinmoqda...");
    await syncDatabase(); // alter: false – xavfsiz

    console.log("Test mahsulotlar qo‘shilmoqda...");

    for (const product of testProducts) {
      const [instance, created] = await Product.findOrCreate({
        where: { name: product.name },
        defaults: {
          name: product.name,
          image: product.image || null,
          is_top: product.is_top,
          stock: product.stock,
          category: product.category
        }
      });

      if (created) {
        console.log(`${product.name} — qo‘shildi`);
      } else {
        const updated = await instance.update({
          image: product.image || instance.image,
          is_top: product.is_top,
          stock: product.stock,
          category: product.category // Yangilandi
        });

        console.log(`${product.name} — yangilandi (stock: ${updated.stock})`);
      }
    }

    console.log("✔ BARCHA TEST MAHSULOTLAR YUKLANDI!");
    process.exit(0);

  } catch (error) {
    console.error("❌ MIGRATSIYA XATOSI:", error.message);

    if (error.name === "SequelizeDatabaseError") {
      console.error("❗ Baza strukturasini tekshiring — category ustuni mavjudmi?");
    }

    process.exit(1);
  }
};

runMigration();
