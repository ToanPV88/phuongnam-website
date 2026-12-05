// Hiệu ứng hiện dần khi cuộn. Chỉ thêm class bằng JS nên nội dung vẫn hiện nếu JS lỗi.
const els = document.querySelectorAll<HTMLElement>('.section .card, .section .steps li, .gallery .photo, .trust-item, .section > .wrap > h2');
if ('IntersectionObserver' in window && !matchMedia('(prefers-reduced-motion: reduce)').matches) {
  const io = new IntersectionObserver((entries) => {
    for (const e of entries) if (e.isIntersecting) { e.target.classList.add('in'); io.unobserve(e.target); }
  }, { rootMargin: '0px 0px -8% 0px' });
  els.forEach((el, i) => {
    const r = el.getBoundingClientRect();
    if (r.top < innerHeight) return; // đã trong màn hình: không ẩn
    el.classList.add('reveal');
    el.style.transitionDelay = `${(i % 4) * 70}ms`;
    io.observe(el);
  });
}
