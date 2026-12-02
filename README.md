# AKHAVAN CRM

سامانه جامع فارسی/راست‌چین و موبایل‌اول مدیریت، اتوماسیون، پایش، کنترل و هوشمندی کسب‌وکار؛ یکپارچه با ERP و شامل داشبورد مدیریتی، تسک و گردش کار، مشتری و فروش، سفارش و فاکتور ERP، مذاکره و افزایش فروش، مطالبات و وصول، مالی و توان پرداخت شرکت، سودآوری، انبار، منابع انسانی و رشد کارکنان، هوش جغرافیایی، پایش مغایرت و گزارش‌های تحلیلی. ERP مرجع تراکنش‌های رسمی است؛ CRM داده را تحلیل و به اقدام قابل پیگیری تبدیل می‌کند.

برای شروع کار (انسان یا هوش مصنوعی) فقط `INSTRUCTIONS.md` را بخوانید؛ همهٔ مستندات از آنجا لینک شده‌اند. اجرای آزمون‌ها: `node scripts/run-tests.mjs`.

## اجرای برنامه و پذیرش انتشار

با Node.js 24 و Bun 1.4.5 وابستگی‌ها را از Lockfile نصب کنید. دستور Build خروجی `dist/` را می‌سازد. سرور محصول هنگام شروع، همان خروجی و API را ارائه می‌دهد.

```bash
bun install --frozen-lockfile
npm run build
npm run lint
npm run quality:ux
./node_modules/.bin/tsc --noEmit
npm run audit:contracts
```

برای توسعهٔ رابط `npm run dev` مناسب است. تست پروژه با fixture و شبکهٔ ایزوله اجرا شود. سرویس آزمایشی مستقل فقط با `DEMO_AUTH=true` در محیط غیرتولیدی و با درایور غیر SQL فعال می‌شود. از این حالت برای پذیرش داده و احراز هویت استفاده نشود.

برای اجرای رگرسیون مرورگری پس از Build، در یک ترمینال `npm run preview -- --host 127.0.0.1 --port 4198 --strictPort` و در ترمینال دیگر `python scripts/test-ux-browser.py --delivery` را اجرا کنید. نسخهٔ Playwright از Workflow کیفیت خوانده شود. گیت `quality:ux` برای مقایسهٔ baseline به clone دارای تاریخچهٔ Git نیاز دارد.

### Staging و پذیرش SQL/ERP

1. همان SHA کاندید و نسخهٔ Node/Lockfile را ثبت کنید. SQL Server و ERP Sandbox از شبکه و حساب‌های عملیاتی جدا باشند. کاربر مهاجرت و کاربر API با حداقل مجوز لازم جدا باشند. مقادیر `SQLSERVER_HOST`، `SQLSERVER_DATABASE`، `SQLSERVER_USER`، `SQLSERVER_PASSWORD` و `AUTH_TOKEN_SECRET` را از مخزن اسرار به فرایند بدهید.
2. از پایگاه آزمایشی نسخهٔ پشتیبان بگیرید. وضع Migrationهای اعمال‌شده را با فایل‌های شماره‌دار در `database/sqlserver/v1` تطبیق دهید و فقط تغییرهای بررسی‌شده را به ترتیب اعمال کنید. اجرای مجدد Migration افزایشی و queryهای preflight با خطاگیری ثبت شود. روی پایگاه موجود، وجود فایل به معنی اعمال‌شدن نیست.
3. با `NODE_ENV=production ENTITY_STORE_DRIVER=mssql DEMO_AUTH=false npm start` روی staging بالا بیاورید. `/health/live`، `/health/ready`، نسخهٔ ارائه‌شده و اتصال SQL را بررسی کنید. دسترسی مستقیم دست‌کم با دو tenant، فروشنده و سرپرست محدود، مالی و مدیر آزمایشی از UI، API، Snapshot و Export سنجیده شود.
4. روی ERP Sandbox جریان پیش‌نویس تا ACK رسمی، Retry با همان کلید، سند برگشتی/اصلاحی، تطبیق مانده و FIFO، و قیاس شاخص با سند قطعی را اجرا کنید. نتیجهٔ مورد انتظار، نتیجهٔ مشاهده‌شده و SHA برای هر جریان ثبت شود. راهنمای جزئی KPI و حمل به‌همراه چک‌لیست پیش‌نیازها در انتهای این بخش آمده است. [راهنمای پذیرش KPI و مالی](docs/KPI_FINANCE_RELEASE_HANDOFF_FA.md) · [Preflight حمل](database/sqlserver/checks/dispatch_readiness_preflight.sql) · [قرارداد Connector](docs/integrations/connector-openapi-v1.yaml)

### استقرار و برگشت

انتشار به عبور گیت‌ها و مجوز صریح وابسته است. آرشیو Build مطابق SHA، تنظیمات و نسخهٔ Schema را در staging بایگانی کنید. قبل از تغییر، امکان بازیابی Backup را در staging بسنجید. پس از انتشار، سلامت، مجوز، ثبت پیش‌نویس و وضعیت Sync همان SHA بررسی شود. برای برگشت، ترافیک را متوقف یا به نسخهٔ قبلی سازگار بازگردانید. برگشت Schema یا بازیابی Backup باید طبق برنامهٔ آزموده و با تعیین تکلیف تغییرات ثبت‌شدهٔ پس از Backup انجام شود. برای سند رسمی ERP، وضعیت ACK با ERP تطبیق داده شود و ارسال مجدد کور انجام نشود.

[وضعیت تکمیل و گیت‌ها](docs/FINAL_COMPLETION_TRACKER.md) · [نقطهٔ ادامه](docs/FINAL_DELIVERY_HANDOFF.md)
