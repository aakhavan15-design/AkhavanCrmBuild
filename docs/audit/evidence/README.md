# روش اجرا و خواندن شواهد

Snapshot ممیزی `86d4d58c22e485cb9de30646dc61a61273d8134d`، با Node.js 24.22.3، Chromium 156، Playwright Python 1.62 و axe-core 4.11.1. نسخهٔ محصول 0.12.63. Build از خروجی تازهٔ `git archive` در دایرکتوری موقت با وابستگی‌های موجود اجرا شد. برای تطبیق خط‌های ارجاع‌شده، کد همان SHA را در کنار این گزارش باز کنید.

## بازتولید گیت‌های مخزن

```bash
npm run build
npm run lint
npm run quality:ux
./node_modules/.bin/tsc --noEmit
npm run audit:contracts
node --test tests/sqlSchemaContracts.test.mjs
```

بررسی smoke مستقل رابط ابتدا preview محلی را اجرا می‌کند. تست درخواست‌های API را با fixture پاسخ می‌دهد. برای بازتولید در ترمینال جدا و در نسخهٔ ایزوله اجرا کنید.

```bash
npm run preview -- --host 127.0.0.1 --port 4367 --strictPort
python scripts/test-ux-browser.py --executable /usr/bin/chromium --origin http://127.0.0.1:4367
```

## روش نمونه‌برداری مرورگر

- مقصدها از Routeهای App، مسیرهای کاشی، تب‌های ثابت، شناسه‌های Planned و URLهای معمول پارامتری استخراج شدند. ورود و جذب از مسیر شرطی در بالای App اضافه شدند. [مقصدها](routes.json)
- context را برای هر عرض و نقش جدا ایجاد کنید. درخواست به میزبان‌های دیگر را مسدود کنید. Auth، snapshot و Sync با fixture پاسخ داده شدند. برای منبع تعریف‌نشده وضعیت خطا بازگردانده شد و Service Worker در harness مسدود شد. دادهٔ تولیدی استفاده نشد.
- پس از ورود مصنوعی و رد راهنمای اولیه، URL خصوصی با History API و `popstate` پیمایش شد. منتظر چرخهٔ رسم و اتمام انتظار اولیهٔ صفحه بمانید. برای Login و Apply context مهمان باز شود. `target` مقصد درخواست‌شده و `url` مسیر نهایی است. در چهار جریان منتخب لینک یا کنترل با متن/نقش قابل دسترس انتخاب شد. [ماتریس](viewport-matrix.json) · [نتیجهٔ جریان‌ها](flows.json)
- `rootOverflow` اختلاف مثبت `scrollWidth` و `clientWidth` ریشه است. `workspaceOverflow` همان اندازه برای `#tour-page`، `main` یا `#root` است. اختلاف بیش از ۲ پیکسل برای گزارش شمرده شد. `tiny` شمار کنترل‌های ظاهراً قابل استفاده با یکی از ابعاد زیر ۲۴ CSS px است. `missing` یک شاخص ایستای نام احتمالی و `nested` یک شاخص هندسی/درختی کنترل تو‌در‌تو است. استثناهای WCAG، هدف واقعی لمس و محاسبهٔ کامل accessible name با این شاخص‌ها اثبات نمی‌شوند.
- axe در context مدیر با fixture، در ۱۳ صفحه × دو عرض اجرا شد. نتایج شامل selector و خلاصهٔ موتور است. سناریوی شبکه پس از ورود با HTTP 503 fixture و حالت offline مرورگر در سه مقصد SPA مشاهده شد. [نتایج axe](wcag-axe.json) · [شبکه](resilience.json)
- سنجش عملکرد برای `/login` و `/apply` در عرض ۳۹۰ و ۱۴۴۰ و سه context تازهٔ هر حالت انجام شد. مقادیر با اتکای `PerformanceObserver` و `PerformanceEntry` محلی جمع‌آوری شدند. نمونهٔ CLS کوتاه و cache/شبکه محدود به بستر آزمون بود. [داده‌ها](performance-lab.json)
- Endpointهای سلامت محلی با Demo غیرفعال و SQL وصل‌نشده فقط خوانده شدند. [وضعیت HTTP](api-health.json)

## فهرست ایستا

`source-files.csv` فهرست فایل‌های snapshot است. `actions.csv` از JSX و بدنهٔ handler محلی، `endpoints.csv` از ثبت Express، `styles.csv` از مقدارهای خام و `tokens.csv` از تعریف‌های CSS ساخته شدند. `markers.csv` فقط سرستون دارد چون جست‌وجوی Marker اجرایی در محدودهٔ ثبت‌شده موردی برنگرداند. هیچ‌یک به‌تنهایی نتیجهٔ آزمون رفتاری نیست.

تصاویر ضبط‌شده نمونهٔ Login، حالت خطای منبع هنگام ورود از مسیر مالی و سبد عادی در دو عرض هستند. نمونهٔ سبد شامل کارتن، بسته و قیمت ریالی ساختگی برای آزمون محاسبه است. [Login](login-390.png) · [خطای منبع](finance-requests-390.png) · [سبد ۳۹۰](order-flow-390.png) · [سبد ۱۴۴۰](order-flow-1440.png)
