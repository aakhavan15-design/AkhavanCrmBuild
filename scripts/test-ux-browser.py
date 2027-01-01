"""Playwright UX smoke against a local build. All API traffic is intercepted."""
import argparse
import base64
import re
from pathlib import Path
from urllib.parse import parse_qs, urlsplit

from playwright.sync_api import TimeoutError as PlaywrightTimeout, expect, sync_playwright


def create_session(browser, origin, width, permissions, collections=None):
    height = 790
    context = browser.new_context(
        viewport={"width": width, "height": height},
        has_touch=width < 640,
        service_workers="block",
        reduced_motion="reduce",
    )
    context.add_init_script("localStorage.setItem('akhavan_data_provider', 'SQLSERVER_BACKEND')")
    page = context.new_page()
    page.set_default_timeout(8000)
    errors = []
    page.on("pageerror", lambda error: errors.append(str(error)))
    host = urlsplit(origin).netloc

    def respond(route):
        url = urlsplit(route.request.url)
        if url.netloc != host:
            return route.abort()
        if url.path == "/api/v1/auth/login":
            return route.fulfill(json={
                "accessToken": "ux-browser-test-token", "expiresIn": 3600,
                "user": {
                    "id": "user-ux", "userName": "ux-fixture", "displayName": "کاربر آزمون",
                    "role": {"id": "role-ux", "name": "مدیر آزمون", "visibilityScope": "ORG"},
                    "permissionSet": {
                        "id": "perm-ux", "permissions": permissions,
                    },
                },
            })
        if url.path == "/api/v1/state/snapshot":
            return route.fulfill(json={"collections": collections or {}, "singletons": {}, "serverVersion": 1})
        if url.path == "/api/v1/state/sync":
            return route.fulfill(json={"ok": True, "upserted": 0, "deleted": 0, "serverVersion": 1, "rejected": []})
        if url.path == "/api/v1/ledger/balances":
            return route.fulfill(json={"status": "EMPTY", "source": "SQLSERVER_BACKEND", "balances": []})
        if url.path.startswith("/api/"):
            return route.fulfill(status=404, json={"error": {"message": "داده‌ای برای آزمون تعریف نشده است."}})
        return route.continue_()

    page.route("**/*", respond)
    return context, page, errors


def sign_in(page, origin):
    page.goto(origin + "/finance?tab=requests", wait_until="domcontentloaded")
    page.get_by_role("button", name="فضا خاموش").click()
    page.get_by_placeholder("مثال: a.akhavan").fill("ux-fixture")
    page.get_by_placeholder("رمز عبور").fill("ux-fixture-password")
    page.get_by_role("button", name="ورود به سامانه اخوان").click()
    page.wait_for_url(lambda url: "/login" not in url)
    try:
        page.get_by_role("button", name="فعلاً رد می‌کنم").click(timeout=2500)
    except PlaywrightTimeout:
        pass


def navigate(page, path):
    page.evaluate("""route => {
      history.pushState({}, '', route);
      dispatchEvent(new PopStateEvent('popstate'));
    }""", path)


def run_payment_form(browser, origin, width, screenshot_dir):
    context, page, errors = create_session(browser, origin, width, ["accounts.view", "internal.view", "finance.view", "finance.manage"])
    try:
        sign_in(page, origin)
        navigate(page, '/finance?tab=requests')
        if width >= 640:
            page.evaluate("document.documentElement.dataset.theme = 'dark'")
        create = page.locator("button.se-header-create")
        create.focus()
        create.click()
        dialog = page.get_by_role("dialog", name="ثبت دستور پرداخت")
        close = dialog.get_by_role("button", name="بستن", exact=True)
        submit = dialog.get_by_role("button", name="ثبت درخواست")
        field = dialog.get_by_placeholder("مثال: کرایه حمل محموله مشتری ...")
        expect(close).to_be_focused()
        page.keyboard.press("Shift+Tab")
        expect(submit).to_be_focused()
        page.keyboard.press("Tab")
        expect(close).to_be_focused()
        assert page.locator("html").evaluate("(el) => el.scrollWidth === el.clientWidth")
        assert dialog.get_attribute("dir") == "rtl"
        if width < 640:
            assert field.evaluate("(el) => parseFloat(getComputedStyle(el).fontSize)") >= 16
            assert close.bounding_box()["height"] >= 44
            page.evaluate("""() => {
              Object.defineProperty(visualViewport, 'height', { configurable: true, get: () => 340 });
              Object.defineProperty(visualViewport, 'offsetTop', { configurable: true, get: () => 12 });
              visualViewport.dispatchEvent(new Event('resize'));
            }""")
            field.focus()
            field.evaluate("() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)))")
            box = submit.bounding_box()
            assert box["y"] + box["height"] <= 352, box
            field_box = field.bounding_box()
            assert field_box["y"] >= 12 and field_box["y"] + field_box["height"] <= box["y"], field_box
        if screenshot_dir:
            page.screenshot(path=screenshot_dir / f"payment-{width}.png", animations="disabled")
        page.keyboard.press("Escape")
        expect(dialog).to_have_count(0)
        expect(create).to_be_focused()
        assert not errors, errors
        print(f"PASS payment form {width}px · RTL, focus, overflow and available viewport")
    finally:
        context.close()


def test_floating_header(browser, origin, width):
    context, page, errors = create_session(browser, origin, width, ["accounts.view", "internal.view"])
    try:
        sign_in(page, origin)
        header = page.get_by_role("banner", name="نوار ابزار اصلی")
        profile = header.get_by_role("button", name="حساب کاربری")
        entry_url = page.url
        profile.click()
        expect(page.get_by_role("dialog", name="حساب کاربری")).to_be_visible()
        assert page.url == entry_url
        page.go_back()
        expect(page.get_by_role("dialog", name="حساب کاربری")).to_have_count(0)
        expect(profile).to_be_focused()
        notifications = header.get_by_role("button", name="اعلان‌ها")
        notifications.click()
        expect(page.get_by_role("button", name="مشاهده همه اعلان‌ها")).to_be_visible()
        page.keyboard.press("Escape")
        expect(page.get_by_role("dialog", name="اعلان‌ها")).to_have_count(0)
        expect(notifications).to_be_focused()
        header.get_by_role("button", name="گفت‌وگوی سازمانی").click()
        expect(page.get_by_role("button", name="ورود به چت")).to_be_visible()
        page.keyboard.press("Escape")
        header.get_by_role("button", name="منوی اصلی").click()
        expect(page.get_by_role("dialog", name="منوی اصلی سامانه")).to_be_visible()
        page.keyboard.press("Escape")
        expect(header.get_by_role("button", name="منوی اصلی")).to_be_focused()
        assert page.evaluate("document.documentElement.scrollWidth <= innerWidth")
        assert not errors, errors
    finally:
        context.close()


def test_design_system(browser, origin, screenshot_dir):
    context, page, errors = create_session(browser, origin, 390, ["accounts.view", "settings.manage"])
    try:
        sign_in(page, origin)
        navigate(page, "/design-system")
        expect(page.get_by_role("heading", name="سیستم طراحی")).to_be_visible()
        invalid = page.get_by_role("textbox", name="مبلغ")
        assert invalid.get_attribute("aria-invalid") == "true"
        description_ids = invalid.get_attribute("aria-describedby").split()
        assert len(description_ids) == 2
        assert all(page.evaluate("(id) => Boolean(document.getElementById(id))", identifier) for identifier in description_ids)
        opener = page.get_by_role("button", name="بازکردن پنجره", exact=True)
        opener.click()
        modal = page.get_by_role("dialog", name="بررسی پنجره")
        trigger = modal.get_by_role("button", name="انتخاب در پنجره")
        trigger.click()
        search = modal.get_by_role("combobox", name="انتخاب در پنجره")
        expect(search).to_be_focused()
        search.fill("202")
        expect(search).to_have_attribute("aria-activedescendant", re.compile("option-0$"))
        expect(modal.get_by_role("option", name="گروه غرب")).to_be_visible()
        page.keyboard.press("Escape")
        expect(modal).to_be_visible()
        expect(trigger).to_be_focused()
        trigger.click()
        search.fill("۲۰۲")
        expect(modal.get_by_role("option", name="گروه غرب")).to_be_visible()
        page.keyboard.press("Enter")
        expect(trigger).to_contain_text("گروه غرب")
        second = modal.get_by_role("button", name="بازکردن پنل دوم")
        second.click()
        expect(page.get_by_role("dialog", name="پنل دوم")).to_be_visible()
        page.keyboard.press("Escape")
        expect(second).to_be_focused()
        assert page.evaluate("document.body.style.overflow") == "hidden"
        page.keyboard.press("Escape")
        expect(opener).to_be_focused()
        assert page.evaluate("document.body.style.overflow") != "hidden"
        if screenshot_dir:
            page.evaluate("document.querySelector('#main-scroll-container').scrollTop = 0")
            page.screenshot(path=screenshot_dir / "catalogue-mobile.png", animations="disabled")
        assert not errors, errors
        print("PASS design system · labels, nested Escape, search normalization and scroll lock")
    finally:
        context.close()
    context, page, _ = create_session(browser, origin, 390, ["accounts.view"])
    try:
        sign_in(page, origin)
        navigate(page, "/design-system")
        page.wait_for_url(lambda url: url.endswith("/"))
        expect(page.get_by_role("heading", name="سیستم طراحی")).to_have_count(0)
        print("PASS design system · restricted for a user without settings permission")
    finally:
        context.close()


def test_order_acknowledgement(browser, origin, width):
    collections = {
        "accounts": [{"id": "fixture-customer", "name": "مشتری آزمون", "ownerId": "user-ux", "priceClassCode": "PRICE_CLASS_2"}],
        "externalProducts": [{"id": "fixture-product", "name": "کالای آزمون", "sku": "FIXTURE-P1", "unitsPerCarton": 6,
                              "currencyCode": "IRR", "priceClasses": {"PRICE_CLASS_2": {"unitPrice": 1000, "currencyCode": "IRR"}}}],
    }
    context, page, errors = create_session(browser, origin, width, ["accounts.view", "quotes.view", "quotes.create", "internal.view"], collections)
    attempts = []

    def sync(route):
        orders = (route.request.post_data_json or {}).get("upserts", {}).get("salesOrders", [])
        rejected = []
        if orders:
            attempts.extend(row["id"] for row in orders)
            if len(attempts) == 1:
                rejected = [{"collection": "salesOrders", "id": attempts[0], "reason": "FIXTURE_REJECTION"}]
        return route.fulfill(json={"ok": True, "upserted": len(orders) - len(rejected), "deleted": 0,
                                   "serverVersion": 1 + len(attempts), "rejected": rejected})

    page.route(origin.rstrip("/") + "/api/v1/state/sync", sync)
    try:
        sign_in(page, origin)
        navigate(page, "/operations?tab=orders")
        page.get_by_role("button", name="سفارش جدید").click()
        dialog = page.get_by_role("dialog", name="ثبت سفارش عادی")
        for field, value in [("انتخاب مشتری", "مشتری آزمون"), ("انتخاب کالا برای سفارش", "کالای آزمون")]:
            dialog.get_by_role("button", name=field).click()
            dialog.get_by_role("option", name=re.compile(value)).click()
        quantity = dialog.get_by_role("textbox", name="تعداد کارتن یا واحد پایه")
        quantity.fill("۲")
        quantity.press("Tab")
        dialog.get_by_role("button", name="افزودن", exact=True).click()
        expect(dialog.get_by_text(re.compile(r"۱۲[٬,]۰۰۰ ریال")).first).to_be_visible()
        dialog.get_by_role("button", name="ذخیره پیش‌نویس سامانهٔ ارتباط با مشتری").click()
        expect(dialog.get_by_text("پایگاه دادهٔ سامانهٔ ارتباط با مشتری هنوز ذخیره را تأیید نکرده است.", exact=False)).to_be_visible()
        dialog.get_by_role("button", name="تلاش مجدد برای ذخیره").click()
        expect(dialog).to_have_count(0)
        expect(page.get_by_text("پیش‌نویس در پایگاه دادهٔ سامانهٔ ارتباط با مشتری تأیید شد.", exact=False)).to_be_visible()
        assert len(attempts) == 2 and attempts[0] == attempts[1], attempts
        assert not errors, errors
        print(f"PASS draft save and retry {width}px · same record ID and visible acknowledgment")
    finally:
        context.close()


def test_sales_definition_routes(browser, origin):
    for permitted in (True, False):
        rights = ["accounts.view", "quotes.view"] + (["internal.view"] if permitted else [])
        context, page, errors = create_session(browser, origin, 1440, rights)
        try:
            sign_in(page, origin)
            for label, tab, alias in [
                ("اهداف و تحقق فروش", "sales-targets", "fin-targets"),
                ("طرح‌های پورسانت", "commissions", "fin-commission"),
            ]:
                navigate(page, "/workspace/sales")
                tile = page.get_by_role("button", name=re.compile("^" + label))
                search = page.get_by_role("textbox", name="جست‌وجو در مشتریان و فروش")
                search.fill(label)
                if permitted:
                    tile.click()
                    expect(page).to_have_url(re.compile(r"/definitions\?tab=" + tab))
                    navigate(page, "/planned?item=" + alias)
                    expect(page).to_have_url(re.compile(r"/definitions\?tab=" + tab))
                else:
                    expect(tile).to_have_count(0)
                    navigate(page, "/definitions?tab=" + tab)
                    expect(page.get_by_text("دسترسی به این بخش مجاز نیست", exact=True)).to_be_visible()
                    navigate(page, "/planned?item=" + alias)
                    expect(page.get_by_text("بخش پیدا نشد", exact=True)).to_be_visible()
            assert not errors, errors
            print(f"PASS sales definitions · {'authorized' if permitted else 'unauthorized'} tiles and deep links")
        finally:
            context.close()


def test_route_map_drilldown(browser, origin, width):
    context, page, errors = create_session(browser, origin, width, ["accounts.view", "geo.view", "internal.view"])
    route_id = "11111111-1111-4111-8111-111111111111"
    detail_queries = []
    requests = []

    def report(route):
        url = urlsplit(route.request.url)
        params = parse_qs(url.query)
        requests.append(params)
        if url.path.endswith("filter-options"):
            return route.fulfill(json={"salesReps": [{"id": "R1", "name": "فروشنده آزمون"}], "supervisors": [],
                                       "products": [], "suppliers": [], "brands": [], "categories": [], "unavailable": []})
        if url.path.endswith("summary"):
            row = {"routeId": route_id, "routeCode": "R1", "routeName": "مسیر آزمون",
                   "location": {"latitude": 35.7, "longitude": 51.4}, "customerCount": 2 if params.get("salesRepIds") else 7,
                   "activeCustomerCount": 1, "invoicedSales": 10000000, "missingCoordinateCount": 0, "metricAvailability": {}}
            return route.fulfill(json={"rows": [row], "permittedMetrics": ["customerCount", "activeCustomerCount", "invoicedSales"], "caveats": []})
        detail_queries.append(params)
        return route.fulfill(json={"route": {"RouteId": route_id, "RouteCode": "R1", "RouteName": "مسیر آزمون"},
                                   "customers": [{"id": "fixture-customer", "name": "مشتری آزمون", "latitude": 35.7, "longitude": 51.4,
                                                  "status": "BOUGHT", "invoiceCount": 1}], "topProducts": [], "warnings": []})

    tile = base64.b64decode("R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7")
    page.route("https://tile.openstreetmap.org/**", lambda route: route.fulfill(content_type="image/gif", body=tile))
    page.route(origin.rstrip("/") + "/api/v1/erp/route-map/**", report)
    try:
        sign_in(page, origin)
        navigate(page, "/geo-intelligence?mode=operations")
        atlas = page.get_by_role("region", name="اطلس تحلیلی مسیرهای فروش")
        marker = atlas.get_by_role("button", name="R1 · مسیر آزمون", exact=True)
        expect(marker).to_contain_text("۷ مشتری")
        atlas.get_by_role("button", name="فیلتر پیشرفته").click()
        atlas.get_by_role("button", name="فروشنده", exact=False).click()
        atlas.get_by_role("checkbox", name="فروشنده آزمون").check()
        expect(marker).to_contain_text("۲ مشتری")
        atlas.get_by_role("button", name="بستن فیلترها").click()
        atlas.get_by_role("button", name="فروش فاکتور قبل از برگشت", exact=True).click()
        atlas.locator("button[aria-haspopup=listbox]").click()
        atlas.get_by_role("option", name="فروش فاکتور قبل از برگشت", exact=True).click()
        expect(marker).to_contain_text("ریال")
        marker.click()
        dialog = atlas.get_by_role("dialog", name="جزئیات مسیر")
        expect(dialog.get_by_text("مشتری آزمون", exact=True)).to_be_visible()
        assert detail_queries[0].get("salesRepIds") == ["R1"], detail_queries
        before = len(requests)
        dialog.get_by_role("button", name="نمایش مشتریان روی نقشه").click()
        atlas.get_by_role("button", name="خوشهٔ ۱ مشتری").click()
        pin = atlas.get_by_role("button", name="مشتری آزمون", exact=True)
        pin.click()
        expect(atlas.get_by_role("link", name="مشاهده جزئیات")).to_have_attribute("href", "/accounts/fixture-customer")
        atlas.get_by_role("button", name="وضعیت خرید و ویزیت روی نقشه").click()
        atlas.get_by_role("option", name="در بازه بدون ویزیت", exact=True).click()
        expect(pin).to_have_count(0)
        assert len(requests) == before and not errors, (requests, errors)
        print(f"PASS atlas {width}px · pointer, filters, route to cluster to customer, stable queries")
    finally:
        context.close()


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--origin", default="http://127.0.0.1:4198")
    parser.add_argument("--browser", choices=("chromium", "webkit"), default="chromium")
    parser.add_argument("--executable")
    parser.add_argument("--design-origin")
    parser.add_argument("--screenshots", type=Path)
    parser.add_argument("--delivery", action="store_true", help="Run draft, permissions and map regression scenarios")
    args = parser.parse_args()
    if args.screenshots:
        args.screenshots.mkdir(parents=True, exist_ok=True)
    with sync_playwright() as playwright:
        options = {"executable_path": args.executable} if args.executable else {}
        browser = getattr(playwright, args.browser).launch(**options)
        try:
            for width in (320, 390, 1440):
                run_payment_form(browser, args.origin, width, args.screenshots)
            for width in (320, 1440):
                test_floating_header(browser, args.origin, width)
            if args.design_origin:
                test_design_system(browser, args.design_origin, args.screenshots)
            if args.delivery:
                for width in (390, 1440):
                    test_order_acknowledgement(browser, args.origin, width)
                    test_route_map_drilldown(browser, args.origin, width)
                test_sales_definition_routes(browser, args.origin)
        finally:
            browser.close()


if __name__ == "__main__":
    main()
