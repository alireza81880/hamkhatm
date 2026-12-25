# هم‌ختم (HamKhatm)

زیرساخت ساده، سریع و زنده برای برگزاری **ختم قرآن، صلوات، زیارت و اهداف جمعی معنوی** — به‌صورت تک‌Worker روی **Cloudflare Workers + D1 + KV** و سازگار با **برنامک ایتا (WebView)** و **مرورگر عادی**.

> **بدون قفل ورود در مرورگر:** اگر پروژه را در مرورگر عادی باز کنید، خودکار در حالت پیش‌نمایش محلی (`localStorage`) با داده‌های نمونهٔ واقعی اجرا می‌شود. وقتی از داخل ایتا باز شود، احراز هویت رسمی HMAC-SHA256 سمت سرور فعال می‌گردد.

---

## امکانات کلیدی
- **ساخت ختم از قالب:** قرآن ۳۰ جزء، صلوات شمارشی، چلهٔ زیارت عاشورا/دعای فرج، تسبیحات و هدف بخش‌بندی‌شدهٔ سفارشی
- **برداشتن و پیگیری سهم:** گرید جزءها (آزاد / برداشته‌شده / انجام‌شده) یا تعهد عددی با بازخورد آنی (Optimistic UI)
- **حلقهٔ پیشرفت زنده:** SVG اختصاصی با ۳۰ نشانگر جزء، اعداد `tabular-nums` و انیمیشن نرم `ease-out`
- **داشبورد من:** تب‌های سهم‌های فعال، ساخته‌های من و تاریخچه
- **صفحهٔ جشن پایان ختم:** دعای پایانی، کانفتی سبک CSS و اشتراک متنی
- **یادآوری اختیاری و گزارش تخلف:** Cron هر ۳۰ دقیقه با سقف ۱ پیام/کاربر/روز و فیلتر واژگان/اطلاعات مالی غیرمجاز
- **Prototype Picker مجزا:** برای مقایسهٔ ۳ جهت طراحی کارت ختم (Quiet / Tactical / Editorial) آدرس `/?proto=1` را باز کنید (کلیدهای `1–3`، `←/→` و `R`).

---

## استک فنی
| بخش | تکنولوژی |
|---|---|
| فرانت‌اند | Svelte 5 (Runes) + Vite 6 + Tailwind CSS 4 |
| بک‌اند | Hono روی Cloudflare Workers (تک‌دامنه، بدون CORS) |
| دیتابیس | Cloudflare D1 (SQLite) |
| نشست و Rate-Limit | Cloudflare KV |
| زمان‌بندی | Cloudflare Cron Triggers (`*/30 * * * *`) |

---

## اجرای محلی (سریع‌ترین روش)

### پیش‌نیاز
- Node.js نسخه ۱۸ یا بالاتر

### ۱. کلون و نصب وابستگی‌ها
```bash
git clone https://github.com/alireza81880/hamkhatm.git
cd hamkhatm
npm install
```

### ۲. اجرای فرانت‌اند (با حالت پیش‌نمایش محلی)
```bash
npm run dev
```
سپس آدرس `http://localhost:5173` را باز کنید.
- برنامهٔ اصلی: `http://localhost:5173/`
- مقایسهٔ ۳ طرح کارت ختم: `http://localhost:5173/?proto=1`

### ۳. اجرای کامل به‌همراه Cloudflare Worker و D1 محلی
```bash
npm run db:migrate:local
npm run build
npx wrangler dev --port 8787
```
سپس `http://127.0.0.1:8787` را باز کنید.

---

## استقرار روی Cloudflare

راهنمای کامل در [DEPLOY.md](DEPLOY.md) قرار دارد. خلاصهٔ دستورات:

```bash
# 1. لاگین
npx wrangler login

# 2. ساخت D1 و KV
npx wrangler d1 create hamkhatm-db
npx wrangler kv namespace create KV
# مقادیر database_id و id را در wrangler.jsonc قرار دهید.

# 3. اعمال مایگریشن‌ها و قالب‌های اولیه روی دیتابیس اصلی
npx wrangler d1 migrations apply hamkhatm-db --remote

# 4. تنظیم توکن برنامک ایتا (از @myminiapp_app)
npx wrangler secret put EITAA_TOKEN

# 5. بیلد و دیپلوی
npm run build
npx wrangler deploy
```

> **نکتهٔ مهم:** در ایران دامنه‌های `workers.dev` ممکن است در دسترس نباشند؛ یک دامنهٔ اختصاصی غیر `.ir` (مثل `.com` یا `.app`) روی Cloudflare به Worker متصل کنید و HTTPS را بدون ریدایرکت تنظیم نمایید.

---

## ساختار پروژه
```text
├── src/
│   ├── routes/         # Home, Templates, Create, KhatmDetail, Me, Done, Settings
│   ├── components/     # KhatmRing, MiniRing, BottomNav, Icon, ToastHost
│   ├── lib/            # api, demo-db, eitaa SDK wrapper, store, format
│   ├── prototypes/     # HeroCardPicker (/?proto=1)
│   └── app.css         # توکن‌های رنگی، انیمیشن‌های ease-out و reduced-motion
├── worker/
│   ├── index.ts        # روتر Hono و سرو فایل‌های استاتیک
│   ├── auth.ts         # اعتبارسنجی HMAC-SHA256، نشست KV و Rate-Limit
│   ├── eitaa.ts        # ارسال پیام ایتا با Circuit Breaker
│   ├── cron.ts         # یادآوری‌های opt-in و آمار روزانه
│   └── validate.ts     # اسکیماهای Zod و فیلتر محتوای غیرمجاز
├── migrations/         # اسکیمای D1 و Seed قالب‌ها
├── public/_headers     # هدرهای امنیتی سازگار با iframe ایتا
├── wrangler.jsonc      # تنظیمات Cloudflare Workers
├── openapi-spec.yaml   # مستندات کامل API
└── DEPLOY.md           # راهنمای گام‌به‌گام استقرار
```

---

## اسکریپت‌های مفید
- `npm run dev` — اجرای سریع Vite روی لوکال
- `npm run build` — ساخت نسخهٔ نهایی در `./dist`
- `npm run check` — بررسی تایپ‌های Svelte و Worker
- `npm run db:migrate:local` — اعمال مایگریشن‌ها روی D1 محلی
- `npm run db:migrate:remote` — اعمال مایگریشن‌ها روی D1 اصلی
- `npm run deploy` — بیلد و استقرار روی Cloudflare
