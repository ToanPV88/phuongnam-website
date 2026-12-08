import { expect, test } from '@playwright/test';

const PAGES = ['/', '/dich-vu/', '/dich-vu/van-chuyen-hang-lien-tinh/', '/tuyen-van-chuyen/', '/tuyen-van-chuyen/ho-chi-minh/ha-noi/', '/bang-gia/', '/yeu-cau-bao-gia/', '/gioi-thieu/', '/lien-he/', '/chinh-sach-bao-mat/', '/dieu-kien-dich-vu/', '/ctv/', '/hinh-anh-video/'];

test.describe('T01 trang chính', () => {
  for (const p of PAGES) {
    test(`${p}: 200, 1 H1, không tràn ngang, không lỗi console`, async ({ page }) => {
      const errors: string[] = [];
      page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
      page.on('pageerror', (e) => errors.push(String(e)));
      const r = await page.goto(p);
      expect(r?.status()).toBe(200);
      await expect(page.locator('h1')).toHaveCount(1);
      const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
      expect(overflow).toBeLessThanOrEqual(0);
      expect(await page.locator('link[rel=canonical]').getAttribute('href')).toMatch(new RegExp(p.replace(/\//g, '\\/') + '$'));
      expect(errors).toEqual([]);
    });
  }
});

test('T10: URL không tồn tại → 404 thật', async ({ page }) => {
  const r = await page.goto('/khong-co-trang-nay/');
  expect(r?.status()).toBe(404);
  await expect(page.locator('h1')).toHaveText('Không tìm thấy trang');
});

test('T17: không ngụ ý sở hữu xe, không bịa số liệu', async ({ page }) => {
  for (const p of ['/', '/gioi-thieu/']) {
    await page.goto(p);
    const text = (await page.locator('main').innerText()).toLowerCase();
    for (const bad of ['đội xe', 'xe của chúng tôi', 'hơn 100', 'khách hàng tin dùng', '5 sao', 'giá rẻ nhất']) expect(text, `${p} chứa "${bad}"`).not.toContain(bad);
  }
});

test('form: thiếu trường → báo lỗi, không gửi', async ({ page }) => {
  await page.goto('/yeu-cau-bao-gia/');
  let posted = false;
  page.on('request', (r) => { if (r.url().includes('/api/quotes')) posted = true; });
  await page.locator('#main-form button[type=submit]').click();
  await expect(page.locator('#main-form-phone-err')).not.toBeEmpty();
  await expect(page.locator('#main-form-pickup-err')).not.toBeEmpty();
  expect(posted).toBe(false);
});

test('T02 + T04: gửi form thành công một lần, double click không tạo trùng, generate_lead 1 lần', async ({ page, request }, info) => {
  await page.goto('/?utm_source=google&utm_medium=cpc&utm_campaign=e2e-' + info.project.name);
  await page.evaluate(() => { (window as any).__ev = []; const orig = window.pnTrack; window.pnTrack = (e: string, p?: any) => { (window as any).__ev.push(e); orig?.(e, p); }; });
  await page.goto('/yeu-cau-bao-gia/');
  await page.evaluate(() => { (window as any).__ev = []; const orig = window.pnTrack; window.pnTrack = (e: string, p?: any) => { (window as any).__ev.push(e); orig?.(e, p); }; });
  const f = page.locator('#main-form');
  await f.locator('[name=pickup]').selectOption('TP. Hồ Chí Minh');
  await f.locator('[name=pickup_detail]').fill('Thủ Đức');
  await f.locator('[name=dropoff]').selectOption('Đà Nẵng');
  await f.locator('[name=cargo_type]').selectOption('noi-that');
  await f.locator('[name=phone]').fill('0912 345 6' + String(Math.floor(Math.random() * 90) + 10));
  await f.locator('[name=company]').fill('E2E Test ' + info.project.name);
  const responses: number[] = [];
  page.on('response', (r) => { if (r.url().includes('/api/quotes')) responses.push(r.status()); });
  await f.locator('button[type=submit]').dblclick();
  await expect(page.locator('.success-box .ref')).toHaveText(/^PN-[A-Z2-9]{8}$/);
  await page.waitForTimeout(500);
  expect(responses.filter((s) => s === 201)).toHaveLength(1);
  const ev = await page.evaluate(() => (window as any).__ev);
  expect(ev.filter((e: string) => e === 'generate_lead')).toHaveLength(1);
  expect(ev).toContain('quote_form_start');
});

test('trang tuyến điền sẵn điểm đi/đến; trang nháp noindex', async ({ page }) => {
  await page.goto('/tuyen-van-chuyen/ho-chi-minh/ha-noi/');
  await expect(page.locator('#route-form [name=pickup]')).toHaveValue('TP. Hồ Chí Minh');
  await expect(page.locator('#route-form [name=dropoff]')).toHaveValue('Hà Nội');
  expect(await page.locator('meta[name=robots]').getAttribute('content')).toContain('noindex');
});

test('mobile: thanh CTA không che nút gửi form', async ({ page }, info) => {
  test.skip(!info.project.name.startsWith('mobile'), 'chỉ mobile');
  await page.goto('/yeu-cau-bao-gia/');
  const btn = page.locator('#main-form button[type=submit]');
  await btn.scrollIntoViewIfNeeded();
  const b = await btn.boundingBox();
  const bar = await page.locator('.mbar').boundingBox();
  expect(b && bar && b.y + b.height <= bar.y + 1).toBeTruthy();
  await page.goto('/');
  await expect(page.locator('.mbar a.primary')).toBeVisible();
  await page.locator('.menu-btn').click();
  await expect(page.locator('#mnav')).toBeVisible();
});

test('bàn phím: skip link và focus form', async ({ page }, info) => {
  test.skip(info.project.name !== 'desktop-1440');
  await page.goto('/');
  await page.keyboard.press('Tab');
  await expect(page.locator('.skip')).toBeFocused();
});

test('T08: admin chưa đăng nhập bị chuyển hướng; API 401', async ({ page, request }) => {
  const r = await request.get('/api/admin/leads');
  expect(r.status()).toBe(401);
  await page.goto('/admin/');
  await expect(page).toHaveURL(/\/admin\/login/);
  expect(await page.locator('meta[name=robots]').getAttribute('content')).toContain('noindex');
});

test('admin: đăng nhập, thấy lead, đổi trạng thái, xem thống kê nguồn', async ({ page }, info) => {
  test.skip(info.project.name !== 'desktop-1440');
  await page.goto('/admin/login');
  await page.fill('[name=u]', 'admin');
  await page.fill('[name=p]', 'local-admin-pass');
  await page.click('button[type=submit]');
  await expect(page).toHaveURL(/\/admin\/$/);
  const row = page.locator('#leads tbody tr').first();
  await expect(row).toBeVisible();
  await row.click();
  await expect(page.locator('#detail h2')).toContainText('Lead PN-');
  await page.locator('#detail select[name=status]').selectOption('CONTACTED');
  await page.locator('#detail textarea').fill('Đã gọi (e2e)');
  await page.locator('#detail button', { hasText: 'Lưu thay đổi' }).click();
  await expect(page.locator('#detail p[role=status]')).toHaveText('Đã lưu');
  await page.locator('[data-view=stats]').click();
  await expect(page.locator('#stats')).toContainText('paid_search');
});

test('ảnh: không gọi ảnh minh họa là thực tế, kể cả tiêu đề bộ ảnh theo dịch vụ', async ({ page }) => {
  await page.goto('/');
  const photos = page.locator('figure.photo');
  expect(await photos.count()).toBeGreaterThan(3);
  // ảnh minh họa không được gọi là "thực tế"
  await expect(page.getByRole('heading', { name: 'Hình ảnh giao nhận thực tế' })).toHaveCount(0);
  const broken = await page.evaluate(() => [...document.querySelectorAll('figure.photo img')].filter((i) => (i as HTMLImageElement).complete && (i as HTMLImageElement).naturalWidth === 0).length);
  expect(broken).toBe(0);
  // bộ ảnh theo dịch vụ đang là ảnh minh họa → tiêu đề không được có "thực tế"
  await page.goto('/dich-vu/van-chuyen-may-moc/');
  const gh = page.locator('h2[id^="g-gallery:"]');
  await expect(gh).toHaveText(/^Hình ảnh: /);
  await expect(gh).not.toContainText('thực tế');
});

test('bấm nút Gọi được đếm vào /api/events; trang tuyến vùng và bài viết hiển thị', async ({ page }) => {
  await page.goto('/');
  const btn = page.locator('a[href^="tel:"]:visible').first();
  await expect(btn).toBeVisible();
  const req = page.waitForRequest((r) => r.url().endsWith('/api/events') && r.method() === 'POST');
  await btn.evaluate((a) => a.addEventListener('click', (e) => e.preventDefault(), { once: true }));
  await btn.click();
  const r = await req;
  const raw = r.postDataBuffer()?.toString('utf8') || r.postData() || '';
  if (raw) expect(JSON.parse(raw).e).toBe('click_call'); // sendBeacon: một số trình duyệt không lộ body cho Playwright
  expect((await r.response())?.status() ?? 204).toBe(204);
  await page.goto('/tuyen-van-chuyen/ho-chi-minh/mien-tay/');
  await expect(page.locator('h1')).toContainText('miền Tây');
  await expect(page.locator('.region-list li')).toHaveCount(6);
  await page.goto('/kinh-nghiem/');
  expect(await page.locator('.post-card').count()).toBeGreaterThanOrEqual(4);
});

test('cộng tác viên: đăng ký, gửi đơn, thấy trạng thái; chặn đơn trùng', async ({ page }, info) => {
  test.skip(info.project.name !== 'mobile-390', 'chạy một kích thước (giới hạn đăng ký theo IP)');
  const rnd = () => String(Math.floor(Math.random() * 1e8)).padStart(8, '0');
  await page.goto('/ctv/tai-khoan/#dang-ky');
  await page.fill('#r-name', 'Trần Thị Lan');
  await page.fill('#r-phone', '09' + rnd());
  await page.fill('#r-pw', 'matkhau-e2e');
  await page.check('#dang-ky [name=consent]');
  await page.click('#dang-ky button[type=submit]');
  await expect(page.locator('#ctv-app')).toBeVisible();
  await expect(page.locator('#ctv-auth')).toBeHidden();
  const cust = '03' + rnd();
  const send = async () => {
    await page.fill('#f-phone', cust); await page.fill('#f-pickup', 'Thủ Đức, TP.HCM'); await page.fill('#f-dropoff', 'Hà Nội');
    await page.fill('#f-cargo', '2 tấn nội thất'); await page.selectOption('#f-when', 'trong-tuan'); await page.fill('#f-intro', 'Chị Lan bán nội thất giới thiệu');
    await page.check('#ctv-ref [name=talked_to_customer]'); await page.click('#ctv-ref button[type=submit]');
  };
  await send();
  await expect(page.locator('#ctv-ref .form-status')).toContainText('Đã gửi đơn');
  await expect(page.locator('.ctv-ref')).toHaveCount(1);
  await expect(page.locator('.ctv-ref .pill')).toHaveText('Đã nhận');
  await send();
  await expect(page.locator('#ctv-ref .err').first()).toContainText('đã có trong hệ thống');
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  expect(overflow).toBeLessThanOrEqual(0);
});

test('liên hệ: bản đồ lazy-load + nút Chỉ đường theo tọa độ trong config', async ({ page }) => {
  await page.goto('/lien-he/');
  const frame = page.locator('.map-frame iframe');
  await expect(frame).toHaveAttribute('loading', 'lazy');
  expect(await frame.getAttribute('src')).toMatch(/^https:\/\/www\.google\.com\/maps\?q=10\.867382,106\.634094/);
  const dir = page.locator('.map-actions a[data-cta=map_directions]');
  await expect(dir).toHaveText('Chỉ đường');
  expect(await dir.getAttribute('href')).toBe('https://www.google.com/maps/dir/?api=1&destination=10.867382,106.634094');
  const ld = await page.locator('script[type="application/ld+json"]').allTextContents();
  const biz = ld.map((t) => JSON.parse(t)).find((o) => o['@type'] === 'LocalBusiness');
  expect(biz?.geo).toEqual({ '@type': 'GeoCoordinates', latitude: 10.867382, longitude: 106.634094 });
});
