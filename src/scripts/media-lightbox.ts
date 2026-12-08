// Xem ảnh lớn / phát video. Dùng ủy quyền sự kiện nên chạy cả với ô được chèn sau (khối trang chủ tải bằng fetch).
const dlg = document.getElementById('media-lightbox') as HTMLDialogElement | null;
if (dlg) {
  const body = dlg.querySelector('.mlb-body') as HTMLElement;
  const cap = dlg.querySelector('.mlb-cap') as HTMLElement;
  let items: HTMLElement[] = [];
  let idx = 0;
  const stop = () => body.replaceChildren();
  const show = (i: number) => {
    idx = (i + items.length) % items.length;
    const it = items[idx];
    const label = it.dataset.caption || '';
    stop();
    if (it.dataset.yt) {
      const f = document.createElement('iframe');
      f.src = `https://www.youtube-nocookie.com/embed/${encodeURIComponent(it.dataset.yt)}?autoplay=1&rel=0`;
      f.title = label;
      f.allow = 'autoplay; encrypted-media; picture-in-picture; fullscreen';
      f.allowFullscreen = true;
      f.referrerPolicy = 'strict-origin-when-cross-origin';
      body.append(f);
    } else if (it.dataset.kind === 'video') {
      const v = document.createElement('video');
      v.src = it.dataset.src || '';
      v.controls = true;
      v.autoplay = true;
      v.playsInline = true;
      v.preload = 'metadata';
      const poster = it.querySelector('img');
      if (poster) v.poster = poster.src;
      body.append(v);
    } else {
      const img = document.createElement('img');
      img.src = it.dataset.src || '';
      img.alt = label;
      body.append(img);
    }
    cap.textContent = label;
    dlg.classList.toggle('single', items.length < 2);
  };
  document.addEventListener('click', (e) => {
    const btn = (e.target as HTMLElement).closest('.media-open');
    if (!btn) return;
    const fig = btn.closest('.media-item') as HTMLElement | null;
    const grid = fig?.parentElement;
    if (!fig || !grid) return;
    e.preventDefault();
    items = Array.from(grid.querySelectorAll<HTMLElement>('.media-item'));
    show(items.indexOf(fig));
    if (!dlg.open) dlg.showModal();
  });
  dlg.querySelector('.mlb-close')!.addEventListener('click', () => dlg.close());
  dlg.querySelector('.mlb-prev')!.addEventListener('click', () => show(idx - 1));
  dlg.querySelector('.mlb-next')!.addEventListener('click', () => show(idx + 1));
  dlg.addEventListener('close', stop);
  dlg.addEventListener('click', (e) => { if (e.target === dlg) dlg.close(); });
  dlg.addEventListener('keydown', (e) => {
    if (e.key === 'ArrowLeft') show(idx - 1);
    if (e.key === 'ArrowRight') show(idx + 1);
  });
}
