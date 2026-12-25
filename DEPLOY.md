# راهنمای استقرار «هم‌ختم» روی Cloudflare

این پروژه به‌صورت **تک‌Worker** روی Cloudflare اجرا می‌شود: هم فرانت‌اند (`./dist`) و هم API (`/api/v1/*`) از یک دامنه سرو می‌شوند.

## پیش‌نیازها
- حساب Cloudflare و یک دامنهٔ غیر `.ir` (مثل `.com`، `.app`، `.online`) متصل به Cloudflare
- توکن برنامه از `@myminiapp_app` در ایتا

## مراحل استقرار (به ترتیب)

### ۱. نصب وابستگی‌ها (اگر انجام نشده)
```bash
npm install
```

### ۲. لاگین در Wrangler
```bash
npx wrangler login
```

### ۳. ساخت دیتابیس D1 و فضای KV
```bash
npx wrangler d1 create hamkhatm-db
npx wrangler kv namespace create KV
```
مقادیر `database_id` و `id` خروجی را در فایل `wrangler.jsonc` جایگزین مقادیر `REPLACE_WITH_YOUR_...` کنید.

### ۴. اعمال Migrationها و Seed قالب‌ها
```bash
npx wrangler d1 migrations apply hamkhatm-db --remote
```

### ۵. تنظیم توکن ایتا (Secret)
```bash
npx wrangler secret put EITAA_TOKEN
```

### ۶. ساخت و استقرار (Build + Deploy)
```bash
npm run build
npx wrangler deploy
```

### ۷. اتصال دامنه اختصاصی
در پنل Cloudflare به مسیر:
`Workers & Pages → hamkhatm → Settings → Domains & Routes → Add`
دامنهٔ اختصاصی خود را اضافه کنید (مثلاً `hamkhatm.example.com`).
> نکته: در ایران `workers.dev` فیلتر است؛ حتماً دامنه اختصاصی ثبت کنید و بدون ریدایرکت (No Redirect) HTTPS باشد.

### ۸. تست محلی
برای تست روی سیستم خودتان:
```bash
npm run db:migrate:local
npm run build
npx wrangler dev
```
سپس با یک `initData` امضاشده با همان `EITAA_TOKEN` (در `.dev.vars`) می‌توانید API و فرانت‌اند را تست کنید.

### ۹. تنظیمات برنامه در ایتا (`@myminiapp_app`)
- آدرس برنامک: `https://hamkhatm.YOUR-DOMAIN.com`
- متغیر `APP_URL` در `wrangler.jsonc` را نیز با یوزرنیم برنامک خود هماهنگ کنید.
