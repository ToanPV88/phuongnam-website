// Tạo ảnh Open Graph mặc định: node scripts/make-og.mjs (cần Chrome; đặt CHROME_PATH nếu khác)
import { chromium } from '@playwright/test';
import { readFileSync } from 'node:fs';
const truck = readFileSync('public/favicon.svg', 'utf8');
const b = await chromium.launch({ executablePath: process.env.CHROME_PATH || '/usr/bin/google-chrome' });
const p = await b.newPage({ viewport: { width: 1200, height: 630 } });
await p.setContent(`<html><body style="margin:0;width:1200px;height:630px;background:radial-gradient(900px 500px at 90% 0%,#2b7fd9 0%,transparent 60%),linear-gradient(135deg,#0a2a57,#0f3f82 60%,#1f6fd1);font-family:'Be Vietnam Pro',system-ui,sans-serif;color:#fff;display:flex;flex-direction:column;justify-content:center;padding:0 90px;box-sizing:border-box">
<div style="display:flex;align-items:center;gap:22px"><div style="width:110px;height:110px">${truck}</div><div><div style="font-style:italic;font-weight:700;color:#a8dca0;font-size:30px">Công ty vận tải</div><div style="font-weight:800;font-size:58px;letter-spacing:1px">PHƯƠNG NAM</div></div></div>
<div style="font-size:60px;font-weight:800;line-height:1.15;margin-top:46px">Vận chuyển hàng hóa liên tỉnh</div>
<div style="font-size:34px;margin-top:14px;color:#9ee6a6;font-weight:700">Nhận tận nơi · Báo giá rõ ràng · Giao tận nơi</div></body></html>`);
await p.waitForTimeout(300);
await p.screenshot({ path: 'public/og-default.png' });
await b.close();
