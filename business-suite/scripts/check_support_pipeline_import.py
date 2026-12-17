"""Read-only integration check; run after lovable auth-session --json --self.

Uses the existing Support page and its authenticated requests. Never opens a
contact thread or sends a message. Screenshots stay under /tmp/browser.
"""
import asyncio
import re
from pathlib import Path
from playwright.async_api import async_playwright
from lovable_playwright_defaults import signed_in_context

ROOT = Path(__file__).resolve().parents[1]
SHOTS = Path('/tmp/browser/support-import')
EXPECTED_COUNTS = {'customer': 31, 'pending': 37, 'onboarding_lapsed': 6}


def check_records(records, expected):
    imported = {c['source_ref']: c for c in records if c['source'] == 'manual' and c['source_ref'] in expected}
    assert len(imported) == 74, f'Expected 74 imported contacts, got {len(imported)}'
    for ref, fields in expected.items():
        c = imported[ref]
        _, name, phone, email, status = fields
        assert c['name'] == name and c['status'] == status, ref
        assert c['phone'] == (phone or None), ref
        assert c['email'] == (email.lower().strip() or None), ref
        assert c['whatsapp_number_id'] is None and c['created_by'] is None, ref
        assert c['receive_everything'] is False, ref
        assert c['unread'] is False, ref
        assert c['last_message_at'] is None and c['last_message_preview'] is None, ref


async def main():
    sql = (ROOT / 'drizzle/migrations/0186_support_crm_pipeline_one_off_import.sql').read_text()
    raw = re.search(r'\$crm\$(.*?)\$crm\$', sql, re.S)
    assert raw is not None
    fields = [line.split('|') for line in raw.group(1).strip().splitlines()]
    assert len(fields) == 74
    expected = {'crm:' + f[0]: f for f in fields}
    assert len(expected) == 74
    SHOTS.mkdir(parents=True, exist_ok=True)
    async with async_playwright() as p:
        browser = await p.chromium.launch(headless=True)
        context = await signed_in_context(browser)
        page = await context.new_page()
        errors = []
        requests = []
        page.on('pageerror', lambda e: errors.append(str(e)))
        page.on('request', lambda r: requests.append(r) if '/rpc/support_list_contacts' in r.url else None)
        await page.goto('http://localhost:8080/support', wait_until='domcontentloaded')
        await page.get_by_text('74 contacts · 0 unread', exact=True).wait_for(timeout=60000)
        assert requests, 'Support list request missing'
        req = requests[0]
        headers = {k: v for k, v in (await req.all_headers()).items() if k in ('authorization', 'apikey', 'content-type')}
        rest = req.url.split('/rpc/')[0]
        response = await context.request.get(rest + '/support_contacts', headers=headers,
                                             params={'select': '*', 'source': 'eq.manual'})
        assert response.ok, 'Authenticated contact read failed'
        check_records(await response.json(), expected)
        await page.screenshot(path=str(SHOTS / 'all.png'))
        for label, status in [('Live', 'customer'), ('Pending', 'pending'), ('Not onboarded', 'onboarding_lapsed')]:
            count = EXPECTED_COUNTS[status]
            await page.get_by_role('button', name=f'{label} {count}', exact=True).click()
            await page.get_by_text(f'{count} contacts · 0 unread', exact=True).wait_for()
            visible = page.locator('button').filter(has=page.locator('span.truncate'))
            assert await visible.count() == count, f'{label} visible count mismatch'
            print(f'{label}: {count} contacts verified')
            await page.screenshot(path=str(SHOTS / f'{status}.png'))
        assert not errors, errors
        print('All 74 records, normalized fields, status tabs and zero unread verified; no messages sent.')
        await browser.close()


if __name__ == '__main__':
    asyncio.run(main())