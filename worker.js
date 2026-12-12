
const STORE = {
  name: "فروشگاه و لبنیات شیرگاه",
  phone: "09124975316",
  phone2: "09191769282",
  email: "rm777pars@gmail.com",
  address: "علی‌آباد طپانچه، اسلامشهر، استان تهران",
  map: "https://www.google.com/maps/search/?api=1&query=Aliabad+Tapancheh%2C+Islamshahr%2C+Tehran%2C+Iran"
};

const SEED_PRODUCTS = [
  {id:1,name:"شیر محلی",price:35000,stock:20,description:"شیر تازه و خوش‌طعم",article:"شیر محلی یکی از محصولات پرطرفدار لبنی است. در یخچال نگهداری شود."},
  {id:2,name:"ماست محلی",price:60000,stock:20,description:"ماست محلی با طعم سنتی",article:"ماست محلی یکی از فرآورده‌های لبنی پرمصرف است. در یخچال نگهداری شود."},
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
    ["🔙 منوی اصلی"]
  ],
  resize_keyboard: true
};

function money(value) {
  return Number(value).toLocaleString("fa-IR") + " تومان";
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

  if (!result.ok) {
    console.error("Telegram API error:", result.description);
  }

  return result;
}

async function send(env, chatId, text, extra = {}) {
  return telegram(env, "sendMessage", {
    chat_id: chatId,
    text,
    ...extra
  });
}

async function setupDB(db) {
  await db.batch([
    db.prepare(`CREATE TABLE IF NOT EXISTS products (
      id INTEGER PRIMARY KEY,
      name TEXT NOT NULL,
      price INTEGER NOT NULL,
      stock INTEGER DEFAULT 0,
      description TEXT DEFAULT '',
      article TEXT DEFAULT '',
      photo TEXT DEFAULT ''
    )`),
    db.prepare(`CREATE TABLE IF NOT EXISTS orders (
      id INTEGER PRIMARY KEY,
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

  const count = await db.prepare(
    "SELECT COUNT(*) AS total FROM products"
  ).first();

  if (count.total === 0) {
    for (const p of SEED_PRODUCTS) {
      await db.prepare(`
        INSERT OR IGNORE INTO products
        (id,name,price,stock,description,article)
        VALUES (?,?,?,?,?,?)
      `).bind(
        p.id,p.name,p.price,p.stock,p.description,p.article
      ).run();
    }
  }
}

async function isAdmin(env, id) {
  const ids = (env.ADMIN_IDS || "")
    .split(",")
    .map(x => x.trim());

  if (ids.includes(String(id))) return true;

  const result = await env.DB.prepare(
    "SELECT user_id FROM admins WHERE user_id = ?"
  ).bind(id).first();

  return !!result;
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
    INSERT OR REPLACE INTO sessions (user_id,data)
    VALUES (?,?)
  `).bind(id,JSON.stringify(data)).run();
}

async function clearSession(db, id) {
  await db.prepare(
    "DELETE FROM sessions WHERE user_id = ?"
  ).bind(id).run();
}

async function getProducts(db) {
  const result = await db.prepare(
    "SELECT * FROM products ORDER BY id"
  ).all();

  return result.results || [];
}

async function showProducts(env, chatId) {
  const products = await getProducts(env.DB);

  if (!products.length) {
    return send(env,chatId,"هنوز محصولی ثبت نشده است.",{
      reply_markup:mainMenu
    });
  }

  const keyboard = products.map(p => [{
    text:`${p.name} | ${money(p.price)}`,
    callback_data:`product:${p.id}`
  }]);

  return send(
    env,
    chatId,
    "🥛 محصولات فروشگاه شیرگاه\n\nبرای مشاهده جزئیات محصول انتخاب کنید:",
    {reply_markup:{inline_keyboard:keyboard}}
  );
}

async function showProduct(env,chatId,id) {
  const p = await env.DB.prepare(
    "SELECT * FROM products WHERE id = ?"
  ).bind(id).first();

  if (!p) return send(env,chatId,"محصول پیدا نشد.");

  const text =
    `🥛 ${p.name}\n\n${p.description}\n\n`+
    `💰 قیمت: ${money(p.price)}\n`+
    `📦 موجودی: ${p.stock}\n\n`+
    `برای اطلاعات بیشتر مقاله را انتخاب کنید.`;

  const keyboard = {
    inline_keyboard:[
      [{text:"📝 مقاله و معرفی محصول",callback_data:`article:${id}`}],
      [{text:"🛒 ثبت سفارش",callback_data:`order:${id}`}]
    ]
  };

  if (p.photo) {
    return telegram(env,"sendPhoto",{
      chat_id:chatId,
      photo:p.photo,
      caption:text,
      reply_markup:keyboard
    });
  }

  return send(env,chatId,text,{reply_markup:keyboard});
}

async function handleCallback(env,query) {
  const chatId = query.message.chat.id;
  const userId = query.from.id;
  const data = query.data || "";

  await telegram(env,"answerCallbackQuery",{
    callback_query_id:query.id
  });

  const [action,value] = data.split(":");

  if (action === "product") {
    return showProduct(env,chatId,Number(value));
  }

  if (action === "article") {
    const p = await env.DB.prepare(
      "SELECT * FROM products WHERE id = ?"
    ).bind(Number(value)).first();

    if (!p) return send(env,chatId,"محصول پیدا نشد.");

    return send(
      env,
      chatId,
      `📖 معرفی کامل ${p.name}\n\n${p.article || "مقاله‌ای ثبت نشده است."}\n\nقیمت: ${money(p.price)}`
    );
  }

  if (action === "order") {
    const p = await env.DB.prepare(
      "SELECT * FROM products WHERE id = ?"
    ).bind(Number(value)).first();

    if (!p || p.stock <= 0) {
      return send(env,chatId,"این محصول فعلاً موجود نیست.");
    }

    await setSession(env.DB,userId,{
      step:"quantity",
      productId:p.id
    });

    return send(
      env,
      chatId,
      `🛒 سفارش ${p.name}\nقیمت هر واحد: ${money(p.price)}\n\nتعداد موردنظر را وارد کنید.`
    );
  }
}

function smartAnswer(question,products) {
  const q = question.toLowerCase()
    .replace(/[يى]/g,"ی")
    .replace(/ك/g,"ک");

  if (/سلام|درود|صبح بخیر/.test(q)) {
    return "سلام و خوش آمدید 🌹\nمن دستیار فروشگاه لبنیات شیرگاه هستم.";
  }

  if (/آدرس|کجا هستید/.test(q)) {
    return `📍 ${STORE.address}\n${STORE.map}`;
  }

  if (/تماس|تلفن|شماره/.test(q)) {
    return `📞 ${STORE.phone}\n${STORE.phone2}\n${STORE.email}`;
  }

  if (/محصولات|چه دارید|چی دارید/.test(q)) {
    return "🥛 محصولات فروشگاه:\n\n" +
      products.map(p=>`${p.name}: ${money(p.price)}`).join("\n");
  }

  const product = products.find(p =>
    q.includes(p.name.toLowerCase())
  );

  if (product) {
    if (/قیمت|چنده|چند است/.test(q)) {
      return `💰 قیمت ${product.name}: ${money(product.price)}`;
    }

    if (/مقاله|معرفی|توضیح/.test(q)) {
      return `📖 ${product.name}\n\n${product.description}\n\n${product.article}`;
    }

    return `🥛 ${product.name}\n${product.description}\n💰 ${money(product.price)}`;
  }

  return "🌹 می‌توانید درباره محصولات، قیمت‌ها، سفارش‌ها و آدرس فروشگاه از من سؤال کنید.";
}

async function handleMessage(env,msg) {
  const chatId = msg.chat.id;
  const userId = msg.from.id;
  const text = (msg.text || "").trim();
  const admin = await isAdmin(env,userId);

  if (text === "/start") {
    await clearSession(env.DB,userId);

    return send(env,chatId,
      `سلام 🌹\n\nبه ${STORE.name} خوش آمدید.\nمن دستیار فروشگاه هستم.`,
      {reply_markup:mainMenu}
    );
  }

  if (text === "/myid") {
    return send(env,chatId,`شناسه عددی شما: ${userId}`);
  }

  if (text === "/admin") {
    if (!admin) return send(env,chatId,"شما دسترسی مدیریت ندارید.");

    return send(env,chatId,"⚙️ پنل مدیریت شیرگاه",{
      reply_markup:adminMenu
    });
  }

  if (text === "/myorders" || text === "📦 پیگیری سفارش") {
    const rows = await env.DB.prepare(
      "SELECT * FROM orders WHERE user_id = ? ORDER BY id DESC LIMIT 10"
    ).bind(userId).all();

    if (!rows.results.length) {
      return send(env,chatId,"هنوز سفارشی ثبت نکرده‌اید.");
    }

    const output = rows.results.map(o =>
      `شماره: ${o.id}\nمحصول: ${o.product}\nتعداد: ${o.quantity}\nمبلغ: ${money(o.total)}\nوضعیت: ${o.status}`
    ).join("\n\n");

    return send(env,chatId,"📦 سفارش‌های شما:\n\n"+output);
  }

  const session = await getSession(env.DB,userId);

  if (session) {
    if (session.step === "quantity") {
      const quantity = Number(text);

      if (!Number.isInteger(quantity) || quantity < 1 || quantity > 1000) {
        return send(env,chatId,"لطفاً تعداد معتبر وارد کنید.");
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
      const phone = text.replace(/[\s-]/g,"");

      if (!/^\+?[0-9]{8,15}$/.test(phone)) {
        return send(env,chatId,"شماره تماس معتبر وارد کنید.");
      }

      const p = await env.DB.prepare(
        "SELECT * FROM products WHERE id = ?"
      ).bind(session.productId).first();

      if (!p || p.stock < session.quantity) {
        await clearSession(env.DB,userId);
        return send(env,chatId,"موجودی محصول کافی نیست.");
      }

      const total = p.price * session.quantity;
      const now = new Date().toISOString();

      const result = await env.DB.prepare(`
        INSERT INTO orders
        (user_id,customer_name,phone,product,product_id,quantity,total,created_at)
        VALUES (?,?,?,?,?,?,?,?)
      `).bind(
        userId,session.customerName,phone,p.name,p.id,
        session.quantity,total,now
      ).run();

      await env.DB.prepare(
        "UPDATE products SET stock = stock - ? WHERE id = ?"
      ).bind(session.quantity,p.id).run();

      await clearSession(env.DB,userId);

      await send(env,chatId,
        `✅ سفارش شما ثبت شد.\n\nشماره سفارش: ${result.meta.last_row_id}\nمحصول: ${p.name}\nتعداد: ${session.quantity}\nمبلغ: ${money(total)}\n\nپرداخت: حضوری\nوضعیت: در انتظار بررسی`,
        {reply_markup:mainMenu}
      );

      const adminIds = (env.ADMIN_IDS || "")
        .split(",").map(x=>x.trim()).filter(Boolean);

      for (const id of adminIds) {
        await send(env,id,
          `🔔 سفارش جدید\n\nشماره: ${result.meta.last_row_id}\nنام: ${session.customerName}\nتلفن: ${phone}\nمحصول: ${p.name}\nتعداد: ${session.quantity}\nمبلغ: ${money(total)}`
        );
      }

      return;
    }
  }

  if (text === "🛍 محصولات فروشگاه" || text === "📝 ثبت سفارش") {
    return showProducts(env,chatId);
  }

  if (text === "🤖 راهنمای هوشمند") {
    return send(env,chatId,"سؤال خود را درباره محصولات، قیمت‌ها یا فروشگاه بنویسید.");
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
    const products = await getProducts(env.DB);

    const output = products.map(p =>
      `${p.id}: ${p.name} | ${money(p.price)} | موجودی: ${p.stock}`
    ).join("\n");

    return send(env,chatId,"📚 محصولات:\n\n"+(output || "محصولی وجود ندارد."),{
      reply_markup:adminMenu
    });
  }

  if (admin && text === "📋 مشاهده سفارش‌ها") {
    const rows = await env.DB.prepare(
      "SELECT * FROM orders ORDER BY id DESC LIMIT 20"
    ).all();

    const output = rows.results.map(o =>
      `شماره: ${o.id}\nنام: ${o.customer_name}\nتلفن: ${o.phone}\nمحصول: ${o.product}\nتعداد: ${o.quantity}\nمبلغ: ${money(o.total)}\nوضعیت: ${o.status}`
    ).join("\n\n");

    return send(env,chatId,"📋 سفارش‌ها:\n\n"+(output || "سفارشی وجود ندارد."));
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
    if (request.method === "GET") {
      return new Response("Shirgah Telegram Worker is running.");
    }

    if (request.method !== "POST") {
      return new Response("Method not allowed",{status:405});
    }

    if (!env.DB || !env.TELEGRAM_BOT_TOKEN || !env.WEBHOOK_SECRET) {
      return new Response("Worker configuration incomplete",{status:500});
    }

    const secret = request.headers.get("X-Telegram-Bot-Api-Secret-Token");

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
    } catch (error) {
      console.error("Worker error:",error);
      return new Response("Internal error",{status:500});
    }
  }
};
