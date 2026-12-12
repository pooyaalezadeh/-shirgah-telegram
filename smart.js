
const fs = require("fs");
const path = require("path");

const file = path.join(__dirname, "data", "products.json");

function normalize(text = "") {
  return text
    .toLowerCase()
    .replace(/[يى]/g, "ی")
    .replace(/ك/g, "ک")
    .replace(/[۰-۹]/g, d => "۰۱۲۳۴۵۶۷۸۹".indexOf(d))
    .replace(/[٠-٩]/g, d => "٠١٢٣٤٥٦٧٨٩".indexOf(d))
    .replace(/[^\p{L}\p{N}\s]/gu, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function getProducts() {
  try {
    return JSON.parse(fs.readFileSync(file, "utf8"));
  } catch {
    return [];
  }
}

function money(price) {
  return Number(price).toLocaleString("fa-IR") + " تومان";
}

function findProduct(question, products) {
  const q = normalize(question);

  return products.find(p => {
    const name = normalize(p.name);
    return q.includes(name) || name.split(" ").some(
      word => word.length > 2 && q.includes(word)
    );
  });
}

function answer(question) {
  const q = normalize(question);
  const products = getProducts();

  if (!q) return "لطفاً سؤالتان را بنویسید.";

  if (/سلام|درود|صبح بخیر|عصر بخیر|شب بخیر/.test(q)) {
    return "سلام و خوش آمدید 🌹\nمن دستیار هوشمند فروشگاه لبنیات شیرگاه هستم. درباره محصولات، قیمت‌ها و سفارش‌ها هر سؤالی دارید بپرسید.";
  }

  if (/خداحافظ|فعلا|خدانگهدار/.test(q)) {
    return "از همراهی شما سپاسگزاریم 🌹 امیدواریم دوباره میزبان شما باشیم.";
  }

  if (/آدرس|کجا هستید|موقعیت فروشگاه/.test(q)) {
    return "📍 آدرس فروشگاه لبنیات شیرگاه:\nعلی‌آباد طپانچه، اسلامشهر، استان تهران\nنقشه:\nhttps://www.google.com/maps/search/?api=1&query=Aliabad+Tapancheh%2C+Islamshahr%2C+Tehran%2C+Iran";
  }

  if (/تماس|تلفن|شماره|ارتباط/.test(q)) {
    return "📞 تماس با فروشگاه شیرگاه:\n09124975316\n09191769282\nایمیل: rm777pars@gmail.com";
  }

  if (/پرداخت|کارت به کارت|آنلاین/.test(q)) {
    return "پرداخت سفارش‌ها در فروشگاه شیرگاه به‌صورت حضوری انجام می‌شود.";
  }

  if (/محصولات|چه دارید|چی دارید|لیست کالا/.test(q)) {
    if (!products.length) return "هنوز محصولی در فروشگاه ثبت نشده است.";

    return "🥛 محصولات فروشگاه شیرگاه:\n\n" +
      products.map(p =>
        `• ${p.name}\nقیمت: ${money(p.price)}\nموجودی: ${p.stock ?? "نامشخص"}`
      ).join("\n\n") +
      "\n\nبرای اطلاعات بیشتر نام محصول را بپرسید.";
  }

  if (/قیمت|چنده|چند است|چند تومنه/.test(q)) {
    const product = findProduct(q, products);

    if (!product) {
      return "نام محصول موردنظر را هم بنویسید تا قیمت آن را اعلام کنم.";
    }

    return `💰 قیمت ${product.name}: ${money(product.price)}\nبرای ثبت سفارش از منوی ثبت سفارش استفاده کنید.`;
  }

  const product = findProduct(q, products);

  if (product) {
    if (/موجود|دارید|هست/.test(q) && product.stock !== undefined) {
      return product.stock > 0
        ? `بله، ${product.name} موجود است. تعداد موجود: ${product.stock}`
        : `متأسفانه ${product.name} فعلاً موجود نیست.`;
    }

    if (/مقاله|توضیح|معرفی|ویژگی|خاصیت|نگهداری|مصرف/.test(q)) {
      return `📖 معرفی ${product.name}\n\n${product.description || ""}\n\n${product.article || "برای این محصول هنوز مقاله‌ای ثبت نشده است."}\n\nقیمت: ${money(product.price)}`;
    }

    return `🥛 ${product.name}\n\n${product.description || ""}\n\n💰 قیمت: ${money(product.price)}\n\nبرای مطالعه معرفی محصول بنویسید: معرفی ${product.name}`;
  }

  if (/سفارش|خرید|چطور بخرم/.test(q)) {
    return "برای خرید، گزینه 📝 ثبت سفارش را از منوی اصلی انتخاب کنید. سپس محصول و تعداد موردنظر را مشخص کنید.";
  }

  if (/ممنون|متشکرم|مرسی/.test(q)) {
    return "خواهش می‌کنم 🌹 خوشحالیم که در خدمت شما هستیم.";
  }

  return "🌹 متوجه سؤال شما نشدم.\nمی‌توانید درباره این موارد سؤال کنید:\n• محصولات فروشگاه\n• قیمت شیر، ماست، پنیر و سایر محصولات\n• معرفی و ویژگی محصولات\n• نحوه نگهداری\n• ثبت سفارش\n• آدرس و تلفن فروشگاه\n\nاگر نام محصول را بنویسید، اطلاعات آن را در اختیارتان می‌گذارم.";
}

module.exports = { answer };
