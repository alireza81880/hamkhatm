# Design Guideline — هم‌ختم «Foxhole Tactical»
الهام: زبان بصری VPNهای تاکتیکال (Foxhole/FoXray): تیرگی عمیق، حلقهٔ نورانی وضعیت،
کارت آماری، اکسنت نارنجی روباهی، حرکت سریع و مطمئن. ترجمهٔ ما: حلقهٔ ختم با ۳۰ نشانگر جزء.

## 1. توکن‌ها
رنگ (dark پیش‌فرض؛ light از themeParams):
 --bg:#0D1117 --bg2:#131A23 --card:#161F2B --line:#233041
 --fox:#FF8A3D --fox2:#FFB25E --ember-gradient:linear(135deg,#FF8A3D,#FF5E3A)
 --ok:#3DDC97 --warn:#FFC53D --err:#FF6B6B --txt:#E8EEF5 --mut:#8CA0B3
light: --bg:#F6F8FA --card:#FFFFFF --txt:#101828 --mut:#5B6B7C (fox همان)
تایپو: Vazirmatn (woff2 subset، self-host، font-display:swap، preload)
 scale: 12/14/16/20/28/34 clamp؛ اعداد tabular-nums؛ عنوان‌ها weight 700
فاصله: 4pt grid (4/8/12/16/24/32) • radius: card 16، btn 14، pill 999
سایه/گلو: 0 0 24px rgba(255,138,61,.25) فقط برای حلقه و CTA (نه همه‌جا)

## 2. امضای بصری: حلقهٔ ختم
SVG circle r=110 stroke=10؛ ۳۰ tick دور حلقه (جزءها): free=#233041 claimed=fox done=ok
مرکز: درصد بزرگ + «۱۲ از ۳۰ جزء»؛ انیمیشن stroke-dashoffset 400ms ease-out
حالت completed: گلو pulse یک‌بار + confetti سبک CSS (≤۲۰ ذره، بدون کتابخانه)
در شمارشی: حلقهٔ پیوسته + شمارندهٔ animated (requestAnimationFrame، 300ms)

## 3. کامپوننت‌ها
- MainButton (SDK) = CTA اصلی هر صفحه («برداشتن جزء»، «انجام شد»)؛ رنگ fox؛ متن ≤۲۰ کاراکتر
- BackButton (SDK): inner show / home hide؛ router حافظه‌ای
- کارت ختم: عنوان+نیت pill+حلقهٔ کوچک 64px+وضعیت pill+مهلت
- ردیف جزء: grid 5×6 (موبایل) / 6×5 (عرض≥480)؛ تپ=برداشت؛ done=qفلکس سبز؛ claimed=fox کم‌رنگ+نام
- pill وضعیت: open=fox / completed=ok / closed=mut
- اسکلتون: shimmer 1.2s؛ هر fetch ≤۱۵۰ms اسکلتون نشان دهد
- toast: پایین، بالای safe-area؛ 2.5s؛ haptic همراه
- empty-state: تصویر خطی SVG سبک + یک CTA
- دیالوگ: showConfirm/showPopup SDK (نیتیو) به‌جای مودال وبی

## 4. حرکت و haptic
duration: micro 120ms / standard 200ms / ring 400ms؛ easing cubic-bezier(.2,.8,.2,1)
فقط transform/opacity (60fps روی میان‌رده)؛ prefers-reduced-motion → قطع انیمیشن
haptic: claim=impact(light) • done=notification(success) • error=notification(error) • tab=selectionChanged

## 5. ریسپانسیو دقیق (وب‌ویو ایتا)
breakpoints: 320–479 compact (grid جزء 4ستون، حلقه 180px، فونت -1step)
 480–767 phone (5ستون، حلقه 220px) • 768–1023 tablet/web (6ستون، حلقه 260px)
 ≥1024 desktop/web: ستون مرکزی max-width 600 + پنل کناری آمار (اختیاری، ≥1200)
ارتفاع: از SDK safeAreaInset/contentSafeAreaInset → CSS var؛ padding-bottom = inset.bottom+16
viewportStableHeight برای نوار پایین؛ expand() در boot؛ orientation قفل نمی‌شود
وب iframe: بدون تغییر history (memory router)؛ تست scroll چسبان نباشد
RTL: همه چیز راست‌چین؛ آیکون‌های جهت‌دار آینه؛ اعداد فارسی با tabular

## 6. دسترس‌پذیری و کپی
کنتراست ≥4.5؛ هدف لمسی ≥44px؛ focus-visible ring fox؛ aria-label فارسی
لحن: محترمانه و گرم («سهم شما ثبت شد 🌿»، «ختم تکمیل شد؛ قبول باشد») بدون شعارزدگی
بدون واترمارک/تبلیغ؛ نام و لوگو بدون واژهٔ «ایتا»

## 7. بودجه کارایی
JS≤60KB gz • CSS≤15KB • فونت≤40KB • آیکون inline SVG (lucide-style، ISC) • بدون چارت/مومنت
LCP<2.5s 3G • CLS≈0 (اسکلتون هم‌ابعاد) • API p95<300ms • cold≤1s