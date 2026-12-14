
const STORE = {
  name: "فروشگاه و لبنیات شیرگاه",
  phone: "09124975316",
  phone2: "09191769282",
  email: "rm777pars@gmail.com",
  address: "علی‌آباد طپانچه، اسلامشهر، استان تهران",
  map: "https://www.google.com/maps/search/?api=1&query=Aliabad+Tapancheh%2C+Islamshahr%2C+Tehran%2C+Iran"
};

const SEED_PRODUCTS = [
  {id:1,name:"شیر محلی",price:35000,stock:20,description:"شیر تازه و خوش‌طعم",article:"شیر محلی یکی از محصولات پرطرفدار لبنی است."},
  {id:2,name:"ماست محلی",price:60000,stock:20,description:"ماست محلی با طعم سنتی",article:"ماست محلی یکی از فرآورده‌های لبنی پرمصرف است."},
  {id:3,name:"پنیر محلی",price:85000,stock:20,description:"پنیر محلی مناسب صبحانه",article:"پنیر محلی از محصولات محبوب سفره صبحانه است."},
  {id:4,name:"کره محلی",price:120000,stock:20,description:"کره محلی خوش‌عطر",article:"کره محلی برای صبحانه و پخت‌وپز استفاده می‌شود."},
  {id:5,name:"دوغ محلی",price:25000,stock:20,description:"دوغ محلی خوش‌طعم",article:"دوغ یکی از نوشیدنی‌های لبنی پرطرفدار است."}
];

const mainMenu = {
  keyboard: [
    ["🛍 محصولات فروشگاه", "📝 ثبت سفارش"],
    ["🤖 راهنمای هوشمند", "📦 پیگیری سفارش"],
    ["📞 تماس با ما", "📍 آدرس فروشگاه"],
    ["ℹ️ درباره ما"]
  ],
  resize_keyboard: true
};

const adminMenu = {
  keyboard: [
    ["📚 مدیریت محصولات", "📋 مشاهده سفارش‌ها"],
    ["➕ افزودن محصول", "✏️ ویرایش محصول"],
    ["💰 تغییر قیمت", "📦 تغییر موجودی"],
    ["🔙 منوی اصلی"]
  ],
  resize_keyboard: true
};

function normalize(value) {
  return String(value || "")
    .replace(/[۰-۹]/g, d => "۰۱۲۳۴۵۶۷۸۹".indexOf(d))
    .replace(/[٠-٩]/g, d => "٠١٢٣٤٥٦٧٨٩".indexOf(d))
    .replace(/[يى]/g, "ی")
    .replace(/ك/g, "ک")
    .trim();
}

function money(value) {
  return Number(value || 0).toLocaleString("fa-IR") + " تومان";
}

function json(data, status = 200) {
  return Response.json(data, {
    status,
    headers: {"Content-Type":"application/json; charset=utf-8"}
  });
}

async function telegram(env, method, data = {}) {
  const response = await fetch(
    `https://api.telegram.org/bot${env.TELEGRAM_BOT_TOKEN}/${method}`,
    {
      method: "POST",
      headers: {"Content-Type":"application/json"},
      body: JSON.stringify(data)
    }
  );

  const result = await response.json();

  if (!response.ok || !result.ok) {
    console.error("Telegram API:", result.description || response.status);
    throw new Error("Telegram API request failed");
  }

  return result;
}

async function send(env, chatId, text, extra = {}) {
  return telegram(env, "sendMessage", {
    chat_id: chatId,
    text: String(text).slice(0, 4000),
    ...extra
  });
}

async function setupDB(db) {
  await db.batch([
    db.prepare(`CREATE TABLE IF NOT EXISTS products (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      name TEXT NOT NULL,
      price INTEGER NOT NULL,
      stock INTEGER DEFAULT 0,
      description TEXT DEFAULT '',
      article TEXT DEFAULT '',
      photo TEXT DEFAULT '',
      is_active INTEGER DEFAULT 1
    )`),

    db.prepare(`CREATE TABLE IF NOT EXISTS orders (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id INTEGER NOT NULL,
      customer_name TEXT NOT NULL,
      phone TEXT NOT NULL,
      product TEXT NOT NULL,
      product_id INTEGER NOT NULL,
      quantity INTEGER NOT NULL,
      total INTEGER NOT NULL,
      status TEXT DEFAULT 'در انتظار بررسی',
      created_at TEXT NOT NULL
    )`),

    db.prepare(`CREATE TABLE IF NOT EXISTS admins (
      user_id INTEGER PRIMARY KEY
    )`),

    db.prepare(`CREATE TABLE IF NOT EXISTS sessions (
      user_id INTEGER PRIMARY KEY,
      data TEXT NOT NULL
    )`)
  ]);

  // مهاجرت امن: افزودن ستون فقط در صورت نبودن آن
  const columns = await db.prepare(
    "PRAGMA table_info(products)"
  ).all();

  const names = (columns.results || []).map(c => c.name);

  if (!names.includes("is_active")) {
    await db.prepare(
      "ALTER TABLE products ADD COLUMN is_active INTEGER DEFAULT 1"
    ).run();
  }

  if (!names.includes("photo")) {
    await db.prepare(
      "ALTER TABLE products ADD COLUMN photo TEXT DEFAULT ''"
    ).run();
  }

  await db.batch([
    db.prepare(`CREATE INDEX IF NOT EXISTS idx_orders_user
      ON orders(user_id)`),

    db.prepare(`CREATE INDEX IF NOT EXISTS idx_orders_created
      ON orders(created_at)`),

    db.prepare(`CREATE INDEX IF NOT EXISTS idx_products_active
      ON products(is_active)`)
  ]);

  const count = await db.prepare(
    "SELECT COUNT(*) AS total FROM products"
  ).first();

  // محصولات موجود هرگز بازنویسی نمی‌شوند.
  if (Number(count?.total || 0) === 0) {
    const statements = SEED_PRODUCTS.map(p =>
      db.prepare(`
        INSERT OR IGNORE INTO products
        (id,name,price,stock,description,article,is_active)
        VALUES (?,?,?,?,?,?,1)
      `).bind(
        p.id,p.name,p.price,p.stock,p.description,p.article
      )
    );

    await db.batch(statements);
  }
}

function adminIds(env) {
  return String(env.ADMIN_IDS || "")
    .split(",")
    .map(x => x.trim())
    .filter(x => /^[0-9]+$/.test(x));
}

async function isAdmin(env, id) {
  if (adminIds(env).includes(String(id))) return true;

  const row = await env.DB.prepare(
    "SELECT user_id FROM admins WHERE user_id = ?"
  ).bind(id).first();

  return !!row;
}

async function getAllAdminIds(env) {
  const result = await env.DB.prepare(
    "SELECT user_id FROM admins"
  ).all();

  return [
    ...new Set([
      ...adminIds(env),
      ...(result.results || []).map(x => String(x.user_id))
    ])
  ];
}

async function notifyAdmins(env, message) {
  const ids = await getAllAdminIds(env);

  for (const id of ids) {
    try {
      await send(env, id, message, {reply_markup:adminMenu});
    } catch (error) {
      console.error("Admin notification failed:", error);
    }
  }
}

async function getSession(db, id) {
  const row = await db.prepare(
    "SELECT data FROM sessions WHERE user_id = ?"
  ).bind(id).first();

  if (!row) return null;

  try {
    return JSON.parse(row.data);
  } catch {
    return null;
  }
}

async function setSession(db, id, data) {
  await db.prepare(`
    INSERT OR REPLACE INTO sessions(user_id,data)
    VALUES (?,?)
  `).bind(id, JSON.stringify(data)).run();
}

async function clearSession(db, id) {
  await db.prepare(
    "DELETE FROM sessions WHERE user_id = ?"
  ).bind(id).run();
}

async function getProducts(db, includeInactive = false) {
  const result = await db.prepare(
    includeInactive
      ? "SELECT * FROM products ORDER BY id"
      : "SELECT * FROM products WHERE is_active = 1 ORDER BY id"
  ).all();

  return result.results || [];
}

async function showProducts(env, chatId) {
  const products = await getProducts(env.DB);

  if (!products.length) {
    return send(env, chatId, "هنوز محصول فعالی ثبت نشده است.", {
      reply_markup:mainMenu
    });
  }

  const keyboard = products.slice(0, 90).map(p => [{
    text: `${p.name} | ${money(p.price)}`,
    callback_data:`product:${p.id}`
  }]);

  return send(
    env,
    chatId,
    "🥛 محصولات فروشگاه شیرگاه\n\nبرای مشاهده جزئیات محصول انتخاب کنید:",
    {reply_markup:{inline_keyboard:keyboard}}
  );
}

async function showProduct(env, chatId, id) {
  const p = await env.DB.prepare(
    "SELECT * FROM products WHERE id = ? AND is_active = 1"
  ).bind(id).first();

  if (!p) return send(env, chatId, "محصول پیدا نشد یا غیرفعال شده است.");

  const message =
    `🥛 ${p.name}\n\n${p.description || ""}\n\n` +
    `💰 قیمت: ${money(p.price)}\n` +
    `📦 موجودی: ${p.stock}\n\n` +
    "برای اطلاعات بیشتر مقاله را انتخاب کنید.";

  const keyboard = {
    inline_keyboard: [
      [{text:"📖 مقاله و معرفی محصول",callback_data:`article:${id}`}],
      [{text:"🛒 ثبت سفارش",callback_data:`order:${id}`}]
    ]
  };

  if (p.photo) {
    return telegram(env, "sendPhoto", {
      chat_id:chatId,
      photo:p.photo,
      caption:message.slice(0,1000),
      reply_markup:keyboard
    });
  }

  return send(env, chatId, message, {reply_markup:keyboard});
}

async function handleCallback(env, query) {
  const chatId = query.message?.chat?.id;
  const userId = query.from?.id;
  const data = query.data || "";

  await telegram(env, "answerCallbackQuery", {
    callback_query_id:query.id
  });

  if (!chatId || !userId) return;

  const [action, value] = data.split(":");
  const id = Number(value);

  if (!Number.isInteger(id) || id < 1) return;

  if (action === "product") {
    return showProduct(env, chatId, id);
  }

  if (action === "article") {
    const p = await env.DB.prepare(
      "SELECT * FROM products WHERE id = ? AND is_active = 1"
    ).bind(id).first();

    if (!p) return send(env, chatId, "محصول پیدا نشد.");

    return send(
      env,
      chatId,
      `📖 معرفی ${p.name}\n\n${p.article || "مقاله‌ای ثبت نشده است."}\n\n💰 قیمت: ${money(p.price)}`
    );
  }

  if (action === "order") {
    const p = await env.DB.prepare(
      "SELECT * FROM products WHERE id = ? AND is_active = 1"
    ).bind(id).first();

    if (!p || p.stock <= 0) {
      return send(env, chatId, "این محصول فعلاً موجود نیست.");
    }

    await setSession(env.DB, userId, {
      step:"quantity",
      productId:p.id
    });

    return send(
      env,
      chatId,
      `🛒 سفارش ${p.name}\nقیمت هر واحد: ${money(p.price)}\nموجودی: ${p.stock}\n\nتعداد موردنظر را وارد کنید.\nبرای لغو /cancel را بفرستید.`
    );
  }
}

function smartAnswer(question, products) {
  const q = normalize(question).toLowerCase();

  if (/سلام|درود|صبح بخیر/.test(q)) {
    return "سلام و خوش آمدید 🌹\nمن دستیار فروشگاه لبنیات شیرگاه هستم.";
  }

  if (/آدرس|کجا هستید/.test(q)) {
    return `📍 ${STORE.address}\n${STORE.map}`;
  }

  if (/تماس|تلفن|شماره/.test(q)) {
    return `📞 ${STORE.phone}\n${STORE.phone2}\n✉️ ${STORE.email}`;
  }

  if (/محصولات|چه دارید|چی دارید/.test(q)) {
    return "🥛 محصولات فروشگاه:\n\n" +
      products.map(p => `${p.name}: ${money(p.price)}`).join("\n");
  }

  const product = products.find(p =>
    q.includes(normalize(p.name).toLowerCase())
  );

  if (product) {
    if (/قیمت|چنده|چند است/.test(q)) {
      return `💰 قیمت ${product.name}: ${money(product.price)}`;
    }

    if (/مقاله|معرفی|توضیح/.test(q)) {
      return `📖 ${product.name}\n\n${product.description}\n\n${product.article}`;
    }

    return `🥛 ${product.name}\n${product.description}\n💰 ${money(product.price)}\n📦 موجودی: ${product.stock}`;
  }

  return "🌹 می‌توانید درباره محصولات، قیمت‌ها، سفارش‌ها و آدرس فروشگاه از من سؤال کنید.";
}

async function createOrder(env, chatId, userId, session, phone) {
  const quantity = Number(session.quantity);

  if (!Number.isInteger(quantity) || quantity < 1 || quantity > 1000) {
    await clearSession(env.DB, userId);
    return send(env, chatId, "تعداد سفارش معتبر نیست.");
  }

  const p = await env.DB.prepare(
    "SELECT * FROM products WHERE id = ? AND is_active = 1"
  ).bind(session.productId).first();

  if (!p) {
    await clearSession(env.DB, userId);
    return send(env, chatId, "محصول پیدا نشد.");
  }

  const now = new Date().toISOString();

  try {
    // کاهش موجودی و ثبت سفارش در یک batch تراکنشی
    const results = await env.DB.batch([
      env.DB.prepare(`
        UPDATE products
        SET stock = stock - ?
        WHERE id = ? AND is_active = 1 AND stock >= ?
      `).bind(quantity, p.id, quantity),

      env.DB.prepare(`
        INSERT INTO orders
        (user_id,customer_name,phone,product,product_id,quantity,total,created_at)
        SELECT ?,?,?,name,id,?,price * ?,?
        FROM products
        WHERE id = ? AND is_active = 1 AND changes() = 1
      `).bind(
        userId,
        session.customerName,
        phone,
        quantity,
        quantity,
        now,
        p.id
      )
    ]);

    const updated = Number(results[0]?.meta?.changes || 0);
    const inserted = Number(results[1]?.meta?.changes || 0);

    if (updated !== 1 || inserted !== 1) {
      await clearSession(env.DB, userId);

      return send(
        env,
        chatId,
        "❌ موجودی محصول کافی نیست یا ثبت سفارش انجام نشد. لطفاً دوباره تلاش کنید."
      );
    }

    const orderId = results[1].meta.last_row_id;
    const total = Number(p.price) * quantity;

    await clearSession(env.DB, userId);

    await send(
      env,
      chatId,
      `✅ سفارش شما ثبت شد.\n\n` +
      `شماره سفارش: ${orderId}\n` +
      `محصول: ${p.name}\n` +
      `تعداد: ${quantity}\n` +
      `مبلغ: ${money(total)}\n\n` +
      `پرداخت: حضوری\nوضعیت: در انتظار بررسی`,
      {reply_markup:mainMenu}
    );

    await notifyAdmins(
      env,
      `🔔 سفارش جدید\n\nشماره: ${orderId}\nنام: ${session.customerName}\nتلفن: ${phone}\nمحصول: ${p.name}\nتعداد: ${quantity}\nمبلغ: ${money(total)}`
    );

  } catch (error) {
    console.error("Order creation failed:", error);
    await clearSession(env.DB, userId);
    return send(env, chatId, "ثبت سفارش با خطا مواجه شد. لطفاً دوباره تلاش کنید.");
  }
}

async function handleAdminCommand(env, msg) {
  const chatId = msg.chat.id;
  const text = normalize(msg.text);
  const admin = await isAdmin(env, msg.from.id);

  if (!admin) return false;

  // افزودن محصول
  if (text.startsWith("/addproduct ")) {
    const parts = text.slice(12).split("|").map(x => x.trim());

    if (parts.length < 3) {
      await send(env, chatId,
        "فرمت افزودن محصول:\n/addproduct نام|قیمت|موجودی|توضیحات"
      );
      return true;
    }

    const [name, priceText, stockText, description = ""] = parts;
    const price = Number(normalize(priceText));
    const stock = Number(normalize(stockText));

    if (!name || name.length > 100 ||
        !Number.isSafeInteger(price) || price < 0 ||
        !Number.isInteger(stock) || stock < 0) {
      await send(env, chatId, "اطلاعات محصول معتبر نیست.");
      return true;
    }

    const result = await env.DB.prepare(`
      INSERT INTO products(name,price,stock,description,is_active)
      VALUES(?,?,?,?,1)
    `).bind(name, price, stock, description).run();

    await send(
      env,
      chatId,
      `✅ محصول اضافه شد.\nشناسه: ${result.meta.last_row_id}\nنام: ${name}`,
      {reply_markup:adminMenu}
    );

    return true;
  }

  // ویرایش کامل محصول
  if (text.startsWith("/editproduct ")) {
    const parts = text.slice(13).split("|").map(x => x.trim());

    if (parts.length < 6) {
      await send(env, chatId,
        "فرمت ویرایش:\n/editproduct شناسه|نام|قیمت|موجودی|توضیحات|مقاله"
      );
      return true;
    }

    const [idText,name,priceText,stockText,description,article] = parts;
    const id = Number(normalize(idText));
    const price = Number(normalize(priceText));
    const stock = Number(normalize(stockText));

    if (!Number.isInteger(id) || id < 1 ||
        !name || name.length > 100 ||
        !Number.isSafeInteger(price) || price < 0 ||
        !Number.isInteger(stock) || stock < 0) {
      await send(env, chatId, "اطلاعات ویرایش معتبر نیست.");
      return true;
    }

    const result = await env.DB.prepare(`
      UPDATE products
      SET name=?,price=?,stock=?,description=?,article=?
      WHERE id=?
    `).bind(name,price,stock,description,article,id).run();

    await send(env, chatId,
      result.meta.changes ? "✅ محصول با موفقیت ویرایش شد." : "محصول پیدا نشد."
    );

    return true;
  }

  // غیرفعال‌سازی محصول به جای حذف دائمی
  if (text.startsWith("/delproduct ")) {
    const id = Number(normalize(text.split(/\s+/)[1]));

    if (!Number.isInteger(id) || id < 1) {
      await send(env, chatId, "فرمت صحیح:\n/delproduct شناسه");
      return true;
    }

    const result = await env.DB.prepare(
      "UPDATE products SET is_active=0 WHERE id=? AND is_active=1"
    ).bind(id).run();

    await send(env, chatId,
      result.meta.changes
        ? "✅ محصول غیرفعال شد. سوابق سفارش‌ها حفظ شده‌اند."
        : "محصول فعال پیدا نشد."
    );

    return true;
  }

  // بازیابی محصول
  if (text.startsWith("/restoreproduct ")) {
    const id = Number(normalize(text.split(/\s+/)[1]));

    if (!Number.isInteger(id) || id < 1) {
      await send(env, chatId, "فرمت صحیح:\n/restoreproduct شناسه");
      return true;
    }

    const result = await env.DB.prepare(
      "UPDATE products SET is_active=1 WHERE id=? AND is_active=0"
    ).bind(id).run();

    await send(env, chatId,
      result.meta.changes ? "✅ محصول دوباره فعال شد." : "محصول غیرفعال پیدا نشد."
    );

    return true;
  }

  // تغییر قیمت
  if (text.startsWith("/setprice ")) {
    const parts = text.split(/\s+/);
    const id = Number(normalize(parts[1]));
    const price = Number(normalize(parts[2]));

    if (!Number.isInteger(id) || id < 1 ||
        !Number.isSafeInteger(price) || price < 0) {
      await send(env, chatId, "فرمت صحیح:\n/setprice شناسه قیمت");
      return true;
    }

    const result = await env.DB.prepare(
      "UPDATE products SET price=? WHERE id=?"
    ).bind(price,id).run();

    await send(env, chatId,
      result.meta.changes ? "✅ قیمت تغییر کرد." : "محصول پیدا نشد."
    );
    return true;
  }

  // تغییر موجودی
  if (text.startsWith("/stock ")) {
    const parts = text.split(/\s+/);
    const id = Number(normalize(parts[1]));
    const stock = Number(normalize(parts[2]));

    if (!Number.isInteger(id) || id < 1 ||
        !Number.isInteger(stock) || stock < 0) {
      await send(env, chatId, "فرمت صحیح:\n/stock شناسه موجودی");
      return true;
    }

    const result = await env.DB.prepare(
      "UPDATE products SET stock=? WHERE id=?"
    ).bind(stock,id).run();

    await send(env, chatId,
      result.meta.changes ? "✅ موجودی تغییر کرد." : "محصول پیدا نشد."
    );
    return true;
  }

  // ثبت عکس محصول با file_id تلگرام
  if (text.startsWith("/setphoto ")) {
    const parts = text.slice(10).split("|").map(x => x.trim());
    const id = Number(normalize(parts[0]));
    const photo = parts[1];

    if (!Number.isInteger(id) || id < 1 || !photo || photo.length > 500) {
      await send(env, chatId, "فرمت صحیح:\n/setphoto شناسه|file_id");
      return true;
    }

    const result = await env.DB.prepare(
      "UPDATE products SET photo=? WHERE id=?"
    ).bind(photo,id).run();

    await send(env, chatId,
      result.meta.changes ? "✅ عکس محصول ذخیره شد." : "محصول پیدا نشد."
    );
    return true;
  }

  // تغییر وضعیت سفارش
  if (text.startsWith("/status ")) {
    const parts = text.split(/\s+/);
    const id = Number(normalize(parts[1]));
    const status = parts.slice(2).join(" ");

    if (!Number.isInteger(id) || id < 1 ||
        !status || status.length > 80) {
      await send(env, chatId, "فرمت صحیح:\n/status شماره سفارش وضعیت جدید");
      return true;
    }

    const order = await env.DB.prepare(
      "SELECT user_id FROM orders WHERE id=?"
    ).bind(id).first();

    if (!order) {
      await send(env, chatId, "سفارش پیدا نشد.");
      return true;
    }

    await env.DB.prepare(
      "UPDATE orders SET status=? WHERE id=?"
    ).bind(status,id).run();

    try {
      await send(env, order.user_id,
        `📦 وضعیت سفارش شماره ${id} تغییر کرد:\n${status}`
      );
    } catch (error) {
      console.error("Customer status notification failed:", error);
    }

    await send(env, chatId, "✅ وضعیت سفارش به‌روزرسانی شد.");
    return true;
  }

  return false;
}

async function handleMessage(env, msg) {
  if (!msg.from || !msg.chat) return;

  const chatId = msg.chat.id;
  const userId = msg.from.id;
  const text = normalize(msg.text || "");

  if (text === "/start") {
    await clearSession(env.DB, userId);

    return send(
      env,
      chatId,
      `سلام 🌹\n\nبه ${STORE.name} خوش آمدید.\nمن دستیار فروشگاه هستم.`,
      {reply_markup:mainMenu}
    );
  }

  if (text === "/myid") {
    return send(env, chatId, `شناسه عددی شما: ${userId}`);
  }

  if (text === "/cancel") {
    await clearSession(env.DB, userId);
    return send(env, chatId, "عملیات لغو شد.", {reply_markup:mainMenu});
  }

  const admin = await isAdmin(env,userId);

  if (text === "/admin") {
    if (!admin) {
      return send(env, chatId, "شما دسترسی مدیریت ندارید.");
    }

    return send(
      env,
      chatId,
      "⚙️ پنل مدیریت شیرگاه\n\n" +
      "دستورات مدیریت:\n\n" +
      "/addproduct نام|قیمت|موجودی|توضیحات\n" +
      "/editproduct شناسه|نام|قیمت|موجودی|توضیحات|مقاله\n" +
      "/delproduct شناسه\n" +
      "/restoreproduct شناسه\n" +
      "/setprice شناسه قیمت\n" +
      "/stock شناسه موجودی\n" +
      "/setphoto شناسه|file_id\n" +
      "/status شماره سفارش وضعیت",
      {reply_markup:adminMenu}
    );
  }

  if (admin && await handleAdminCommand(env,msg)) return;

  if (text === "🛍 محصولات فروشگاه" || text === "📝 ثبت سفارش") {
    return showProducts(env,chatId);
  }

  if (text === "📦 پیگیری سفارش" || text === "/myorders") {
    const rows = await env.DB.prepare(`
      SELECT * FROM orders
      WHERE user_id=?
      ORDER BY id DESC LIMIT 10
    `).bind(userId).all();

    if (!rows.results?.length) {
      return send(env,chatId,"هنوز سفارشی ثبت نکرده‌اید.",{
        reply_markup:mainMenu
      });
    }

    const output = rows.results.map(o =>
      `شماره: ${o.id}\nمحصول: ${o.product}\nتعداد: ${o.quantity}\nمبلغ: ${money(o.total)}\nوضعیت: ${o.status}`
    ).join("\n\n");

    return send(env,chatId,"📦 سفارش‌های شما:\n\n"+output,{
      reply_markup:mainMenu
    });
  }

  const session = await getSession(env.DB,userId);

  if (session) {
    if (session.step === "quantity") {
      const quantity = Number(normalize(text));

      if (!Number.isInteger(quantity) || quantity < 1 || quantity > 1000) {
        return send(env,chatId,"تعداد معتبر وارد کنید. برای لغو /cancel را بفرستید.");
      }

      const product = await env.DB.prepare(
        "SELECT stock FROM products WHERE id=? AND is_active=1"
      ).bind(session.productId).first();

      if (!product || product.stock < quantity) {
        return send(env,chatId,
          "موجودی کافی نیست. تعداد کمتری وارد کنید یا /cancel بفرستید."
        );
      }

      session.quantity = quantity;
      session.step = "customer_name";

      await setSession(env.DB,userId,session);
      return send(env,chatId,"نام و نام خانوادگی خود را وارد کنید:");
    }

    if (session.step === "customer_name") {
      if (text.length < 2 || text.length > 80) {
        return send(env,chatId,"نام معتبر وارد کنید.");
      }

      session.customerName = text;
      session.step = "customer_phone";

      await setSession(env.DB,userId,session);
      return send(env,chatId,"شماره تماس خود را وارد کنید:");
    }

    if (session.step === "customer_phone") {
      const phone = normalize(text).replace(/[\s-]/g,"");

      if (!/^\+?[0-9]{8,15}$/.test(phone)) {
        return send(env,chatId,"شماره تماس معتبر وارد کنید.");
      }

      return createOrder(env,chatId,userId,session,phone);
    }

    if (session.step === "admin_add") {
      if (!admin) {
        await clearSession(env.DB,userId);
        return send(env,chatId,"دسترسی مدیریت ندارید.");
      }

      const parts = text.split("|").map(x=>x.trim());

      if (parts.length < 3) {
        return send(env,chatId,
          "فرمت صحیح:\nنام|قیمت|موجودی|توضیحات"
        );
      }

      const [name,priceText,stockText,description=""] = parts;
      const price = Number(normalize(priceText));
      const stock = Number(normalize(stockText));

      if (!name || !Number.isSafeInteger(price) || price<0 ||
          !Number.isInteger(stock) || stock<0) {
        return send(env,chatId,"اطلاعات محصول معتبر نیست.");
      }

      await env.DB.prepare(`
        INSERT INTO products(name,price,stock,description,is_active)
        VALUES(?,?,?,?,1)
      `).bind(name,price,stock,description).run();

      await clearSession(env.DB,userId);
      return send(env,chatId,"✅ محصول جدید ثبت شد.",{
        reply_markup:adminMenu
      });
    }

    if (session.step === "admin_price") {
      if (!admin) {
        await clearSession(env.DB,userId);
        return send(env,chatId,"دسترسی مدیریت ندارید.");
      }

      const parts = text.split(/\s+/);
      const id = Number(normalize(parts[0]));
      const price = Number(normalize(parts[1]));

      if (!Number.isInteger(id) || id<1 ||
          !Number.isSafeInteger(price) || price<0) {
        return send(env,chatId,"فرمت صحیح: شناسه قیمت");
      }

      const result = await env.DB.prepare(
        "UPDATE products SET price=? WHERE id=?"
      ).bind(price,id).run();

      await clearSession(env.DB,userId);

      return send(env,chatId,
        result.meta.changes ? "✅ قیمت تغییر کرد." : "محصول پیدا نشد.",
        {reply_markup:adminMenu}
      );
    }

    if (session.step === "admin_stock") {
      if (!admin) {
        await clearSession(env.DB,userId);
        return send(env,chatId,"دسترسی مدیریت ندارید.");
      }

      const parts = text.split(/\s+/);
      const id = Number(normalize(parts[0]));
      const stock = Number(normalize(parts[1]));

      if (!Number.isInteger(id) || id<1 ||
          !Number.isInteger(stock) || stock<0) {
        return send(env,chatId,"فرمت صحیح: شناسه موجودی");
      }

      const result = await env.DB.prepare(
        "UPDATE products SET stock=? WHERE id=?"
      ).bind(stock,id).run();

      await clearSession(env.DB,userId);

      return send(env,chatId,
        result.meta.changes ? "✅ موجودی تغییر کرد." : "محصول پیدا نشد.",
        {reply_markup:adminMenu}
      );
    }
  }

  if (text === "🤖 راهنمای هوشمند") {
    return send(env,chatId,
      "سؤال خود را درباره محصولات، قیمت‌ها یا فروشگاه بنویسید.",
      {reply_markup:mainMenu}
    );
  }

  if (text === "📞 تماس با ما") {
    return send(env,chatId,
      `📞 ${STORE.name}\nتلفن: ${STORE.phone}\nتلفن دوم: ${STORE.phone2}\nایمیل: ${STORE.email}`,
      {reply_markup:mainMenu}
    );
  }

  if (text === "📍 آدرس فروشگاه") {
    return send(env,chatId,
      `📍 ${STORE.address}\n🗺 ${STORE.map}`,
      {reply_markup:mainMenu}
    );
  }

  if (text === "ℹ️ درباره ما") {
    return send(env,chatId,
      `🥛 به ${STORE.name} خوش آمدید.\n\nبرای مشاهده محصولات و ثبت سفارش از منوی اصلی استفاده کنید.`,
      {reply_markup:mainMenu}
    );
  }

  if (admin && text === "📚 مدیریت محصولات") {
    const products = await getProducts(env.DB,true);

    const output = products.map(p =>
      `${p.id}: ${p.name} | ${money(p.price)} | موجودی: ${p.stock} | ${p.is_active ? "فعال" : "غیرفعال"}`
    ).join("\n");

    return send(env,chatId,
      "📚 محصولات:\n\n"+(output || "محصولی وجود ندارد.")+
      "\n\nبرای ویرایش از /editproduct استفاده کنید.\nبرای غیرفعال‌سازی /delproduct و بازیابی /restoreproduct",
      {reply_markup:adminMenu}
    );
  }

  if (admin && text === "📋 مشاهده سفارش‌ها") {
    const rows = await env.DB.prepare(
      "SELECT * FROM orders ORDER BY id DESC LIMIT 15"
    ).all();

    const output = (rows.results || []).map(o =>
      `شماره: ${o.id}\nنام: ${o.customer_name}\nتلفن: ${o.phone}\nمحصول: ${o.product}\nتعداد: ${o.quantity}\nمبلغ: ${money(o.total)}\nوضعیت: ${o.status}`
    ).join("\n\n");

    return send(env,chatId,
      "📋 سفارش‌ها:\n\n"+(output || "سفارشی وجود ندارد."),
      {reply_markup:adminMenu}
    );
  }

  if (admin && text === "➕ افزودن محصول") {
    await setSession(env.DB,userId,{step:"admin_add"});
    return send(env,chatId,
      "اطلاعات محصول را به این شکل بفرستید:\nنام|قیمت|موجودی|توضیحات",
      {reply_markup:adminMenu}
    );
  }

  if (admin && text === "✏️ ویرایش محصول") {
    return send(env,chatId,
      "فرمت ویرایش:\n/editproduct شناسه|نام|قیمت|موجودی|توضیحات|مقاله",
      {reply_markup:adminMenu}
    );
  }

  if (admin && text === "💰 تغییر قیمت") {
    await setSession(env.DB,userId,{step:"admin_price"});
    return send(env,chatId,"شناسه محصول و قیمت جدید را وارد کنید:\nشناسه قیمت");
  }

  if (admin && text === "📦 تغییر موجودی") {
    await setSession(env.DB,userId,{step:"admin_stock"});
    return send(env,chatId,"شناسه محصول و موجودی جدید را وارد کنید:\nشناسه موجودی");
  }

  if (admin && text === "🔙 منوی اصلی") {
    return send(env,chatId,"منوی اصلی",{
      reply_markup:mainMenu
    });
  }

  if (text && !text.startsWith("/")) {
    const products = await getProducts(env.DB);
    return send(env,chatId,smartAnswer(text,products),{
      reply_markup:mainMenu
    });
  }
}

export default {
  async fetch(request,env) {
    const url = new URL(request.url);

    if (request.method === "GET" && url.pathname === "/") {
      return new Response("Shirgah Telegram Worker is running.",{
        headers:{"Content-Type":"text/plain; charset=utf-8"}
      });
    }

    // راه‌اندازی امن Webhook
    if (url.pathname === "/setup-webhook") {
      if (request.method !== "POST") {
        return new Response("Method not allowed",{status:405});
      }

      if (!env.WEBHOOK_SETUP_KEY ||
          !env.TELEGRAM_BOT_TOKEN ||
          !env.WEBHOOK_SECRET) {
        return new Response("Setup configuration incomplete",{status:500});
      }

      const auth = request.headers.get("Authorization");
      const expected = `Bearer ${env.WEBHOOK_SETUP_KEY}`;

      if (auth !== expected) {
        return new Response("Unauthorized",{status:401});
      }

      try {
        const webhookUrl = `${url.origin}/`;

        const result = await telegram(env,"setWebhook",{
          url:webhookUrl,
          secret_token:env.WEBHOOK_SECRET,
          allowed_updates:["message","callback_query"],
          drop_pending_updates:false
        });

        return json({
          success:true,
          message:"Shirgah Telegram Webhook registered successfully",
          webhook_url:webhookUrl,
          telegram_result:result.result
        });
      } catch(error) {
        console.error("Webhook setup error:",error);
        return json({
          success:false,
          message:"Webhook registration failed"
        },502);
      }
    }

    if (request.method !== "POST" || url.pathname !== "/") {
      return new Response("Not found",{status:404});
    }

    if (!env.DB || !env.TELEGRAM_BOT_TOKEN || !env.WEBHOOK_SECRET) {
      console.error("Missing Worker configuration.");
      return new Response("Worker configuration incomplete",{status:500});
    }

    const secret = request.headers.get(
      "X-Telegram-Bot-Api-Secret-Token"
    );

    if (secret !== env.WEBHOOK_SECRET) {
      return new Response("Unauthorized",{status:401});
    }

    try {
      const update = await request.json();

      await setupDB(env.DB);

      if (update.callback_query) {
        await handleCallback(env,update.callback_query);
      } else if (update.message) {
        await handleMessage(env,update.message);
      }

      return new Response("OK");
    } catch(error) {
      console.error("Worker error:",error);
      return new Response("Internal error",{status:500});
    }
  }
};
