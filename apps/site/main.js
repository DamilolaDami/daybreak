/* global window, document, IntersectionObserver -- a plain browser script, outside the TS packages. */
// Small progressive touches: the page reads fine without any of this.
document.documentElement.classList.add('js');

const nav = document.querySelector('[data-nav]');
const menu = document.querySelector('[data-menu]');

const onScroll = () => nav?.toggleAttribute('data-scrolled', window.scrollY > 24);
onScroll();
window.addEventListener('scroll', onScroll, { passive: true });

const setMenu = (open) => {
  nav?.toggleAttribute('data-open', open);
  menu?.setAttribute('aria-expanded', String(open));
  menu?.setAttribute('aria-label', open ? 'Close menu' : 'Open menu');
};
menu?.addEventListener('click', () => setMenu(!nav?.hasAttribute('data-open')));
document
  .querySelectorAll('.nav-links a')
  .forEach((a) => a.addEventListener('click', () => setMenu(false)));
document.addEventListener('keydown', (e) => {
  if (e.key === 'Escape') setMenu(false);
});

// Fade sections in as they arrive. Everything shows at once without IntersectionObserver.
const items = document.querySelectorAll('.reveal');
if ('IntersectionObserver' in window) {
  const io = new IntersectionObserver(
    (entries) =>
      entries.forEach((entry) => {
        if (!entry.isIntersecting) return;
        entry.target.classList.add('in');
        io.unobserve(entry.target);
      }),
    { rootMargin: '0px 0px -10% 0px' },
  );
  items.forEach((el) => io.observe(el));
} else {
  items.forEach((el) => el.classList.add('in'));
}
