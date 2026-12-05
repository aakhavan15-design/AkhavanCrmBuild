# Handoff تحویل نهایی

## نسخه و نقطهٔ ادامه

- مبنای توسعه `86d4d58c22e485cb9de30646dc61a61273d8134d`. مرجع `main` روی `2f7d22045258613e13c74e92c05187a7c2c6cbd5`. شاخهٔ کار `audit/order-pricing-20261130`. آخرین کامیت سورس این بسته `2017ee9`. کامیت‌های بعدی شامل آزمون تحویل و این اسناد هستند. هیچ Merge یا Deploy عملیاتی انجام نشده است.
- بستهٔ بعدی `FIN-01` و سپس اولین بخش مستقل `FIN-02` است. در `FIN-01` بیشترین تشخیص‌ها در مدل fixture (`src/lib/seed.ts` و `seedExtended.ts`)، Onboarding و مرزهای گردش کار است. تست‌های Header/Chat باید از کامپوننت مشترک فعلی و رفتار مصوب شاهد بگیرند. فایل‌های قفل‌شده را برای تطبیق regex قدیمی تغییر ندهید. در `FIN-02` قرارداد projection فیلدهای حساس کاتالوگ، Snapshot و Export را همراه RBAC معتبر تعیین کنید. [Tracker اجرایی](FINAL_COMPLETION_TRACKER.md)
- مواردی که شاهد بسته‌شدن دارند: مجوز و مسیر مستقیم/قدیمی اهداف و پورسانت، اعتبارسنجی عدد ریالی، پذیرش نسخهٔ دقیق پیش‌نویس با Retry، روشن‌نشدن Demo به‌صورت پیش‌فرض، و گذار حباب مسیر به خوشه و پین با انتخاب شاخص و فیلتر. اطلاع‌رسانی با گیرندهٔ صریح و جلوگیری از ساخت کار تکراری در تست ایزوله عبور کرد. استقرار تحویل اعلان با مجوز واقعی مستقل است.
- وابستگی‌های خارجی: SQL Server ایزوله، ERP Sandbox، حساب‌های نقش در دو tenant، نگاشت واقعی کاتالوگ `SourceVersion`/اعتبار قیمت و دادهٔ واقعی نقشه، مالی و حرکت ویزیت. فیلتر زون اطلس باید از انتساب معتبر و هم‌مرز با گزارش استفاده کند. سود و فروش خالص تا وجود مدرک لازم گسترش داده نشوند. [اجرای Staging، پذیرش و Rollback](../README.md#staging-و-پذیرش-sqlerp)
- وضعیت نهایی این دور **Source Completion: IN PROGRESS · External Acceptance: PENDING · Production Release: BLOCKED**. موانع خارجی و نقص باقی‌ماندهٔ سورس در این نسخه هر دو وجود دارند.

## شاهد آزمون

- `npm run build` موفق. `tsc --noEmit` از ۴۳۵ به ۲۰۷ تشخیص رسید و هنوز خروج ناموفق دارد. گیت ساختاری طراحی عبور کرد. گیت UX سراسری با ۱۷۲ فایل تست موفق، ۱۲ ناموفق، ۰ خارج از manifest و ۰ تشخیص TypeScript تازه نسبت به baseline ابزار ناموفق است.
- `audit:contracts` و `sqlSchemaContracts.test.mjs` موفق در محدودهٔ ایستا. ۵۸ فایل Migration و ۱۲۲ جدول تحت RLS در ممیزی ایستا. اجرای SQL و RLS عملیاتی Not Verified است.
- Chromium محلی با fixture. سناریوی پیش‌نویس، اطلس، کلیک شاخص، کاشی و alias مجوز، و فرم پرداخت RTL در عرض‌های منتخب عبور کرد. تغییر فایل در Login، دارایی‌های ورود، Header، Chat، تم و استایل پایه در مقایسه با مبنا صفر است. پذیرش بصری دستگاه‌های واقعی مستقل است.

| آزمون‌های قرمز که در FIN-01 باز می‌مانند | دستهٔ کار |
|---|---|
| `mobileMinimalUiContracts`، `workspaceRedesignContracts`، `primaryWorkspaceRedesignContracts`، `experienceRegression` | سنجش رفتار واقعی Header/Chat و Workspace مقابل قرارداد جاری و پوستهٔ قفل‌شده |
| `b15_b18_truth_contracts`، `reportsDashboardStyleContracts`، `auditLandingContracts` | تطبیق شواهد صفحه و گزارش، بررسی موارد متصل‌نشده پیش از تغییر انتظار آزمون |
| `navigationHierarchyContracts`، `designSystem2026Contracts` | تطبیق هشت لندینگ جدید، alias و رفتار اعتبارسنجی CPQ با مرجع مصوب |
| `persianLocalizationContracts`، `designTokenMigrationContracts`، `designSystemControlsContracts` | اصلاح موارد واقعی متن فنی، توکن و استفاده از کنترل مشترک |

- بستهٔ بعد از f8ff393، اصلاح فایل پایای دوره در موتور حقوق و صفحه مدیریت است. پذیرش واقعی فایل بانکی و تأیید دوره با نقش عملیاتی باز است. آزمون محلی قرارداد پایا و onboarding عبور کرد.
