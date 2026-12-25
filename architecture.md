# Architecture — هم‌ختم روی Cloudflare
تک‌Worker: هم استاتیک (Svelte build) هم API (Hono) → یک دامنه، بدون CORS، بدون ریدایرکت.

## 1. توپولوژی
[ایتا WebView] → https://hamkhatm.<domain> (Worker)
  ├─ assets: ./dist (Svelte5+Vite+Tailwind4)
  ├─ /api/v1/* : Hono on Workers
  ├─ D1 (SQLite): users/khatms/parts/claims/activity/reminders/reports/templates
  ├─ KV: sessions + rate-limit counters
  └─ Cron */30: یادآوری‌ها + rollup آمار
[Worker] → https://eitaayar.ir/api/app/sendMessage (خوش‌آمد/یادآوری/تبریک)

## 2. چرا این استک
- سرعت: edge + استاتیک کوچک؛ Svelte runtime ندارد → باندل ≤60KB gz.
- سادگی تسک ۴۸h: افزودن فیچر = route+query+کامپوننت؛ بدون build جدا/سرور جدا.
- امنیت: WebCrypto HMAC؛ D1 bindings پارامتری (بدون SQLi)؛ escape خودکار Svelte (XSS).

## 3. احراز هویت (الزام ایتا)
initData → data-check-string (کلیدها sorted، join '\n'، بدون hash)
secret = HMAC_SHA256(key="WebAppData", msg=PROGRAM_TOKEN)
expect = hex(HMAC_SHA256(key=secret, msg=data_check_string)) == hash
رد اگر auth_date > 3600s. سپس session token تصادفی در KV (TTL 7d) → Bearer.
start_param فقط از initData امضاشده خوانده شود (نه از URL کلاینت).
توکن برنامه از @myminiapp_app → `wrangler secret put EITAA_TOKEN`.
(اسکیما را با مستند «احراز هویت با hash» در developer.eitaa.com تطبیق نهایی بده.)

## 4. اسکیمای D1 (migrations/0001_init.sql)
CREATE TABLE users(id INTEGER PRIMARY KEY, first_name TEXT, last_name TEXT, username TEXT,
 photo_url TEXT, allows_write INTEGER DEFAULT 0, welcomed INTEGER DEFAULT 0,
 created_at INTEGER, last_seen INTEGER);
CREATE TABLE khatms(id TEXT PRIMARY KEY, owner_id INTEGER REFERENCES users(id),
 type TEXT CHECK(type IN ('quran30','count','custom_slots')), title TEXT, niyat TEXT,
 description TEXT, target_count INTEGER, unit TEXT, deadline INTEGER,
 status TEXT DEFAULT 'open' CHECK(status IN ('open','completed','closed','cancelled')),
 created_at INTEGER, completed_at INTEGER);
CREATE TABLE parts(id INTEGER PRIMARY KEY AUTOINCREMENT, khatm_id TEXT REFERENCES khatms(id),
 idx INTEGER, label TEXT, status TEXT DEFAULT 'free' CHECK(status IN ('free','claimed','done')),
 UNIQUE(khatm_id, idx));
CREATE TABLE claims(id TEXT PRIMARY KEY, khatm_id TEXT, user_id INTEGER,
 part_id INTEGER UNIQUE REFERENCES parts(id), pledged INTEGER DEFAULT 0, done INTEGER DEFAULT 0,
 state TEXT DEFAULT 'active' CHECK(state IN ('active','done','released')),
 created_at INTEGER, done_at INTEGER);
CREATE INDEX idx_claims_khatm ON claims(khatm_id); CREATE INDEX idx_khatms_owner ON khatms(owner_id);
CREATE TABLE activity(id INTEGER PRIMARY KEY AUTOINCREMENT, khatm_id TEXT, user_id INTEGER,
 kind TEXT, meta TEXT, created_at INTEGER);
CREATE TABLE reminders(user_id INTEGER, khatm_id TEXT, enabled INTEGER DEFAULT 1,
 last_sent INTEGER DEFAULT 0, PRIMARY KEY(user_id,khatm_id));
CREATE TABLE reports(id INTEGER PRIMARY KEY AUTOINCREMENT, khatm_id TEXT, reporter_id INTEGER,
 reason TEXT, created_at INTEGER);
CREATE TABLE templates(id TEXT PRIMARY KEY, type TEXT, title TEXT, unit TEXT,
 target_count INTEGER, parts_json TEXT, description TEXT);
-- progress: slot-mode = done(parts)/total(parts)؛ count-mode = SUM(claims.done)/target_count

## 5. ساختار ریپو
hamkhatm/
 ├─ src/ (Svelte: routes/{home,khatm,create,templates,me,done,settings}, lib/{api,ring,store,router})
 ├─ worker/ (index.ts, routes/*, auth.ts, eitaa.ts, cron.ts, validate.ts)
 ├─ migrations/ • public/ (fonts/vazirmatn-subset.woff2) • wrangler.jsonc • openapi-spec.yaml

## 6. wrangler.jsonc
{
 "name":"hamkhatm", "main":"worker/index.ts", "compatibility_date":"2026-12-01",
 "assets":{"directory":"./dist","not_found_handling":"single-page-application"},
 "routes":[{"pattern":"hamkhatm.YOUR-DOMAIN.com","custom_domain":true}],
 "d1_databases":[{"binding":"DB","database_name":"hamkhatm-db","database_id":"<ID>"}],
 "kv_namespaces":[{"binding":"KV","id":"<ID>"}],
 "triggers":{"crons":["*/30 * * * *"]},
 "vars":{"MAX_AUTH_AGE":"3600","REMINDER_PER_DAY":"1"}
}

## 7. دستورات دیپلوی (به‌ترتیب)
1  npm create vite@latest frontend -- --template svelte-ts   (یا اسکلت آماده)
2  npm i hono zod ; npm i -D wrangler tailwindcss @tailwindcss/vite
3  npx wrangler login            (دشبورد CF ممکن است از IP ایران باز نشود؛ یک‌بار خارج از ایران)
4  npx wrangler d1 create hamkhatm-db        → database_id را در wrangler.jsonc بگذار
5  npx wrangler kv namespace create KV       → id را بگذار
6  npx wrangler d1 migrations apply hamkhatm-db --remote
7  npx wrangler secret put EITAA_TOKEN       (توکن برنامه از @myminiapp_app)
8  npm run build && npx wrangler deploy
9  دامنه اختصاصی: Dashboard→Worker→Settings→Domains→Add (یا routes بالا).
   ⚠ workers.dev/pages.dev در ایران فیلتر است → فقط دامنه اختصاصی را ثبت کن.
   ⚠ دامنه .ir روی Cloudflare پشتیبانی نمی‌شود (.com/.app/.online بگیر).
   ⚠ apex و www هر دو سرو شوند ولی ریدایرکت نکن (الزام ایتا: بدون redirect).
10 در @myminiapp_app: برنامه بساز → آدرس دکمه = https://hamkhatm.YOUR-DOMAIN.com (HTTPS، بدون ریدایرکت)
11 تست: اندروید + دسکتاپ + وب ایتا؛ BackButton؛ خوش‌آمد؛ حلقه؛ claim race.
12 لاگ زنده: npx wrangler tail ؛ لوکال: npx wrangler dev

## 8. یکپارچه‌سازی ایتا
- خوش‌آمد/یادآوری: POST https://eitaayar.ir/api/app/sendMessage {token,chat_id,text(Markdown)}
  فقط اگر allows_write؛ سقف اعتبار روزانه → صف در KV؛ Breaker: اگر ok:false دو بار، skip.
- خوش‌آمد (یک‌بار): «سلام {name} 🌿 به هم‌ختم خوش آمدی... لینک بازگشت»
- یادآوری: «⏳ ختم «{title}» به مهلت نزدیک است. سهم تو هنوز باز است: {link}»
- SDK: <script src="https://developer.eitaa.com/eitaa-web-app.js"> در head قبل از همه (لوکال نکن).
- BackButton: router حافظه‌ای؛ inner→show+pop؛ home→hide. expand()+ready() بعد auth.
- وب‌ویو iframe: هدر CSP frame-ancestors https://*.eitaa.com ; بدون X-Frame-Options.

## 9. امنیت و کارایی
- rate-limit KV: 60 req/min/user؛ claims 10/min؛ reports 3/day.
- zod برای همه bodyها؛ خروجی escape؛ CSP سخت‌گیر؛ بدون eval.
- بودجه: JS≤60KB gz، CSS≤15KB، فونت subset≤40KB، LCP<2.5s (3G میان‌رده)، API p95<300ms.
- اسکلتون فوری؛ optimistic claim با rollback؛ ring با SVG stroke (بدون کتابخانه چارت).
- پایداری ایران: اگر CF در بازه‌ای اختلال داشت، همین Hono را با @hono/node-server روی VPS ایران
  بالا بیاور (کد یکسان) و DNS را سوئیچ کن — برنامهٔ نجات documented.

## 10. ماتریس تست
اندروید(میان‌رده+جدید)/دسکتاپ/وب × {auth, create, claim, race, done, reminder, back, RTL, safe-area, dark/light}