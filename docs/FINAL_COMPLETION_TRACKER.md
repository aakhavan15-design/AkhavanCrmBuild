# ردیاب تکمیل و تحویل Akhavan CRM

وضعیت جاری و نتایج آزمون‌های نسخهٔ تحویل در [DEVELOPMENT_STATUS.md](../DEVELOPMENT_STATUS.md) ثبت شده‌اند. آمار خطاهای مراحل قبلی در ادامه مربوط به SHA ذکرشده در همان مرحله است.

مبنای این دور، `main` روی `2f7d22045258613e13c74e92c05187a7c2c6cbd5` و شاخهٔ توسعه روی `86d4d58c22e485cb9de30646dc61a61273d8134d` است. هر دو مرجع با GitHub تطبیق داده شدند. شاخهٔ توسعه ۶۹ کامیت جلو و صفر کامیت عقب است و نقطهٔ بازگشت این کار همان `86d4d58` است. پوشهٔ محلی `docs/audit/` و پیوند وابستگی‌های checkout اصلی از قبل موجود بودند. سوابق همهٔ شاخه‌های محلی و بازبینی قبلی در چک‌لیست نگهداری می‌شوند.

وضعیت هر ردیف به ترتیب **Implementation / Verification / Release** است. مبنای تقدم، صحت داده، قرارداد مالی و مجوز، سپس اتصال قابلیت و UX است. نشان قدیمی ردیف‌های چک‌لیست معادل این سه وضعیت نیست. ردیف بدون شاهد پذیرش در شمار تکمیل نمی‌آید. قابلیت تکمیل‌شده فقط با شاهد شکاف رفتاری مستقل باز می‌شود. موارد F و ماژول حقوقی جدا از دامنهٔ این انتشار نگه داشته می‌شوند.

| بسته و شناسه‌های منبع | اولویت | وضعیت جاری | اقدام، وابستگی و معیار پذیرش | فایل، آزمون و مانع |
|---|---|---|---|---|
| FIN-00 · تثبیت مبنا، F18-08 | P0 | COMPLETED / VERIFIED / BLOCKED | تعیین نسخه و حفاظت از کار موجود | SHAهای بالا، ZIP ممیزی با `unzip -tq` تأیید شد. مجوز Merge/Deploy جدا است |
| FIN-01 · گیت کیفیت، SYS-01، W0، C30 | P1 | IN PROGRESS / FAILED / BLOCKED | ترمیم قرارداد نوع و رفع شکست معتبر، تأیید گیت و صفر تشخیص | ۴۳۵ → ۲۰۷ تشخیص، ۱۶۵/۱۷ → ۱۷۲/۱۲، ۰ تشخیص تازه نسبت به baseline گیت. Build PASS و گیت سراسری FAIL. فهرست باقی‌مانده در Handoff |
| FIN-02 · داده و مجوز، SYS-02، SEC-01/02/03، C03، F18-04/05/06 | P0 | IN PROGRESS / EXTERNAL VERIFICATION PENDING / BLOCKED | بررسی جداسازی، projection و export، حالت انتشار و Migration روی پایگاه ایزوله | فعال‌سازی صریح Demo و بستن ورودی fixture بیرون از محیط آزمایشی تایید شد. `server/entityStore.mjs`، رجیستری collection و قرارداد فیلد/Export هنوز بازند. SQL/ERP آزمایشی و حساب‌های نقش در دسترس نیست |
| FIN-03 · Sync و ارسال رسمی، SYS-04/05، ACT-01، C01/C02 | P1 | IN PROGRESS / PARTIALLY VERIFIED / BLOCKED | Draft مستقل، ACK/Retry قابل مشاهده و idempotency، تطبیق وضعیت از UI تا ERP | `NormalOrderBasket.tsx` و `stateSync.ts`: رد و Retry با همان شناسه، انتظار برای تأیید دقیق نسخهٔ رکورد و نمایش نتیجه در ۳۹۰/۱۴۴۰ PASS. تأیید سند رسمی به ERP Sandbox وابسته است |
| FIN-04 · سوابق قیمت و دو سبد، SYS-03، C15 | P1 | IMPLEMENTED / PARTIALLY VERIFIED / BLOCKED | نگهداشت دو جریان، انتخاب کلاس صحیح هر کالا، اعتبار قیمت در زمان سند، دادهٔ ناموجود جدا از صفر | `057_floor_balance_price_classes.sql` و `cpqEngine.ts`. کارتن، ریال و draft قبلاً شاهد دارند. اتصال تاریخچه typed و پذیرش ERP باز |
| FIN-05 · گزارش‌های مالی، W1–W5، C07/C09–C14/C28، F18-07 | P1 | IMPLEMENTED / PARTIALLY VERIFIED / BLOCKED | تطبیق مانده، سود، نقد، برگشت، FIFO و پوشش KPI به سند و SQL. منبع ناقص UNAVAILABLE | منبع مالی و Metric Registry، آزمون‌های مالی منتخب سابق. تطبیق عملیاتی با دفتر و انبار لازم است |
| FIN-06 · اهداف، پورسانت، حقوق و کارکرد کارکنان، NAV-03، C23–C25 | P1 | IMPLEMENTED / PARTIALLY VERIFIED / BLOCKED | هماهنگی کاشی، مسیر قدیمی و سیاست مشاهده، تأیید گردش حقوق و پورسانت با دادهٔ آزمایشی | کاشی، Deep Link و alias برای مدیر مجاز و کاربر فروش فاقد مجوز در مرورگر آزموده شدند. قواعد محاسبه و حقوق زنده مستقل‌اند |
| FIN-07 · هشت فضای کاری و اکشن‌ها، ACT-02، NAV-01/02، DS-01، F18-01/02/03، W7 | P2 | IN PROGRESS / PARTIALLY VERIFIED / BLOCKED | کاربر از مسیر عادی به مقصد مجاز و نتیجهٔ تأییدشده برسد. رده‌بندی Planned با مرز مصوب | رجیستری منو، تور و پنل‌ها. ۹۳ کاشی و ۲۷ شناسهٔ Planned در snapshot ممیزی، شمار جاری نیازمند شاهد مستقل است |
| FIN-08 · نقشهٔ چندسطحی، W6، C18/C19 | P1 | IN PROGRESS / PARTIALLY VERIFIED / BLOCKED | حباب مسیر، خوشهٔ میانی و پین نزدیک بر مبنای زوم، فیلتر مشترک و زنجیرهٔ مجوز. تثبیت لایهٔ انتخاب شاخص | `RouteMapOverview.tsx`، `GeoZoneMapEditor.tsx` و `routeMapClusters.ts`: کلیک گزینه در ۱۴۴۰، Drill-down مسیر ← خوشه ← پین و فیلتر وضعیت در ۳۹۰ و ۱۴۴۰ PASS. فیلتر مشترک زون، SLA کاشی و آزمون بار واقعی بازند |
| FIN-09 · تجربهٔ کاربری و طراحی، DS-02/03، A11Y-01/02/03، RES-01 | P2 | IN PROGRESS / PARTIALLY VERIFIED / BLOCKED | WCAG، Responsive، کاهش خطای فوکوس و پوشش هدف لمسی، حفاظت ظاهر و رفتار Login/Header/Chat | ۲۶ اسکن axe، ماتریس و تصاویر قبلی. فناوری کمکی و دستگاه واقعی باز است |
| FIN-10 · عملکرد و انتشار، PERF-01، C30 | P2 | IN PROGRESS / EXTERNAL VERIFICATION PENDING / BLOCKED | گیت روی یک SHA، staging/rollback، بودجهٔ دارایی و معیار عملیاتی | نتایج Build، پذیرش نقش، گزارش داده واقعی و مرورگرها باید کنار هم ثبت شوند |

## وضعیت فضاهای کاری

| فضای کاری | وضعیت فعلی و بستهٔ مالک |
|---|---|
| خانه و کارهای من | مسیر موجود. پذیرش تأیید تسک و نتیجهٔ Sync باز است. FIN-03/07 |
| تعاریف پایه و داده | دسته‌بندی و تب‌ها موجود. پیوند اهداف/پورسانت و پوشش CRUD به تفکیک مالکیت باز است. FIN-04/06/07 |
| مشتریان و فروش | مسیرهای مشتری و CPQ موجود. پذیرش مجوز، فیلتر، ثبت سفارش و ارجاع به ERP باز است. FIN-02/03/04/06 |
| بازرگانی و توزیع | عملیات و اطلس موجود. سفارش رسمی، شواهد FIFO، زوم چندسطحی و اتصال گزارش به پین باز است. FIN-03/05/08 |
| خرید و تأمین | ورودی و مسیرهای موجود باید با جریان تأمین و منبع رسمی پذیرفته شوند. FIN-02/05/07 |
| مالی و خزانه‌داری | هسته و مسیرهای گزارش موجود. تطبیق دفتر و بانک، مجوز فیلد و رسید رسمی باز است. FIN-02/05/09 |
| منابع انسانی و حقوقی | جذب، آموزش، حقوق و فیش موجود. پذیرش نقش، SQL، پرداخت و گردش کامل باز است. حقوقی خارج از دامنهٔ این انتشار است. FIN-02/06/07 |
| سازمان و تنظیمات | تنظیمات و مجوز موجود. ارزیابی چرخهٔ هویت و مجوز در UI/API/SQL باز است. FIN-02/07 |

## پیوند منابع و نگاشت موارد باز

[چک‌لیست جاری](CHECKLIST_FA.md) · [ماتریس ردیف‌ها و قراردادها](audit/FEATURE_COMPLETENESS_MATRIX.md) · [سند جامع](MASTER_SPEC_FA.md) · [منبع دادهٔ مالی](FINANCIAL_SOURCE_OF_TRUTH_FA.md) · [گزارش‌ها و شواهد snapshot ممیزی](audit/SYSTEM_AUDIT_REPORT.md). مسیر دقیق ادامه در [Handoff تحویل](FINAL_DELIVERY_HANDOFF.md) است.

## نگاشت ردیف‌های باز و فریز چک‌لیست

این نگاشت ردیف‌های نشان‌دار را برای ادامهٔ کار به بستهٔ مسئول وصل می‌کند. ترتیب خود بسته‌ها معیار اجرا است. چند کاربرد یک شناسه در چک‌لیست با پیوند شماره خط مجزا حفظ شده‌اند. وضعیت هر ردیف همچنان با شاهد خودش به‌روز می‌شود.

- **FIN-01** — [F0-02](CHECKLIST_FA.md#L86) · [F0-17](CHECKLIST_FA.md#L88) · [F0-03](CHECKLIST_FA.md#L90) · [F0-05](CHECKLIST_FA.md#L94) · [F0-14](CHECKLIST_FA.md#L98) · [F0-15](CHECKLIST_FA.md#L100) · [F0-07](CHECKLIST_FA.md#L102) · [F0-13](CHECKLIST_FA.md#L110) · [F0-12](CHECKLIST_FA.md#L114) · [F0-16](CHECKLIST_FA.md#L116)
- **FIN-02** — [F2-01](CHECKLIST_FA.md#L138) · [F2-02](CHECKLIST_FA.md#L140) · [F2-03](CHECKLIST_FA.md#L142) · [F2-04](CHECKLIST_FA.md#L144) · [F2-05](CHECKLIST_FA.md#L146) · [F2-07](CHECKLIST_FA.md#L152) · [F2-09](CHECKLIST_FA.md#L156) · [F2-10](CHECKLIST_FA.md#L158) · [F2-11](CHECKLIST_FA.md#L160) · [F2-12](CHECKLIST_FA.md#L162) · [F2-13](CHECKLIST_FA.md#L164) · [F2-14](CHECKLIST_FA.md#L166) · [F2-15](CHECKLIST_FA.md#L168) · [F2-17](CHECKLIST_FA.md#L172) · [F2-18](CHECKLIST_FA.md#L174) · [F2-20](CHECKLIST_FA.md#L179) · [F2-21](CHECKLIST_FA.md#L181) · [F2-22](CHECKLIST_FA.md#L184) · [F2-23](CHECKLIST_FA.md#L186) · [F5-03](CHECKLIST_FA.md#L248) · [F9-13](CHECKLIST_FA.md#L369) · [F10-00](CHECKLIST_FA.md#L396) · [F10-00](CHECKLIST_FA.md#L398) · [F10-02](CHECKLIST_FA.md#L400) · [F10-01](CHECKLIST_FA.md#L402) · [F10-02](CHECKLIST_FA.md#L404) · [F10-03](CHECKLIST_FA.md#L406) · [F10-04](CHECKLIST_FA.md#L408) · [F10-05](CHECKLIST_FA.md#L410) · [F14-02](CHECKLIST_FA.md#L526) · [F14-04](CHECKLIST_FA.md#L532) · [F14-05](CHECKLIST_FA.md#L534) · [F14-06](CHECKLIST_FA.md#L536) · [F14-08](CHECKLIST_FA.md#L539) · [F14-09](CHECKLIST_FA.md#L541) · [F14-10](CHECKLIST_FA.md#L543) · [F14-12](CHECKLIST_FA.md#L546) · [F14-13](CHECKLIST_FA.md#L548) · [F14-15](CHECKLIST_FA.md#L553) · [F14-16](CHECKLIST_FA.md#L555) · [F14-17](CHECKLIST_FA.md#L558) · [F14-18](CHECKLIST_FA.md#L560) · [F14-19](CHECKLIST_FA.md#L562) · [F14-20](CHECKLIST_FA.md#L564) · [F14-21](CHECKLIST_FA.md#L566) · [F14-22](CHECKLIST_FA.md#L571) · [F14-23](CHECKLIST_FA.md#L573) · [F14-24](CHECKLIST_FA.md#L575) · [F14-25](CHECKLIST_FA.md#L577) · [F14-26](CHECKLIST_FA.md#L579) · [F14-27](CHECKLIST_FA.md#L581) · [F14-28](CHECKLIST_FA.md#L583) · [F14-30](CHECKLIST_FA.md#L587) · [F14-31](CHECKLIST_FA.md#L589) · [F14-32](CHECKLIST_FA.md#L591) · [F14-33](CHECKLIST_FA.md#L593) · [F14-34](CHECKLIST_FA.md#L597) · [F14-35](CHECKLIST_FA.md#L599) · [F14-36](CHECKLIST_FA.md#L601) · [F14-37](CHECKLIST_FA.md#L603) · [F14-38](CHECKLIST_FA.md#L605) · [F14-39](CHECKLIST_FA.md#L610) · [F14-40](CHECKLIST_FA.md#L612) · [F14-41](CHECKLIST_FA.md#L614) · [F14-42](CHECKLIST_FA.md#L616) · [F14-44](CHECKLIST_FA.md#L620) · [F14-45](CHECKLIST_FA.md#L622) · [F14-46](CHECKLIST_FA.md#L624) · [F17-08](CHECKLIST_FA.md#L731) · [F18-08](CHECKLIST_FA.md#L751)
- **FIN-03** — [F2-16](CHECKLIST_FA.md#L170) · [F4-01](CHECKLIST_FA.md#L213) · [F4-02](CHECKLIST_FA.md#L215) · [F4-03](CHECKLIST_FA.md#L217) · [F4-04](CHECKLIST_FA.md#L222) · [F4-05](CHECKLIST_FA.md#L226) · [F4-06](CHECKLIST_FA.md#L231) · [F4-07](CHECKLIST_FA.md#L233) · [F4-08](CHECKLIST_FA.md#L235) · [F4-09](CHECKLIST_FA.md#L237) · [F4-10](CHECKLIST_FA.md#L240) · [F5-01](CHECKLIST_FA.md#L244) · [F14-03](CHECKLIST_FA.md#L528) · [F14-14](CHECKLIST_FA.md#L550) · [F14-43](CHECKLIST_FA.md#L618)
- **FIN-04** — [F5-02](CHECKLIST_FA.md#L246) · [F5-04](CHECKLIST_FA.md#L250) · [F5-05](CHECKLIST_FA.md#L252) · [F5-06](CHECKLIST_FA.md#L254) · [F5-07](CHECKLIST_FA.md#L256) · [F5-08](CHECKLIST_FA.md#L258) · [F5-09](CHECKLIST_FA.md#L260) · [F5-10](CHECKLIST_FA.md#L262)
- **FIN-05** — [F6-01](CHECKLIST_FA.md#L266) · [F6-02](CHECKLIST_FA.md#L268) · [F6-03](CHECKLIST_FA.md#L270) · [F6-04](CHECKLIST_FA.md#L272) · [F6-05](CHECKLIST_FA.md#L274) · [F6-06](CHECKLIST_FA.md#L276) · [F6-07](CHECKLIST_FA.md#L278) · [F6-08](CHECKLIST_FA.md#L280) · [F6-09](CHECKLIST_FA.md#L282) · [F7-01](CHECKLIST_FA.md#L286) · [F7-02](CHECKLIST_FA.md#L288) · [F7-03](CHECKLIST_FA.md#L290) · [F7-04](CHECKLIST_FA.md#L292) · [F9-00](CHECKLIST_FA.md#L337) · [F9-01](CHECKLIST_FA.md#L339) · [F9-02](CHECKLIST_FA.md#L341) · [F9-03](CHECKLIST_FA.md#L345) · [F9-04](CHECKLIST_FA.md#L347) · [F9-05](CHECKLIST_FA.md#L349) · [F9-06](CHECKLIST_FA.md#L352) · [F9-08](CHECKLIST_FA.md#L356) · [F9-09](CHECKLIST_FA.md#L358) · [F9-10](CHECKLIST_FA.md#L360) · [F9-12](CHECKLIST_FA.md#L367) · [F9-14](CHECKLIST_FA.md#L371) · [F9-15](CHECKLIST_FA.md#L374) · [F9-16](CHECKLIST_FA.md#L376) · [F9-17](CHECKLIST_FA.md#L378) · [F9-18](CHECKLIST_FA.md#L380) · [F9-19](CHECKLIST_FA.md#L382) · [F9-20](CHECKLIST_FA.md#L384) · [F9-21](CHECKLIST_FA.md#L386) · [F9-22](CHECKLIST_FA.md#L390) · [F9-23](CHECKLIST_FA.md#L392) · [F17-01](CHECKLIST_FA.md#L699) · [F17-02](CHECKLIST_FA.md#L702) · [F17-03](CHECKLIST_FA.md#L707) · [F17-04](CHECKLIST_FA.md#L714) · [F17-06](CHECKLIST_FA.md#L727) · [F17-07](CHECKLIST_FA.md#L729)
- **FIN-06** — [F2-08](CHECKLIST_FA.md#L154) · [F8-00](CHECKLIST_FA.md#L296) · [F8-01](CHECKLIST_FA.md#L298) · [F8-02](CHECKLIST_FA.md#L300) · [F8-03](CHECKLIST_FA.md#L302) · [F8-04](CHECKLIST_FA.md#L304) · [F8-05](CHECKLIST_FA.md#L306) · [F8-06](CHECKLIST_FA.md#L309) · [F8-07](CHECKLIST_FA.md#L311) · [F8-08](CHECKLIST_FA.md#L313) · [F8-09](CHECKLIST_FA.md#L315) · [F8-10](CHECKLIST_FA.md#L317) · [F8-11](CHECKLIST_FA.md#L321) · [F8-12](CHECKLIST_FA.md#L323) · [F8-13](CHECKLIST_FA.md#L325) · [F8-14](CHECKLIST_FA.md#L327) · [F8-15](CHECKLIST_FA.md#L329) · [F8-16](CHECKLIST_FA.md#L331) · [F8-17](CHECKLIST_FA.md#L333) · [F12-03](CHECKLIST_FA.md#L423) · [F12-19](CHECKLIST_FA.md#L455) · [F12-24](CHECKLIST_FA.md#L466) · [F14-29](CHECKLIST_FA.md#L585)
- **FIN-07** — [F1-00](CHECKLIST_FA.md#L120) · [F1-04](CHECKLIST_FA.md#L128) · [F1-06](CHECKLIST_FA.md#L132) · [F1-07](CHECKLIST_FA.md#L134) · [F3-01](CHECKLIST_FA.md#L190) · [F3-02](CHECKLIST_FA.md#L192) · [F3-03](CHECKLIST_FA.md#L194) · [F3-04](CHECKLIST_FA.md#L196) · [F3-10](CHECKLIST_FA.md#L200) · [F3-05](CHECKLIST_FA.md#L202) · [F3-06](CHECKLIST_FA.md#L204) · [F3-07](CHECKLIST_FA.md#L206) · [F3-08](CHECKLIST_FA.md#L208) · [F12-01](CHECKLIST_FA.md#L419) · [F12-02](CHECKLIST_FA.md#L421) · [F12-04](CHECKLIST_FA.md#L425) · [F12-05](CHECKLIST_FA.md#L427) · [F12-06](CHECKLIST_FA.md#L429) · [F12-12](CHECKLIST_FA.md#L441) · [F12-13](CHECKLIST_FA.md#L443) · [F12-14](CHECKLIST_FA.md#L445) · [F12-15](CHECKLIST_FA.md#L447) · [F12-16](CHECKLIST_FA.md#L449) · [F12-17](CHECKLIST_FA.md#L451) · [F12-18](CHECKLIST_FA.md#L453) · [F12-20](CHECKLIST_FA.md#L457) · [F12-21](CHECKLIST_FA.md#L459) · [F12-22](CHECKLIST_FA.md#L461) · [F12-23](CHECKLIST_FA.md#L463) · [F12-26](CHECKLIST_FA.md#L477) · [F12-27](CHECKLIST_FA.md#L479) · [F12-28](CHECKLIST_FA.md#L481) · [F12-29](CHECKLIST_FA.md#L483) · [F18-01](CHECKLIST_FA.md#L736) · [F18-02](CHECKLIST_FA.md#L738) · [F18-03](CHECKLIST_FA.md#L740) · [F18-04](CHECKLIST_FA.md#L742) · [F18-05](CHECKLIST_FA.md#L744) · [F18-06](CHECKLIST_FA.md#L746) · [F18-07](CHECKLIST_FA.md#L748)
- **FIN-08** — [F2-06](CHECKLIST_FA.md#L148) · [F2-19](CHECKLIST_FA.md#L176) · [F9-07](CHECKLIST_FA.md#L354) · [F9-11](CHECKLIST_FA.md#L362) · [F12-25](CHECKLIST_FA.md#L468) · [F14-01](CHECKLIST_FA.md#L524) · [F17-05](CHECKLIST_FA.md#L723)
- **FIN-09** — [F1-05](CHECKLIST_FA.md#L130) · [F3-09](CHECKLIST_FA.md#L198) · [F13-02](CHECKLIST_FA.md#L491)
- **FIN-10** — [F13-00](CHECKLIST_FA.md#L487) · [F13-01](CHECKLIST_FA.md#L489)
- **خارج از دامنهٔ این انتشار** — [F11-01](CHECKLIST_FA.md#L414) · [F12-07](CHECKLIST_FA.md#L431) · [F12-08](CHECKLIST_FA.md#L433) · [F12-09](CHECKLIST_FA.md#L435) · [F12-10](CHECKLIST_FA.md#L437) · [F12-11](CHECKLIST_FA.md#L439)

منبع ممیزی شامل ۳۰ قرارداد C01 تا C30 و ۲۴۱ نشان وضعیت تاریخی است. این نگاشت شامل ۲۲۴ ردیف باز/فریز با شناسهٔ قابل پیوند است. چهار معیار باز بدون شناسه، به FIN-02 و FIN-07 و FIN-09 و FIN-10 مربوط‌اند. [چهار معیار مشترک](CHECKLIST_FA.md#L511)

## زیرمعیارهای تحویل‌شده با شاهد

| زیرمعیار و منبع | وضعیت پیاده‌سازی / اعتبارسنجی / انتشار جزء | اقدام، فایل و شاهد | وابستگی باقی‌مانده در بستهٔ مادر |
|---|---|---|---|
| FIN-01A · مدل رسید و عدد ریالی | COMPLETED / VERIFIED / READY | `receiptFlow.ts`، `FinanceWorkspace.tsx`، `dynamicFormEngine.ts`. ۳۴ assertion و Build موفق | گردش سند رسمی در FIN-03/05 |
| FIN-02A · اجرای آزمایشی با فعال‌سازی صریح | COMPLETED / VERIFIED / READY | `server/index.mjs`، `AuthService.ts`. سه پاسخ محلی 503/401/503 و قرارداد امنیت موفق | نقش‌های واقعی و فیلدهای حساس در FIN-02 |
| FIN-03A · وضعیت ذخیرهٔ نسخهٔ پیش‌نویس و Retry | COMPLETED / VERIFIED / READY | `NormalOrderBasket.tsx`، `stateSync.ts`. ۲۹ تست StateSync و آزمون Chromium در ۳۹۰/۱۴۴۰ با رد و پذیرش آزمایشی | ثبت رسمی پیش‌نویس و ACK ERP در FIN-03 |
| FIN-06A · هر سه ورودی اهداف و پورسانت، NAV-03 | COMPLETED / VERIFIED / READY | `navigation.ts`، `moduleLanding.ts`، `plannedModules.ts`، `BaseDefinitionsWorkspace.tsx`. آزمون دو نقش Chromium | پرداخت و نقش‌های عملیاتی در FIN-06 |
| FIN-08A · خوشه/پین و لایهٔ انتخاب شاخص | COMPLETED / VERIFIED / READY | `RouteMapOverview.tsx`، `routeMapClusters.ts`. آزمون هندسه و مقادیر ناموجود، مرورگر در ۳۹۰/۱۴۴۰. محاسبه از API مجاز و بدون ارسال تکراری روی زوم | فیلتر زون، دادهٔ پرتراکم و پذیرش SQL/ERP در FIN-08 |
| FIN-07A · آدرس‌دهی اعلان و ضدتکرار صف محلی | IMPLEMENTED / PARTIALLY VERIFIED / BLOCKED | `automation.ts`، `SettingsWorkspace.tsx`. آزمون گیرنده، نقش، رد گیرندهٔ نامشخص و enqueue تکراری | کنترل اعلان پس از تغییر مجوز و تحویل با backend واقعی |

READY در این جدول برای زیرمعیار است. گیت انتشار کل نسخه BLOCKED باقی است. شمار پیشرفت بسته‌های اصلی با Definition of Done برابر ۱ از ۱۱ بسته (۹٫۱٪)، شامل تثبیت مبنا است. پنج زیرمعیار مستقل علاوه بر آن تأیید شدند. این درصد معیار پذیرش بسته‌ها است و درصد پیاده‌سازی کل محصول را برآورد نمی‌کند.

### FIN-03 · خروجی پایای دورهٔ حقوق

خروجی به دورهٔ انتخابی و مجوز مدیریت حقوق محدود شد. تعداد و مبلغ با سربرگ دوره تطبیق داده می‌شود. مدارک بانکی فعلی و قالب قدیمی، کنترل رقم شبا و کد ملی، تأیید فیش و CSV فارسی در `tests/taxAndPayaContracts.test.mjs` بررسی شد. تولید محلی فایل و مدیریت خطای فرم پیاده‌سازی شده است. پذیرش قالب توسط بانک و تأیید مالی روی SQL باز است.

### FIN-05 · اجرای گزارش مسیر و جزئیات مشتری

فراخوانی خوانندهٔ ریز مسیر پیش از مقداردهی منبع SQL و حذف ستون فروشنده از CTE گزارش مالی برطرف شد. پوشش ویزیت و فاکتور بر مبنای منبع همان مسیر، فهرست مستقل مسیرها، فیلتر مشتریان بدون خرید و دسترسی به مشتریان بعد از ردیف ۲۰۰ اصلاح شد. سه فایل آزمون نقشه عبور کردند. نتیجهٔ ایزوله شامل مسیر بدون فید در کنار مسیر دارای فید است. اجرای دستورات روی SQL Server و تطبیق مالی واقعی باز است.

### FIN-02 · شرط اجرای اتوماسیون و تأیید انسانی

گیرندهٔ چک برگشتی و فرصت فروش از کنترل مشترک مجوز ابزار و تأیید انسانی عبور می‌کنند. قواعد وابسته به فیلد مفقود یا عملگر ناشناخته اجرا نمی‌شوند. شناسهٔ رویداد و اکشن از ارسال تکراری همان کار جلوگیری می‌کند. قرارداد notification و جست‌وجوی منشن عبور کرد. پذیرش تحویل چندکلاینتی با SQL باز است.

### FIN-03 · اسنپ‌شات مالی پیشنهاد فروش

فرم CPQ مبلغ تخفیف و مالیات را همراه پیشنهاد ذخیره می‌کند. Drawer برای سند جدید از مبلغ ثبت‌شده و برای رکورد قدیمی از برآورد مشخص یا «نامشخص» استفاده می‌کند. فاکتورهای مرتبط و داده‌های تسویه از کنترل مشاهده مالی و دامنهٔ رکورد عبور می‌کنند. موارد بدون مبلغ و تخفیف بیش از ناخالص در آزمون مالیات و مانده پوشش داده شد. صحت عملیاتی روی SQL باز است.

### FIN-01 · کنترل نوع و مسیرهای فضای کاری

بررسی TypeScript روی کل سورس با `tsc --noEmit` و صفر تشخیص عبور کرد. قرارداد دامنهٔ اتوماسیون، اعلان گیرنده، خطای درخواست کار ناموجود، صف محلی و محدودکردن گزارش‌ها اصلاح شد. پایش دادهٔ خرید به لندینگ و مرکز پایش متصل شد. آزمون ناوبری هشت فضای کاری، ۹۴ کاشی و ۳۲ مسیر قدیمی را پوشش داد. پذیرش یکپارچهٔ SQL و آزمون نهایی انتشار جداگانه باز است.

### FIN-02 · دسترسی به کاتالوگ و داده‌های قدیمی

دادهٔ قدیمی در قالب singleton دیگر جای ردیف‌های مجاز یک مجموعه را در Snapshot نمی‌گیرد. مقدار اصلی برای بازیابی در پایگاه باقی می‌ماند. مجوز فیلد به‌تنهایی در ورود به مجوز عملیات تبدیل نمی‌شود. قیمت فروش کاتالوگ برای نقش قیمت‌گذاری یا مالی قابل خواندن است. قیمت خرید، ارزش ریالی موجودی و فید بهای کالا به مجوز سازمانی `catalog.cost.view` نیاز دارند. برای جایگزینی ردیف کامل کاتالوگ، نویسنده باید ردیف کامل را ببیند. Migration 059 فقط مجوز را تعریف می‌کند. در Staging، نقش مجاز واردکنندهٔ کاتالوگ باید مجوز سازمانی مشاهده بها و مجوز نوشتن کاتالوگ را داشته باشد. تست ایزولهٔ سرویس ۳۱ مورد را گذراند. تطبیق SQL، بهای اسناد وابسته و دامنهٔ خروجی‌ها جداگانه باز است.

### FIN-02 · مرز اطلاعات مرجع کالا و مجوزهای سازمانی

مقایسهٔ `37a27f8..7a01333` هفت فایل، صفر صفحه، صفر مسیر جدید API و صفر جدول جدید نشان داد. Migration 059 یک کد مجوز در جدول موجود تعریف می‌کرد. سرویس قبلی با آن مجوز تمام ردیف خام را تحویل می‌داد. مقدار موجودی در فیلدهای عمومی بود و فروش از مجوز عمومی پیشنهاد یا مالی نتیجه‌گیری می‌شد. نمای فهرست فقط‌خواندنی در کامیت قدیمی‌تر `486a2af` روی main موجود است. مرجع معماری مادهٔ مالکیت ERP در قانون اساسی و بخش تعاریف پایه در سند جامع است. قلم کالا، قیمت رسمی و ثبت انبار متعلق به ERP هستند. CRM از آن‌ها در پیشنهاد، گزارش و FIFO تحلیلی استفاده می‌کند.

| عملیات خواندن دادهٔ مرجع | مجوز سازمانی |
|---|---|
| قیمت فروش و کلاس‌های ریالی | `erp.product.sale_price.view` |
| بهای خرید و تاریخچهٔ بهای کالا | `erp.product.purchase_cost.view` |
| مقدار و گردش موجودی | `erp.inventory.quantity.view` |
| ارزش ریالی موجودی | `erp.inventory.value.view` |

Migration 060 تعریف‌ها را اضافه می‌کند و هیچ نقشی را تغییر نمی‌دهد. پیش از انتشار، مدیر در Staging مجوزهای جدول را طبق نقش‌های مصوب تخصیص دهد. مجوز تاریخی `catalog.cost.view` در تاریخچه و داده‌های قبلی حفظ شده است. این کد در خواندن نسخهٔ جدید مجوز مؤثر نیست. ورود کامل فید از مسیر موجود همگام‌سازی به `erp.mirror.import` و دسترسی کامل دادهٔ مرجع نیاز دارد؛ نقش تعاریف یا مدیر تنظیمات به‌تنهایی مجوز نوشتن فید ندارد. ردیف خام برای مصرف‌کنندهٔ عادی ارسال نمی‌شود. تست سرویس بر روی ۱۶ ترکیب مجوز، کلاس قیمت تودرتو، دادهٔ نامشخص، جلوگیری از جایگزینی دادهٔ مرجع و حفظ رکورد واردکننده عبور کرد. پذیرش با SQL و نقش‌های سازمانی واقعی باز است.

### FIN-03 · حفظ مدرک بهای ERP در پیشنهاد فروش

خواندن پیشنهاد از Snapshot، ریز پیشنهاد و رسید تصمیم، همان مجوز قیمت یا بهای مرجع را روی شواهد ذخیره‌شده اعمال می‌کند. قیمت توافق‌شدهٔ معامله تحت مجوز خود سند باقی می‌ماند. ویرایش یادداشت یا شرایط توسط کاربر فروش، مقدار بهای پنهان‌شدهٔ قلم را بازنویسی نمی‌کند. سرویس در تراکنش SQL ردیف قبلی را قفل می‌کند. آزمون ویرایش با کاربر فروش، مشاهدهٔ مجدد با نقش مجاز، رسید تأیید و رد تصمیم کهنه عبور کرد. Drawer برای بهای ناکامل حاشیهٔ سود را نامشخص نمایش می‌دهد. آزمون هم‌زمان با دو اتصال واقعی SQL بخشی از پذیرش Staging است.
