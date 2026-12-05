// Tạo ảnh Open Graph mặc định: node scripts/make-og.mjs (cần Chrome; đặt CHROME_PATH nếu khác)
import { chromium } from '@playwright/test';
const b = await chromium.launch({ executablePath: process.env.CHROME_PATH || '/usr/bin/google-chrome' });
const p = await b.newPage({ viewport: { width: 1200, height: 630 } });
await p.setContent(`<html><body style="margin:0;width:1200px;height:630px;background:linear-gradient(135deg,#0f2a5c,#16397a);font-family:system-ui;color:#fff;display:flex;flex-direction:column;justify-content:center;padding:0 80px;box-sizing:border-box">
<div style="font-size:64px;font-weight:800;line-height:1.15">Vận chuyển hàng hóa liên tỉnh</div>
<div style="font-size:40px;margin-top:16px;color:#fdba74;font-weight:700">Một đầu mối · nhiều tuyến</div>
<div style="font-size:28px;margin-top:40px;opacity:.9">Gửi yêu cầu – nhận báo giá – điều phối qua mạng lưới nhà xe đối tác</div></body></html>`);
await p.screenshot({ path: 'public/og-default.png' });
await b.close();
