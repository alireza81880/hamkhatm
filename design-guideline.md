# Design Guideline — هم‌نوا «Foxhole Liquid Glass»
الهام: زبان بصری VPNهای تاکتیکال (Foxhole/FoXray) برای تم روشن، و منوی شیشه‌ای لیکوییدی با الهام از moerat.dev/liquid-glass.
حس کلی: کاغذ گرم روشن، اکسنت نارنجی روباهی، هالهٔ آرورا، کارت‌های شیشه‌ای با رینگ گرادیانی، منوی شناور کپسولی و حلقهٔ ختم با ۳۰ نشانگر جزء.
ترجمهٔ ما برای تم روشن: `--bg:#fbf7f2`، متن `#1c130e`، برند `#c2410c`، نئون روباهی `#ff7a1a`، رز `#e23d6d`، بنفش آرورا `#a78bfa` و نارنجی آرورا `#ff9a4d`.

## 1. توکن‌ها
رنگ (light پیش‌فرض، الهام از Foxhole؛ dark از themeParams):
 light:
  --bg:#fbf7f2  --bg2:#f3ebe2  --card:rgba(255,253,250,.7)  --card-solid:#fffdfa  --line:rgba(52,32,16,.11)
  --brand:#c2410c  --brand-hover:#e8590c  --brand-neon:#ff7a1a  --brand-soft:rgba(255,122,26,.11)
  --fox2:#e23d6d  --fox3:#ffc061  --ember:linear(135deg,#ffb15c,#ff7a1a 48%,#ff3d6e)
  --ok:#0f7a53  --warn:#9a5b07  --err:#c02f46
  --txt:#1c130e  --mut:#6c5b50
  --blob1:#ff9a4d (op .22)  --blob2:#a78bfa (op .15)
  --glass-hi/mid/lo/--glass-spec/--glass-rim/--lens-hi/mid/lo/--dock-shadow/--ring-sheen
 dark (themeParams):
  --bg:#070d0b  --bg2:#0c1712  --card:rgba(13,24,19,.62)  --card-solid:#101c16  --line:rgba(226,255,237,.1)
  --brand:#2ef2b0  --brand-hover:#73ffd0  --brand-neon:#2ef2b0  --brand-glow:rgba(46,242,176,.44)
  --fox2:#65d8ff  --txt:#effaf2  --mut:rgba(211,231,218,.72)
  --glass-hi:rgba(42,62,51,.76)  --glass-mid:rgba(13,24,19,.58)  --glass-lo:rgba(17,33,25,.7)
  --lens-hi:rgba(46,242,176,.16)  --lens-lo:rgba(37,142,255,.12)
تایپو: Vazirmatn (woff2 subset، self-host، font-display:swap، preload)
 scale: 12/14/16/20/28/34 clamp؛ اعداد tabular-nums؛ عنوان‌ها weight 700-800
فاصله: 4pt grid (4/8/12/16/24/32) • radius: card 18، btn 14، pill 999
سایه/گلو: فقط برای حلقه، CTA و لنز منو (نه همه‌جا)؛ رینگ گرادیانی روی `.card-surface`، `.list-group` و `.liquid-dock` با `::before` و mask
حرکت: `--ease-out: cubic-bezier(.2,.75,.25,1)` • `--ease-spring: cubic-bezier(.22,1.12,.36,1)`

## 2. امضای بصری: حلقهٔ ختم
SVG circle r=110 stroke=10؛ ۳۰ tick دور حلقه (جزءها): free=#233041 claimed=fox done=ok
مرکز: درصد بزرگ + «۱۲ از ۳۰ جزء»؛ انیمیشن stroke-dashoffset 400ms ease-out
حالت completed: گلو pulse یک‌بار + confetti سبک CSS (≤۲۰ ذره، بدون کتابخانه)
در شمارشی: حلقهٔ پیوسته + شمارندهٔ animated (requestAnimationFrame، 300ms)

## 3. آیکون‌ها و آیکون اپ
مجموعهٔ اختصاصی «هم‌نوا» در `src/icons/<object>.svg` (۴۰ آیکون) بر اساس اسکیل draw-icons؛ قواعد کامل در `ICONS.md`:
 canvas 24×24، live area 3..21، stroke 1.8، round caps/joins، فقط `currentColor`، بدنه‌ها closed و fillable.
 آیکون فعال نوار پایین با کلاس `.ui-icon--filled` توپر می‌شود.
آیکون اپ: `public/app-icon.svg` / `public/favicon.svg` و `src/components/BrandMark.svelte` — اسکوئرکل با حلقهٔ تکمیل ۲۷۰ درجه، یک مهره در شکاف، و جرقهٔ چهارپر در مرکز (ختم و هم‌صدایی جمعی).
`src/components/Icon.svelte` فایل‌ها را با `import.meta.glob(..., { eager: true, query: '?raw' })` به‌صورت inline بارگذاری می‌کند تا `currentColor` و fill کار کنند.

## 4. منوی شیشه‌ای لیکوییدی (`.liquid-dock`)
الهام از moerat.dev/liquid-glass: داک کپسولی شناور با `backdrop-filter: blur(22px) saturate(180%)`، لایه‌های translucency (`--glass-hi/mid/lo`)، لبهٔ اسپکیولار بالا، رینگ گرادیانی، و یک «لنز» (`__lens`) که بین تب‌ها با easing فنری سُر می‌خورد و هنگام فشار فشرده می‌شود (`--lens-x/--lens-width`).
جزئیات پیاده‌سازی:
- `position: fixed; inset-inline: 12px; bottom: calc(12px + safe-area); max-width: 440px; margin-inline: auto; border-radius: 999px; padding: 6px`
- لرزش/فشار: `.is-pressed` روی داک (`scale(.985)`) و لنز (`scale(.96, 1.04)`)؛ `transition: transform 240ms/460ms var(--ease-spring)`
- درخشش دنبال‌کنندهٔ نشانگر فقط در `@media (hover: hover) and (pointer: fine)` با متغیرهای `--dock-x/--dock-y`
- fallback: `@supports not (backdrop-filter)` و `@media (prefers-reduced-transparency: reduce)` → `background: var(--card-solid)`؛ `prefers-reduced-motion` → بدون انیمیشن
- تب فعال: `aria-current="page"`، آیکون filled، متن و گلو با `--brand`؛ هدف لمسی `min-height: 56px`
- `--safe-bottom` فضای پایین محتوا: `.safe-bottom-pad` = `calc(var(--safe-bottom) + 112px)`؛ ToastHost بالای داک (`+ 104px`)
- تب‌ها: خانه / اکسپلور / ساخت ختم / داشبورد

## 5. کامپوننت‌ها
- MainButton (SDK) = CTA اصلی هر صفحه («برداشتن جزء»، «انجام شد»)؛ رنگ برند؛ متن ≤۴ کلمه
- BackButton (SDK): inner show / home hide؛ router حافظه‌ای
- خوش‌آمد پروفایل (`WelcomeHeader`):
  حالت ۱ (پروفایل از ایتا): «سلام، خوش آمدی» + نام + آواتار دایره‌ای با رینگ گرادیانی (عکس `photo_url` یا حرف اول) + نقطهٔ سبز آنلاین
  حالت ۲ (پروفایل در دسترس نیست / پیش‌نمایش مرورگر): همان قرص اولیهٔ «سلام دوست گرامی»
  پروفایل از `auth/eitaa` و `initDataUnsafe.user` ادغام می‌شود؛ اگر عکس نیامد، آواتار حرف اول نمایش می‌دهد.
- کارت ختم: عنوان+نیت pill+حلقهٔ کوچک 64px+وضعیت pill+مهلت
- ردیف جزء: grid 4ستون (موبایل) / 6ستون (≥640)؛ تپ=برداشت؛ done=سبز؛ claimed=روباهی کم‌رنگ+نام
- pill وضعیت: open=روباهی / completed=سبز / closed=خاکستری
- اسکلتون: shimmer 1.4s؛ هر fetch ≤۱۵۰ms اسکلتون نشان دهد
- toast: پایین و بالای داک؛ 2.6s؛ haptic همراه؛ `aria-live="polite"`
- empty-state: تصویر خطی SVG سبک + یک CTA؛ در جستجوی خالی، متن آنچه پیدا نشد + «پاک کردن فیلترها»
- دیالوگ: showConfirm/showPopup SDK (نیتیو) به‌جای مودال وبی

## 6. حرکت و haptic
duration: micro 120ms / standard 200ms / ring 400ms؛ easing cubic-bezier(.2,.75,.25,1)
فقط transform/opacity (60fps روی میان‌رده)؛ prefers-reduced-motion → قطع انیمیشن
haptic: claim=impact(light) • done=notification(success) • error=notification(error) • tab=selectionChanged

## 7. ریسپانسیو دقیق (وب‌ویو ایتا)
breakpoints: 320–479 compact (grid جزء 4ستون، حلقه 180px، فونت -1step)
 480–767 phone (5ستون، حلقه 220px) • 768–1023 tablet/web (6ستون، حلقه 260px)
 ≥1024 desktop/web: ستون مرکزی max-width 600 + پنل کناری آمار (اختیاری، ≥1200)
ارتفاع: از SDK safeAreaInset/contentSafeAreaInset → CSS var؛ padding-bottom = inset.bottom+16
viewportStableHeight برای نوار پایین؛ expand() در boot؛ orientation قفل نمی‌شود
وب iframe: بدون تغییر history (memory router)؛ تست scroll چسبان نباشد
RTL: همه چیز راست‌چین؛ آیکون‌های جهت‌دار آینه؛ اعداد فارسی با tabular-nums

## 8. دسترس‌پذیری و کپی
کنتراست ≥4.5؛ هدف لمسی ≥44px؛ focus-visible ring برند؛ aria-label فارسی؛ هر دکمهٔ آیکونی aria-label دارد
لحن نوشتاری (اسکیل ux-writing): دکمه = فعل + چیز، خطا = چه شد + چطور حل شود، تأیید = نام عمل + چیز،
 toast = چیز + فعل گذشته، empty = یک اقدام بعدی؛ بدون «لطفاً» در کنترل‌ها و بدون «آیا مطمئن هستید؟»
 واژه‌نامه: `ux-writing.json` • قواعد: `AGENTS.md` • متن خطاهای کلاینت: `src/lib/errors.ts`
بدون واترمارک/تبلیغ؛ نام و لوگو بدون واژهٔ «ایتا»

## 9. بودجه کارایی
JS≤60KB gz • CSS≤15KB • فونت≤40KB • آیکون inline SVG (اختصاصی، ۴۰ عدد) • بدون چارت/مومنت
LCP<2.5s 3G • CLS≈0 (اسکلتون هم‌ابعاد) • API p95<300ms • cold≤1s
