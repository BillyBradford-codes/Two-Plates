"""End-to-end UI smoke test in headless Chrome at phone size.

Walks first-run setup -> planned week -> swap -> recipe -> groceries -> recipes -> favorites -> settings,
fails on any JavaScript error, and saves screenshots to tests/ui/shots/.
Usage: python3 tests/ui/smoke.py [--chrome /path/to/chrome]
"""
import contextlib, http.server, os, shutil, socketserver, sys, threading, time
from functools import partial
from playwright.sync_api import sync_playwright

ROOT = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
WWW = os.path.join(ROOT, 'app', 'src', 'main', 'assets', 'www')
SHOTS = os.path.join(ROOT, 'tests', 'ui', 'shots')
os.makedirs(SHOTS, exist_ok=True)

class Quiet(http.server.SimpleHTTPRequestHandler):
    def log_message(self, *a):
        pass
    extensions_map = {**http.server.SimpleHTTPRequestHandler.extensions_map, '.js': 'text/javascript', '.json': 'application/json', '.woff2': 'font/woff2'}

def serve():
    handler = partial(Quiet, directory=WWW)
    httpd = socketserver.TCPServer(('127.0.0.1', 0), handler)
    threading.Thread(target=httpd.serve_forever, daemon=True).start()
    return httpd

def main():
    chrome = None
    if '--chrome' in sys.argv:
        chrome = sys.argv[sys.argv.index('--chrome') + 1]
    else:
        chrome = shutil.which('google-chrome') or shutil.which('chromium')
    httpd = serve()
    port = httpd.server_address[1]
    errors = []
    dark = '--dark' in sys.argv
    with sync_playwright() as p:
        browser = p.chromium.launch(executable_path=chrome, args=['--no-sandbox'])
        ctx = browser.new_context(viewport={'width': 412, 'height': 915}, device_scale_factor=2, is_mobile=True, has_touch=True, color_scheme='dark' if dark else 'light')
        page = ctx.new_page()
        page.on('console', lambda m: errors.append(f'console.{m.type}: {m.text}') if m.type in ('error',) else None)
        page.on('pageerror', lambda e: errors.append(f'pageerror: {e}'))
        sfx = '-dark' if dark else ''
        def shot(name, full=False):
            page.wait_for_timeout(250)
            page.screenshot(path=os.path.join(SHOTS, f'{name}{sfx}.png'), full_page=full)
        t0 = time.time()
        page.goto(f'http://127.0.0.1:{port}/index.html')
        page.wait_for_selector('text=Who\'s eating?', timeout=30000)
        print(f'loaded in {time.time() - t0:.1f}s')
        shot('01-setup')
        # type like a person would: clear the field, type, move on (the field must not snap back mid-typing)
        def typein(el, text):
            el.click(); page.keyboard.press('Control+A'); page.keyboard.press('Backspace'); page.keyboard.type(text); page.keyboard.press('Tab')
        names = page.locator('.panel input:not([inputmode])').all()
        typein(names[0], 'Alex')
        nums = page.locator('.panel input[inputmode=decimal]').all()
        for el, v in zip(nums[:4], ['2600', '190', '270', '80']):
            typein(el, v)
        assert [x.input_value() for x in nums[:4]] == ['2600', '190', '270', '80'], [x.input_value() for x in nums[:4]]
        typein(page.locator('.panel input:not([inputmode])').nth(1), 'Sam')
        nums = page.locator('.panel input[inputmode=decimal]').all()
        for el, v in zip(nums[4:8], ['1700', '125', '160', '60']):
            typein(el, v)
        assert [x.input_value() for x in nums[4:8]] == ['1700', '125', '160', '60'], [x.input_value() for x in nums[4:8]]
        shot('02-setup-filled')
        page.click('button:has-text("Next")')
        page.wait_for_selector('text=Which meals should we plan?')
        shot('03-setup-meals')
        page.click('button:has-text("Next")')
        page.wait_for_selector('text=Anything to avoid?')
        page.click('button.chip:has-text("Shellfish")')
        page.fill('input[placeholder="mushrooms, olives, cilantro"]', 'olives')
        page.locator('input[placeholder="mushrooms, olives, cilantro"]').blur()
        shot('04-setup-avoid')
        page.click('button:has-text("Next")')
        page.wait_for_selector('text=Where do you shop?')
        shot('04b-setup-store')
        t1 = time.time()
        page.click('button:has-text("Plan our first week")')
        page.wait_for_selector('.meal__title', timeout=60000)
        print(f'planned in {time.time() - t1:.1f}s')
        shot('05-plan')
        shot('05b-plan-full', full=True)
        # snacks are simple foods; the swap button picks a different one for that person
        before_snack = page.locator('.snack').first.inner_text()
        page.locator('.snack').first.locator('button').click()
        page.wait_for_timeout(300)
        after_snack = page.locator('.snack').first.inner_text()
        assert before_snack != after_snack, 'snack did not change'
        print('snack swap:', before_snack.splitlines()[0], '->', after_snack.splitlines()[0])
        page.wait_for_selector('.freshline', timeout=10000)
        print('fresh line:', page.locator('.freshline').inner_text().strip())
        print('uses-up hints this day:', page.locator('.usesup').count())
        # swap the dinner
        dinner = page.locator('.meal', has_text='Dinner').first
        old = dinner.locator('.meal__title').inner_text()
        dinner.locator('button[aria-label="Swap this meal"]').click()
        page.wait_for_selector('text=Not this week')
        shot('06-swap-sheet')
        page.click('button.option:has-text("Not this week")')
        page.wait_for_selector('text=Swapped in')
        shot('07-swapped')
        page.click('button:has-text("Done")')
        new = page.locator('.meal', has_text='Dinner').first.locator('.meal__title').inner_text()
        print('swap:', old, '->', new)
        assert old != new, 'dinner did not change'
        # like it and open recipe
        page.locator('.meal', has_text='Dinner').first.locator('button[aria-label="Like"]').click()
        page.locator('.meal', has_text='Dinner').first.locator('.meal__title').click()
        page.wait_for_selector('text=Cooking for this meal')
        page.wait_for_selector('.ing li')
        shot('08-recipe')
        shot('08b-recipe-full', full=True)
        if page.locator('.freshlist li').count():
            print('fresh panel:', page.locator('.freshlist li').first.inner_text().replace('\n', ' | '))
        page.go_back()
        page.wait_for_selector('.meal__title')
        # next day
        page.locator('.day').nth(3).click()
        shot('09-plan-day4')
        # groceries
        page.click('a.nav__item:has-text("Groceries")')
        page.wait_for_selector('.check', timeout=30000)
        page.wait_for_selector('.fresh-sum')
        print('fresh summary:', page.locator('.fresh-sum').inner_text().replace('\n', ' | '))
        shot('10-groceries')
        shot('10b-groceries-full', full=True)
        # "Change" opens Settings with the Groceries section already open
        page.click('.fresh-sum a:has-text("Change")')
        page.wait_for_selector('text=Where you shop')
        assert page.locator('button:has-text("Market Basket")').is_visible(), 'groceries settings not open'
        # recipes
        page.click('a.nav__item:has-text("Recipes")')
        page.fill('input[type=search]', 'salmon')
        page.wait_for_timeout(600)
        shot('11-recipes-search')
        page.click('button.chip:has-text("High protein")')
        page.wait_for_timeout(300)
        page.click('button:has-text("Add from a link")')
        page.wait_for_selector('text=Add a recipe from a link')
        shot('12-import-sheet')
        page.keyboard.press('Escape')
        # favorites
        page.click('a.nav__item:has-text("Favorites")')
        page.wait_for_selector('.item__title')
        shot('13-favorites')
        # settings
        page.click('a.nav__item:has-text("Settings")')
        page.wait_for_selector('text=Daily targets')
        shot('14-settings')
        shot('14b-settings-full', full=True)
        # shop at BJ's: the groceries screen should switch to warehouse sizes
        page.click('summary:has-text("Groceries")')
        page.wait_for_selector('button:has-text("BJ\'s")')
        shot('14c-settings-groceries')
        page.click('button:has-text("BJ\'s")')
        page.click('a.nav__item:has-text("Groceries")')
        page.wait_for_selector('.fresh-sum')
        assert 'BJ' in page.locator('.fresh-sum').inner_text(), 'store did not switch'
        shot('14d-groceries-bjs', full=True)
        page.click('a.nav__item:has-text("Settings")')
        page.wait_for_selector('text=Daily targets')
        if not page.locator('button:has-text("Stop & Shop")').is_visible():
            page.click('summary:has-text("Groceries")')
        page.click('button:has-text("Stop & Shop")')
        # next week plan (favourite cooldown etc)
        page.click('a.nav__item:has-text("Plan")')
        page.click('button[aria-label="Next week"]')
        page.click('button:has-text("Plan this week")')
        page.wait_for_selector('.meal__title', timeout=60000)
        shot('15-next-week')
        page.click('a.nav__item:has-text("Groceries")')
        page.wait_for_selector('.check', timeout=30000)
        page.click('button[aria-label="Next week"]')
        page.wait_for_timeout(400)
        page.wait_for_selector('.check', timeout=30000)
        if page.locator('text=Left from last week').count():
            print('next week starts with leftovers from this week:', page.locator('.section:has-text("Left from last week") .item__title').all_inner_texts()[:6])
        shot('16-next-week-groceries', full=True)
        page.click('a.nav__item:has-text("Plan")')
        page.wait_for_selector('.meal__title', timeout=30000)
        # reload persists
        page.reload()
        page.wait_for_selector('.meal__title', timeout=30000)
        browser.close()
    httpd.shutdown()
    if errors:
        print('ERRORS:')
        for e in errors:
            print(' ', e)
        sys.exit(1)
    print('UI smoke test passed; screenshots in', SHOTS)

if __name__ == '__main__':
    main()
