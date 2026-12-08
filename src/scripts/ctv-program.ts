// Trang /ctv/: tải bảng thưởng do chủ doanh nghiệp nhập trong trang quản trị (không có số tiền nào viết sẵn trong mã).
const vnd = (n: number) => n.toLocaleString('vi-VN') + 'đ';
const box = document.getElementById('ctv-tiers');
const extra = document.getElementById('ctv-extra');
if (box) {
  fetch('/api/ctv/program').then((r) => (r.ok ? r.json() : Promise.reject(r.status))).then((d: {
    tiers: { vehicle_label: string; route_label: string; amount_vnd: number }[]; recurring_bonus_vnd: number; recurring_months: number; min_payout_vnd: number; payout_note: string;
  }) => {
    box.replaceChildren();
    if (!d.tiers.length) { const p = document.createElement('p'); p.className = 'notice'; p.textContent = box.dataset.empty || ''; box.append(p); }
    else {
      const t = document.createElement('table'); t.className = 'simple';
      const head = t.createTHead().insertRow();
      for (const h of ['Loại xe', 'Tuyến', 'Thưởng mỗi chuyến']) { const th = document.createElement('th'); th.textContent = h; head.append(th); }
      const tb = t.createTBody();
      for (const x of d.tiers) { const tr = tb.insertRow(); for (const v of [x.vehicle_label, x.route_label, vnd(x.amount_vnd)]) tr.insertCell().textContent = v; }
      box.append(t);
    }
    const notes: string[] = [];
    if (d.recurring_bonus_vnd > 0) notes.push(`Khách doanh nghiệp đi hàng đều: cộng thêm ${vnd(d.recurring_bonus_vnd)} cho mỗi chuyến tiếp theo trong ${d.recurring_months} tháng đầu.`);
    if (d.min_payout_vnd > 0) notes.push(`Chi trả khi tiền được rút từ ${vnd(d.min_payout_vnd)} trở lên; chưa đủ thì cộng dồn sang tháng sau.`);
    if (d.payout_note) notes.push(d.payout_note);
    if (extra) extra.textContent = notes.join(' ');
  }).catch(() => { box.replaceChildren(); const p = document.createElement('p'); p.textContent = 'Chưa tải được bảng thưởng. Vui lòng thử lại sau hoặc gọi công ty.'; box.append(p); });
}
export {};
