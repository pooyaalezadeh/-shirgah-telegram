

const TelegramBot = require("node-telegram-bot-api");
const fs = require("fs");
const path = require("path");
const http = require("http");
require("dotenv").config();

const smart = require("./smart");

const TOKEN = process.env.TELEGRAM_BOT_TOKEN;

if (!TOKEN) {
  console.error("توکن تلگرام در فایل .env پیدا نشد.");
  process.exit(1);
}

const bot = new TelegramBot(TOKEN, { polling: true });

const DATA = path.join(__dirname, "data");

if (!fs.existsSync(DATA)) {
  fs.mkdirSync(DATA, { recursive: true });
}

function readData(file, fallback) {
  const filePath = path.join(DATA, file);

  try {
    if (!fs.existsSync(filePath)) {
      fs.writeFileSync(filePath, JSON.stringify(fallback, null, 2));
      return fallback;
    }

    return JSON.parse(fs.readFileSync(filePath, "utf8"));
  } catch (error) {
    console.error("خطای خواندن فایل:", file, error.message);
    return fallback;
  }
}

function saveData(file, data) {
  fs.writeFileSync(
    path.join(DATA, file),
    JSON.stringify(data, null, 2)
  );
}

let products = readData("products.json", []);
let orders = readData("orders.json", []);
let admins = readData("admin.json", []);

const sessions = {};

const STORE = {
  name: "فروشگاه لبنیات شیرگاه",
  phone: "09124975316",
  phone2: "09191769282",
  email: "rm777pars@gmail.com",
  address: "علی‌آباد طپانچه، اسلامشهر، استان تهران",
  map: "https://www.google.com/maps/search/?api=1&query=Aliabad+Tapancheh%2C+Islamshahr%2C+Tehran%2C+Iran"
};

function money(value) {
  return Number(value).toLocaleString("fa-IR") + " تومان";
}

function isAdmin(id) {
  const envAdmins = (process.env.ADMIN_IDS || "")
    .split(",")
    .map(x => x.trim())
    .filter(Boolean);

  return envAdmins.includes(String(id)) ||
    admins.includes(Number(id));
}

function mainMenu() {
  return {
    keyboard: [
      ["🛍 محصولات فروشگاه", "📝 ثبت سفارش"],
      ["🤖 راهنمای هوشمند", "📦 پیگیری سفارش"],
      ["📞 تماس با ما", "📍 آدرس فروشگاه"],
      ["ℹ️ درباره ما"]
    ],
    resize_keyboard: true
  };
}

function adminMenu() {
  return {
    keyboard: [
      ["➕ افزودن محصول", "📚 مدیریت محصولات"],
      ["💰 تغییر قیمت", "❌ حذف محصول"],
      ["📋 مشاهده سفارش‌ها", "🔙 منوی اصلی"]
    ],
    resize_keyboard: true
  };
}

function showProducts(chatId) {
  if (!products.length) {
    return bot.sendMessage(
      chatId,
      "هنوز محصولی ثبت نشده است.\nمدیر می‌تواند از پنل مدیریت محصول اضافه کند.",
      { reply_markup: mainMenu() }
    );
  }

  const keyboard = products.map(p => [{
    text: `${p.name} | ${money(p.price)}`,
    callback_data: `product:${p.id}`
  }]);

  return bot.sendMessage(
    chatId,
    "🥛 محصولات فروشگاه لبنیات شیرگاه\n\nبرای مشاهده عکس، قیمت و توضیحات هر محصول، آن را انتخاب کنید:",
    {
      reply_markup: {
        inline_keyboard: keyboard
      }
    }
  );
}

async function showProduct(chatId, product) {
  if (!product) {
    return bot.sendMessage(chatId, "این محصول پیدا نشد.");
  }

  const stock = product.stock === undefined
    ? "نامشخص"
    : product.stock.toLocaleString("fa-IR");

  const caption =
    `🥛 ${product.name}\n\n` +
    `${product.description || "توضیحات محصول ثبت نشده است."}\n\n` +
    `💰 قیمت: ${money(product.price)}\n` +
    `📦 موجودی: ${stock}\n\n` +
    `برای مطالعه معرفی کامل محصول، دکمه مقاله را انتخاب کنید.`;

  const keyboard = {
    inline_keyboard: [
      [
        { text: "📝 مقاله و معرفی محصول", callback_data: `article:${product.id}` }
      ],
      [
        { text: "🛒 ثبت سفارش", callback_data: `order:${product.id}` }
      ]
    ]
  };

  if (product.photo) {
    return bot.sendPhoto(chatId, product.photo, {
      caption,
      reply_markup: keyboard
    });
  }

  return bot.sendMessage(chatId, caption, {
    reply_markup: keyboard
  });
}

function showArticle(chatId, product) {
  if (!product) {
    return bot.sendMessage(chatId, "محصول پیدا نشد.");
  }

  const article = product.article ||
    "برای این محصول هنوز مقاله‌ای ثبت نشده است.";

  return bot.sendMessage(
    chatId,
    `📖 معرفی کامل ${product.name}\n\n${article}\n\n💰 قیمت: ${money(product.price)}`,
    {
      reply_markup: {
        inline_keyboard: [[
          { text: "🛒 سفارش این محصول", callback_data: `order:${product.id}` }
        ]]
      }
    }
  );
}

function showContact(chatId) {
  return bot.sendMessage(
    chatId,
    `📞 اطلاعات تماس ${STORE.name}

تلفن: ${STORE.phone}
تلفن دوم: ${STORE.phone2}
ایمیل: ${STORE.email}`,
    { reply_markup: mainMenu() }
  );
}

function showAddress(chatId) {
  return bot.sendMessage(
    chatId,
    `📍 آدرس فروشگاه:

${STORE.address}

🗺 نقشه فروشگاه:
${STORE.map}`,
    { reply_markup: mainMenu() }
  );
}

function showAbout(chatId) {
  return bot.sendMessage(
    chatId,
    `🥛 به ${STORE.name} خوش آمدید.

ما در تلاش هستیم تجربه خرید آسان محصولات لبنی را برای شما فراهم کنیم.

برای مشاهده محصولات و ثبت سفارش از منوی اصلی استفاده کنید.

💳 پرداخت سفارش‌ها به‌صورت حضوری انجام می‌شود.`,
    { reply_markup: mainMenu() }
  );
}

function startOrder(chatId, userId, productId) {
  const product = products.find(p => p.id === productId);

  if (!product) {
    return bot.sendMessage(chatId, "محصول موردنظر پیدا نشد.");
  }

  if (typeof product.stock === "number" && product.stock <= 0) {
    return bot.sendMessage(chatId, "متأسفانه این محصول فعلاً موجود نیست.");
  }

  sessions[userId] = {
    step: "quantity",
    productId
  };

  return bot.sendMessage(
    chatId,
    `🛒 سفارش ${product.name}\nقیمت هر واحد: ${money(product.price)}\n\nلطفاً تعداد موردنظر را وارد کنید.`
  );
}

function showAdmin(chatId) {
  return bot.sendMessage(
    chatId,
    "⚙️ پنل مدیریت فروشگاه شیرگاه",
    { reply_markup: adminMenu() }
  );
}

function showAdminProducts(chatId) {
  if (!products.length) {
    return bot.sendMessage(chatId, "هنوز محصولی ثبت نشده است.");
  }

  const message = products.map(p =>
    `شناسه: ${p.id}\nنام: ${p.name}\nقیمت: ${money(p.price)}\nموجودی: ${p.stock ?? "نامشخص"}`
  ).join("\n\n");

  return bot.sendMessage(chatId, "📚 فهرست محصولات:\n\n" + message);
}

function showOrders(chatId) {
  if (!orders.length) {
    return bot.sendMessage(chatId, "هنوز سفارشی ثبت نشده است.");
  }

  const message = orders.slice(-20).reverse().map(o =>
    `شماره سفارش: ${o.id}\nنام مشتری: ${o.customerName}\nمحصول: ${o.product}\nتعداد: ${o.quantity}\nمبلغ: ${money(o.total)}\nوضعیت: ${o.status}`
  ).join("\n\n----------------\n\n");

  return bot.sendMessage(chatId, "📋 آخرین سفارش‌ها:\n\n" + message);
}

function beginAddProduct(chatId, userId) {
  sessions[userId] = { step: "add_name" };

  return bot.sendMessage(chatId, "نام محصول جدید را وارد کنید:");
}

function finishAddProduct(chatId, userId, photo) {
  const s = sessions[userId];

  const product = {
    id: Math.max(0, ...products.map(p => Number(p.id) || 0)) + 1,
    name: s.name,
    price: s.price,
    stock: s.stock,
    description: s.description,
    article: s.article,
    photo: photo || ""
  };

  products.push(product);
  saveData("products.json", products);
  delete sessions[userId];

  return bot.sendMessage(
    chatId,
    `✅ محصول با موفقیت اضافه شد.

نام: ${product.name}
قیمت: ${money(product.price)}
موجودی: ${product.stock}

عکس: ${product.photo ? "ثبت شد" : "ثبت نشد"}`,
    { reply_markup: adminMenu() }
  );
}

// شروع ربات
bot.onText(/\/start/, msg => {
  delete sessions[msg.from.id];

  return bot.sendMessage(
    msg.chat.id,
    `سلام 🌹

به ${STORE.name} خوش آمدید.

من دستیار فروشگاه هستم و می‌توانم در انتخاب محصولات و ثبت سفارش به شما کمک کنم.`,
    { reply_markup: mainMenu() }
  );
});

// شناسه کاربر
bot.onText(/\/myid/, msg => {
  return bot.sendMessage(
    msg.chat.id,
    `شناسه عددی شما: ${msg.from.id}`
  );
});

// تعیین اولین مدیر
bot.onText(/\/claimadmin/, msg => {
  const id = Number(msg.from.id);

  if ((process.env.ADMIN_IDS || "").trim()) {
    return bot.sendMessage(
      msg.chat.id,
      "مدیر از طریق فایل تنظیمات مشخص شده است."
    );
  }

  if (admins.length > 0) {
    return bot.sendMessage(
      msg.chat.id,
      "مدیر قبلاً تعیین شده است."
    );
  }

  admins.push(id);
  saveData("admin.json", admins);

  return bot.sendMessage(
    msg.chat.id,
    "✅ شما مدیر ربات شیرگاه شدید."
  );
});

// پنل مدیریت
bot.onText(/\/admin/, msg => {
  if (!isAdmin(msg.from.id)) {
    return bot.sendMessage(msg.chat.id, "شما دسترسی مدیریت ندارید.");
  }

  showAdmin(msg.chat.id);
});

// پیگیری سفارش
bot.onText(/\/myorders/, msg => {
  const userOrders = orders.filter(o => o.userId === msg.from.id);

  if (!userOrders.length) {
    return bot.sendMessage(msg.chat.id, "هنوز سفارشی ثبت نکرده‌اید.");
  }

  const message = userOrders.slice(-10).reverse().map(o =>
    `شماره: ${o.id}\nمحصول: ${o.product}\nتعداد: ${o.quantity}\nمبلغ: ${money(o.total)}\nوضعیت: ${o.status}`
  ).join("\n\n");

  return bot.sendMessage(msg.chat.id, "📦 سفارش‌های شما:\n\n" + message);
});

// انتخاب محصول و مقاله و سفارش
bot.on("callback_query", async query => {
  const chatId = query.message.chat.id;
  const userId = query.from.id;
  const data = query.data || "";

  try {
    if (data.startsWith("product:")) {
      const id = Number(data.split(":")[1]);
      const product = products.find(p => p.id === id);

      await bot.answerCallbackQuery(query.id);
      return showProduct(chatId, product);
    }

    if (data.startsWith("article:")) {
      const id = Number(data.split(":")[1]);
      const product = products.find(p => p.id === id);

      await bot.answerCallbackQuery(query.id);
      return showArticle(chatId, product);
    }

    if (data.startsWith("order:")) {
      const id = Number(data.split(":")[1]);

      await bot.answerCallbackQuery(query.id);
      return startOrder(chatId, userId, id);
    }

    await bot.answerCallbackQuery(query.id);
  } catch (error) {
    console.error("خطای دکمه:", error.message);
  }
});

// دریافت پیام‌ها
bot.on("message", msg => {
  if (!msg.text && !msg.photo) return;

  const chatId = msg.chat.id;
  const userId = msg.from.id;
  const text = (msg.text || "").trim();

  if (text.startsWith("/")) return;

  const s = sessions[userId];

  // ثبت عکس محصول توسط مدیر
  if (isAdmin(userId) && s?.step === "add_photo") {
    if (msg.photo && msg.photo.length) {
      const photo = msg.photo[msg.photo.length - 1].file_id;
      return finishAddProduct(chatId, userId, photo);
    }

    if (text === "بدون عکس") {
      return finishAddProduct(chatId, userId, "");
    }

    return bot.sendMessage(
      chatId,
      "لطفاً عکس محصول را ارسال کنید یا بنویسید: بدون عکس"
    );
  }

  // مراحل ثبت سفارش
  if (s?.step === "quantity") {
    const quantity = Number(text);

    if (!Number.isInteger(quantity) || quantity < 1 || quantity > 1000) {
      return bot.sendMessage(chatId, "تعداد معتبر وارد کنید.");
    }

    const product = products.find(p => p.id === s.productId);

    if (!product) {
      delete sessions[userId];
      return bot.sendMessage(chatId, "محصول پیدا نشد.");
    }

    if (typeof product.stock === "number" && quantity > product.stock) {
      return bot.sendMessage(chatId, `فقط ${product.stock} عدد موجود است. تعداد کمتری وارد کنید.`);
    }

    s.quantity = quantity;
    s.step = "customer_name";

    return bot.sendMessage(chatId, "نام و نام خانوادگی خود را وارد کنید:");
  }

  if (s?.step === "customer_name") {
    if (text.length < 2 || text.length > 80) {
      return bot.sendMessage(chatId, "لطفاً نام معتبر وارد کنید.");
    }

    s.customerName = text;
    s.step = "customer_phone";

    return bot.sendMessage(chatId, "شماره تماس خود را وارد کنید:");
  }

  if (s?.step === "customer_phone") {
    const phone = text.replace(/[\s-]/g, "");

    if (!/^\+?[0-9]{8,15}$/.test(phone)) {
      return bot.sendMessage(chatId, "شماره معتبر وارد کنید. مثال: 09123456789");
    }

    const product = products.find(p => p.id === s.productId);

    if (!product) {
      delete sessions[userId];
      return bot.sendMessage(chatId, "محصول دیگر موجود نیست.");
    }

    if (typeof product.stock === "number" && s.quantity > product.stock) {
      delete sessions[userId];
      return bot.sendMessage(chatId, "موجودی محصول تغییر کرده است. لطفاً دوباره سفارش دهید.");
    }

    const order = {
      id: Date.now(),
      userId,
      customerName: s.customerName,
      phone,
      product: product.name,
      productId: product.id,
      quantity: s.quantity,
      total: product.price * s.quantity,
      status: "در انتظار بررسی",
      date: new Date().toISOString()
    };

    orders.push(order);

    if (typeof product.stock === "number") {
      product.stock -= s.quantity;
      saveData("products.json", products);
    }

    saveData("orders.json", orders);
    delete sessions[userId];

    bot.sendMessage(
      chatId,
      `✅ سفارش شما ثبت شد.

شماره سفارش: ${order.id}
محصول: ${order.product}
تعداد: ${order.quantity}
مبلغ: ${money(order.total)}

💳 پرداخت: حضوری
وضعیت: در انتظار بررسی

از خرید شما سپاسگزاریم 🌹`,
      { reply_markup: mainMenu() }
    );

    const adminIds = [
      ...admins,
      ...(process.env.ADMIN_IDS || "")
        .split(",")
        .map(x => Number(x.trim()))
        .filter(Boolean)
    ];

    [...new Set(adminIds)].forEach(id => {
      bot.sendMessage(
        id,
        `🔔 سفارش جدید

شماره: ${order.id}
نام: ${order.customerName}
تلفن: ${order.phone}
محصول: ${order.product}
تعداد: ${order.quantity}
مبلغ: ${money(order.total)}`
      ).catch(() => {});
    });

    return;
  }

  // مراحل افزودن محصول توسط مدیر
  if (isAdmin(userId) && s?.step === "add_name") {
    if (text.length < 2 || text.length > 80) {
      return bot.sendMessage(chatId, "نام محصول معتبر وارد کنید.");
    }

    s.name = text;
    s.step = "add_price";

    return bot.sendMessage(chatId, "قیمت محصول را به تومان وارد کنید:");
  }

  if (isAdmin(userId) && s?.step === "add_price") {
    const price = Number(text);

    if (!Number.isSafeInteger(price) || price < 1) {
      return bot.sendMessage(chatId, "قیمت معتبر وارد کنید.");
    }

    s.price = price;
    s.step = "add_stock";

    return bot.sendMessage(chatId, "تعداد موجودی محصول را وارد کنید:");
  }

  if (isAdmin(userId) && s?.step === "add_stock") {
    const stock = Number(text);

    if (!Number.isInteger(stock) || stock < 0) {
      return bot.sendMessage(chatId, "موجودی باید عدد صفر یا بیشتر باشد.");
    }

    s.stock = stock;
    s.step = "add_description";

    return bot.sendMessage(chatId, "توضیح کوتاه محصول را وارد کنید:");
  }

  if (isAdmin(userId) && s?.step === "add_description") {
    s.description = text;
    s.step = "add_article";

    return bot.sendMessage(chatId, "مقاله و معرفی کامل محصول را وارد کنید:");
  }

  if (isAdmin(userId) && s?.step === "add_article") {
    s.article = text;
    s.step = "add_photo";

    return bot.sendMessage(
      chatId,
      "حالا عکس محصول را ارسال کنید.\nاگر عکس ندارید بنویسید: بدون عکس"
    );
  }

  // دستورات مدیریت
  if (isAdmin(userId)) {
    if (text === "➕ افزودن محصول") {
      return beginAddProduct(chatId, userId);
    }

    if (text === "📚 مدیریت محصولات") {
      return showAdminProducts(chatId);
    }

    if (text === "💰 تغییر قیمت") {
      sessions[userId] = { step: "change_price_id" };

      return bot.sendMessage(
        chatId,
        "شناسه محصول را وارد کنید:\n" +
        products.map(p => `${p.id}: ${p.name}`).join("\n")
      );
    }

    if (s?.step === "change_price_id") {
      const product = products.find(p => p.id === Number(text));

      if (!product) {
        return bot.sendMessage(chatId, "شناسه محصول پیدا نشد.");
      }

      s.productId = product.id;
      s.step = "change_price_value";

      return bot.sendMessage(chatId, "قیمت جدید را وارد کنید:");
    }

    if (s?.step === "change_price_value") {
      const price = Number(text);

      if (!Number.isSafeInteger(price) || price < 1) {
        return bot.sendMessage(chatId, "قیمت معتبر وارد کنید.");
      }

      const product = products.find(p => p.id === s.productId);

      if (!product) {
        delete sessions[userId];
        return bot.sendMessage(chatId, "محصول پیدا نشد.");
      }

      product.price = price;
      saveData("products.json", products);
      delete sessions[userId];

      return bot.sendMessage(chatId, "✅ قیمت تغییر کرد.");
    }

    if (text === "❌ حذف محصول") {
      sessions[userId] = { step: "delete_product" };

      return bot.sendMessage(
        chatId,
        "شناسه محصول برای حذف را وارد کنید:\n" +
        products.map(p => `${p.id}: ${p.name}`).join("\n")
      );
    }

    if (s?.step === "delete_product") {
      const id = Number(text);
      const oldLength = products.length;

      products = products.filter(p => p.id !== id);

      if (products.length === oldLength) {
        return bot.sendMessage(chatId, "محصول پیدا نشد.");
      }

      saveData("products.json", products);
      delete sessions[userId];

      return bot.sendMessage(chatId, "✅ محصول حذف شد.");
    }

    if (text === "📋 مشاهده سفارش‌ها") {
      return showOrders(chatId);
    }

    if (text === "🔙 منوی اصلی") {
      delete sessions[userId];

      return bot.sendMessage(
        chatId,
        "به منوی اصلی برگشتید.",
        { reply_markup: mainMenu() }
      );
    }
  }

  // منوی مشتری
  if (text === "🛍 محصولات فروشگاه" || text === "🛍 محصولات") {
    return showProducts(chatId);
  }

  if (text === "📝 ثبت سفارش") {
    if (!products.length) {
      return bot.sendMessage(chatId, "فعلاً محصولی برای سفارش ثبت نشده است.");
    }

    return showProducts(chatId);
  }

  if (text === "📦 پیگیری سفارش") {
    const userOrders = orders.filter(o => o.userId === userId);

    if (!userOrders.length) {
      return bot.sendMessage(chatId, "هنوز سفارشی ثبت نکرده‌اید.");
    }

    return bot.sendMessage(
      chatId,
      userOrders.slice(-10).reverse().map(o =>
        `شماره: ${o.id}\nمحصول: ${o.product}\nوضعیت: ${o.status}`
      ).join("\n\n")
    );
  }

  if (text === "📞 تماس با ما") return showContact(chatId);
  if (text === "📍 آدرس فروشگاه") return showAddress(chatId);
  if (text === "ℹ️ درباره ما") return showAbout(chatId);

  if (text === "🤖 راهنمای هوشمند") {
    sessions[userId] = { step: "smart" };

    return bot.sendMessage(
      chatId,
      "🤖 دستیار هوشمند شیرگاه فعال شد.\n\nدرباره قیمت، محصولات، ویژگی‌ها، مقاله‌ها، سفارش و فروشگاه سؤال کنید.\n\nبرای خروج، گزینه منوی اصلی را بزنید."
    );
  }

  // پاسخ‌گویی هوشمند
  if (sessions[userId]?.step === "smart") {
    return bot.sendMessage(chatId, smart.answer(text));
  }

  // سؤال درباره محصول حتی بیرون از راهنمای هوشمند
  const smartAnswer = smart.answer(text);

  if (
    smartAnswer &&
    !smartAnswer.includes("متوجه سؤال شما نشدم")
  ) {
    return bot.sendMessage(chatId, smartAnswer);
  }

  return bot.sendMessage(
    chatId,
    "برای استفاده از خدمات، یکی از گزینه‌های منوی پایین را انتخاب کنید.",
    { reply_markup: mainMenu() }
  );
});


// خطاهای ارتباطی تلگرام
bot.on("polling_error", error => {
  console.error("خطای ارتباط با تلگرام:", error.message);
});

// سرور HTTP مخصوص Render
const PORT = process.env.PORT || 3000;

const server = http.createServer((req, res) => {
  if (req.url === "/health") {
    res.writeHead(200, {
      "Content-Type": "application/json; charset=utf-8"
    });

    return res.end(JSON.stringify({
      status: "online",
      service: "Shirgah Telegram Bot",
      bot: "running"
    }));
  }

  res.writeHead(200, {
    "Content-Type": "text/plain; charset=utf-8"
  });

  res.end("Shirgah Telegram Bot is running.");
});

server.listen(PORT, "0.0.0.0", () => {
  console.log(`HTTP Server running on port ${PORT}`);
  console.log("ربات تلگرام شیرگاه روشن شد.");
});

// ثبت خطاهای پیش‌بینی‌نشده
process.on("unhandledRejection", error => {
  console.error("خطای پیش‌بینی‌نشده:", error);
});
