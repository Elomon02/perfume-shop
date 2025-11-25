// ==============================
//  TELEGRAM WEB APP SETUP
// ==============================
let currentCategory = "all"; // default: Hammasi

const tg = window.Telegram?.WebApp || null;

if (tg) {
  tg.ready();
  tg.expand();
}

// Telegram foydalanuvchisi (bo‘lsa)
const tgUser = tg?.initDataUnsafe?.user || null;

const safeTelegram = tgUser
  ? {
      id: tgUser.id,
      username: tgUser.username || null,
      first_name: tgUser.first_name || "",
      last_name: tgUser.last_name || "",
      is_bot: tgUser.is_bot || false,
    }
  : null;

// ==============================
//  GLOBAL STATE & ELEMENTLAR
// ==============================
let cart = JSON.parse(localStorage.getItem("c") || "[]");

const $ = (s) => document.querySelector(s);

const els = {
  p: $("#products"),
  l: $("#loading"),
  b: $("#cartBtn"),
  c: $("#cartCount"),
  m: $("#modal"),
  items: $("#cartItems"),
  empty: $("#emptyCart"),
  clear: $("#clearAll"),
  form: $("#form"),
  x: $("#cancel"),
  close: $("#closeBtn"),
  search: $("#searchInput"),
  category: $("#categoryFilter"),
  lightbox: $("#lightbox"),
  lightboxImg: $("#lightboxImg"),
  downloadLink: $("#downloadLink"),
  loadMoreContainer: $("#loadMoreContainer"),
  loadMoreBtn: $("#loadMoreBtn"),
};

// XSS dan himoya
const escapeHtml = (str) => {
  const div = document.createElement("div");
  div.textContent = str;
  return div.innerHTML;
};

// Pagination holati
let page = 1;
let hasMore = true;
let loading = false;
let currentSearch = "";

// ==============================
//  MAHSULOT KARTASINI GENERATSIYA
// ==============================
const renderProductCard = (p) => {
  const safeName = escapeHtml(p.name);
  const safeNameForAttr = safeName.replace(/'/g, "\\'");

  return `
    <div class="card">
      ${p.is_top ? '<div class="top">TOP</div>' : ""}
      ${
        p.image
          ? `<img src="${p.image}" loading="lazy" class="product-img"
               onclick="openLightbox('${p.image}', '${safeName}')">`
          : "<div class='placeholder'>Rasm yo'q</div>"
      }
      <div class="info">
        <h3>${safeName}</h3>
        <div class="stock">${p.stock} dona</div>

        <div style="display:flex;align-items:center;margin-top:8px">
          <input
            type="number"
            class="qty"
            min="1"
            max="${p.stock}"
            value="1"
            id="q${p.id}"
            onchange="limitQty(this, ${p.stock})"
          >
          <button
            class="add"
            onclick="addToCart(${p.id}, '${safeNameForAttr}', '${
    p.image || ""
  }', ${p.stock})"
            ${p.stock == 0 ? "disabled" : ""}
          >
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
              <path d="M3 3h2l.4 2M7 13h10l4-8H5.4M7 13L5.4 5M7 13l-2.293 2.293c-.63.63-.184 1.707.707 1.707H17m0 0a2 2 0 100 4 2 2 0 000-4zm-8 2a2 2 0 11-4 0 2 2 0 014 0z"/>
            </svg>
          </button>
        </div>
      </div>
    </div>
  `;
};

// ==============================
//  MAHSULOTLARNI YUKLASH
// ==============================
const loadProducts = async (reset = false) => {
  if (loading || (!hasMore && !reset)) return;
  loading = true;

  if (reset) {
    page = 1;
    hasMore = true;
    els.p.innerHTML = "";
    els.loadMoreContainer.style.display = "none";
  }

  const loadingEl = document.createElement("div");
  loadingEl.className = "loading-more";
  loadingEl.textContent = "Yuklanmoqda...";
  els.p.appendChild(loadingEl);

  try {
    const params = new URLSearchParams({
      page: String(page),
      limit: "20",
    });

    if (currentSearch) params.append("search", currentSearch);
    if (currentCategory !== "all") params.append("category", currentCategory);

    const res = await fetch(`/api/products?${params}`);
    const data = await res.json();

    loadingEl.remove();

    if (!data.products?.length && reset) {
      els.p.innerHTML =
        '<p style="text-align:center;color:#777">Mahsulot topilmadi</p>';
      hasMore = false;
      els.loadMoreBtn.disabled = true;
      els.loadMoreBtn.textContent = "Mahsulot yo‘q";
      return;
    }

    const html = data.products.map(renderProductCard).join("");
    els.p.insertAdjacentHTML("beforeend", html);

    page++;
    hasMore = data.pagination?.hasMore ?? false;

    if (hasMore) {
      els.loadMoreContainer.style.display = "block";
      els.loadMoreBtn.disabled = false;
      els.loadMoreBtn.textContent = "Yana yuklash";
    } else {
      els.loadMoreContainer.style.display = "block";
      els.loadMoreBtn.textContent = "Hammasi yuklandi";
      els.loadMoreBtn.disabled = true;
    }
  } catch (err) {
    console.error("Mahsulotlarni yuklash xatosi:", err);
    loadingEl.textContent = "Xato yuz berdi. Qayta urinib ko‘ring.";
  } finally {
    loading = false;
    els.l.style.display = "none";
  }
};
const searchBox = document.getElementById("searchBox");
const searchInput = document.getElementById("searchInput");
const categorySelect = document.getElementById("categoryFilter");

// 🔍 Search icon bosilganda input kengayadi
searchBox.addEventListener("click", (e) => {
  // select-ga bosilganda trigger bo‘lmasligi uchun
  if (e.target.tagName === "SELECT") return;

  searchBox.classList.add("expanded");
  searchInput.focus();
});

// inputdan chiqilganda bo‘sh bo‘lsa qayta kichrayadi
searchInput.addEventListener("blur", () => {
  if (!searchInput.value.trim()) {
    searchBox.classList.remove("expanded");
  }
});

// kategoriya filtr o‘zgarsa
categorySelect.addEventListener("change", () => {
  currentCategory = categorySelect.value;
  loadProducts(true);
});


// ==============================
//  QIDIRUV (DEBOUNCE)
// ==============================
const debounce = (fn, delay) => {
  let timeout;
  return (...args) => {
    clearTimeout(timeout);
    timeout = setTimeout(() => fn(...args), delay);
  };
};

if (els.search) {
  els.search.addEventListener(
    "input",
    debounce((e) => {
      currentSearch = e.target.value.trim();
      loadProducts(true);
    }, 400)
  );
}

// ==============================
//  KATEGORIYA FILTR
// ==============================
if (els.category) {
  els.category.addEventListener("change", () => {
    currentCategory = els.category.value;
    loadProducts(true);
  });
}

// ==============================
//  LIGHTBOX (RASMLARNI KO‘RISH)
// ==============================
window.openLightbox = (src, name = "rasm") => {
  els.lightboxImg.src = src;
  els.lightboxImg.alt = name;
  els.lightbox.classList.add("active");
  tg?.BackButton.show();
};

window.closeLightbox = () => {
  els.lightbox.classList.remove("active");
  tg?.BackButton.hide();
};

$("#lightboxCloseBtn")?.addEventListener("click", window.closeLightbox);

window.downloadImage = () => {
  const src = els.lightboxImg.src;
  const name = (els.lightboxImg.alt || "rasm").replace(/[^a-zA-Z0-9]/g, "_");

  if (tg) {
    tg.openLink(src);
  } else {
    const a = document.createElement("a");
    a.href = src;
    a.download = `${name}.jpg`;
    a.click();
  }

  tg?.HapticFeedback?.impactOccurred?.("medium");
};

// ==============================
//  MIQDORNI CHEKLASH
// ==============================
window.limitQty = (input, max) => {
  let val = parseInt(input.value, 10) || 1;
  if (val > max) val = max;
  if (val < 1) val = 1;
  input.value = val;
};

// ==============================
//  SAVATCHA LOGIKASI
// ==============================
const saveCart = () => {
  localStorage.setItem("c", JSON.stringify(cart));
};

window.addToCart = (id, name, image, stock) => {
  const qtyInput = $(`#q${id}`);
  const qty = parseInt(qtyInput?.value || "1", 10) || 1;

  const existing = cart.find((i) => i.id === id);
  const currentInCart = existing ? existing.quantity : 0;
  const totalRequested = currentInCart + qty;

  if (totalRequested > stock) {
    const maxCanAdd = stock - currentInCart;
    const msg =
      maxCanAdd > 0
        ? `Faqat ${maxCanAdd} ta qo‘shish mumkin (maksimal: ${stock} dona)`
        : `Bu mahsulot maksimal (${stock} dona) savatchada bor`;

    tg?.showAlert?.(msg) || alert(msg);
    return;
  }

  if (existing) {
    existing.quantity = totalRequested;
  } else {
    cart.push({ id, name, image, quantity: qty });
  }

  saveCart();
  updateCart();
  tg?.HapticFeedback?.impactOccurred?.("light");
};

window.removeFromCart = (index) => {
  cart.splice(index, 1);
  saveCart();
  updateCart();
};

if (els.clear) {
  const clearBtn = els.clear.querySelector("button");
  clearBtn?.addEventListener("click", () => {
    if (confirm("Savatchani tozalashni xohlaysizmi?")) {
      cart = [];
      saveCart();
      updateCart();
    }
  });
}

window.updateCartQty = (index, delta) => {
  const item = cart[index];
  if (!item) return;
  let qty = item.quantity + delta;
  if (qty < 1) qty = 1;
  item.quantity = qty;
  saveCart();
  updateCart();
};

const updateCart = () => {
  const total = cart.reduce((sum, i) => sum + i.quantity, 0);
  els.c.textContent = total;
  els.c.style.display = total ? "flex" : "none";

  if (!cart.length) {
    els.items.innerHTML = "";
    els.empty.style.display = "block";
    els.clear.style.display = "none";
    els.form.style.display = "none";
    return;
  }

  els.empty.style.display = "none";
  els.clear.style.display = "block";
  els.form.style.display = "block";

  els.items.innerHTML = cart
    .map(
      (item, idx) => `
      <div class="cart-item">
        <div class="cart-item-info">
          <div class="cart-item-name">${escapeHtml(item.name)}</div>
          <div class="cart-qty-row">
            <button class="qty-btn-small" onclick="updateCartQty(${idx}, -1)">–</button>
            <span class="cart-qty-number">${item.quantity}</span>
            <button class="qty-btn-small" onclick="updateCartQty(${idx}, 1)">+</button>
          </div>
        </div>
        <button class="remove-btn" onclick="removeFromCart(${idx})">X</button>
      </div>
    `
    )
    .join("");
};

// ==============================
//  MODAL (SAVATCHA OYNASI)
// ==============================
const closeModal = () => {
  els.m.classList.remove("active");
  tg?.BackButton.hide();
};

els.close?.addEventListener("click", closeModal);
els.x?.addEventListener("click", closeModal);

els.b?.addEventListener("click", () => {
  updateCart();
  els.m.classList.add("active");
  tg?.BackButton.show();
});

// ==============================
//  YANA YUKLASH TUGMASI
// ==============================
els.loadMoreBtn?.addEventListener("click", () => loadProducts());

// ==============================
//  BUYURTMA YUBORISH
// ==============================
els.form?.addEventListener("submit", async (e) => {
  e.preventDefault();

  let isValid = true;
  ["name", "address", "phone"].forEach((id) => {
    const input = $("#" + id);
    const error = input.parentElement.querySelector(".error");
    const value = input.value.trim();

    if (!value || (id === "phone" && !input.checkValidity())) {
      input.classList.add("error");
      error.classList.add("show");
      isValid = false;
    } else {
      input.classList.remove("error");
      error.classList.remove("show");
    }
  });

  if (!isValid || !cart.length) return;

  const userInfo = {
    name: $("#name").value.trim(),
    address: $("#address").value.trim(),
    phone: $("#phone").value.trim(), // telefon asosiy identifikator
    telegram: safeTelegram,
  };

  try {
    const res = await fetch("/api/order", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ cart, user: userInfo }),
    });

    const result = await res.json();

    if (!res.ok) {
      const msg = result.error || "Xatolik yuz berdi";
      tg?.showAlert?.(msg) || alert(msg);
      return;
    }

    cart = [];
    saveCart();
    updateCart();
    closeModal();

    tg?.showAlert?.("Buyurtma muvaffaqiyatli yuborildi!") ||
      alert("Buyurtma muvaffaqiyatli yuborildi!");
  } catch (err) {
    console.error("Buyurtma xatosi:", err);
    tg?.showAlert?.("Internet aloqasi yo‘q") || alert("Internet aloqasi yo‘q");
  }
});

// ==============================
//  iPHONE ZOOM BLOK
// ==============================
document.addEventListener("gesturestart", (e) => e.preventDefault());
document.addEventListener(
  "touchmove",
  (e) => {
    if (e.scale && e.scale !== 1) e.preventDefault();
  },
  { passive: false }
);

// ==============================
//  TELEGRAM BACK BUTTON
// ==============================
if (tg) {
  tg.BackButton.onClick(() => {
    if (els.lightbox.classList.contains("active")) {
      closeLightbox();
    } else if (els.m.classList.contains("active")) {
      closeModal();
    }
  });
}

// ==============================
//  START
// ==============================
loadProducts(true);
updateCart();
