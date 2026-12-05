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

// Download buttons follow the newest published release. Without JavaScript (or
// if GitHub can't be reached) they keep linking to /releases/latest, which
// GitHub redirects to the newest release page, so nothing here needs editing
// when a version ships.
const RELEASES = 'https://api.github.com/repos/DamilolaDami/daybreak-releases/releases/latest';
const DMG = /^Daybreak-(\d+\.\d+\.\d+)-arm64\.dmg$/;
const EXE = /^Daybreak-Setup-(\d+\.\d+\.\d+)-x64\.exe$/;
const OWN_DOWNLOADS = 'https://github.com/DamilolaDami/daybreak-releases/releases/download/';
fetch(RELEASES, { headers: { Accept: 'application/vnd.github+json' } })
  .then((res) => (res.ok ? res.json() : null))
  .then((release) => {
    const assets = Array.isArray(release?.assets) ? release.assets : [];
    const exe = assets.find((a) => typeof a?.name === 'string' && EXE.test(a.name));
    const exeUrl = exe?.browser_download_url;
    if (typeof exeUrl === 'string' && exeUrl.startsWith(OWN_DOWNLOADS)) {
      const v = EXE.exec(exe.name)?.[1];
      document.querySelectorAll('[data-download-win]').forEach((a) => {
        a.setAttribute('href', exeUrl);
        if (v) a.setAttribute('aria-label', `Download the Daybreak ${v} preview for Windows`);
      });
    }
    const dmg = assets.find((a) => typeof a?.name === 'string' && DMG.test(a.name));
    const url = dmg?.browser_download_url;
    // Only ever point at this repository's own release downloads.
    if (
      typeof url !== 'string' ||
      !url.startsWith('https://github.com/DamilolaDami/daybreak-releases/releases/download/')
    )
      return;
    const version = DMG.exec(dmg.name)?.[1];
    document.querySelectorAll('[data-download]').forEach((a) => {
      a.setAttribute('href', url);
      if (version) a.setAttribute('aria-label', `Download Daybreak ${version} for Mac`);
    });
    if (version)
      document.querySelectorAll('[data-version-note]').forEach((p) => {
        p.textContent = `Version ${version} · For Macs with Apple silicon. Signed and notarized.`;
      });
  })
  .catch(() => {
    // Offline or rate-limited: the /releases/latest links still work.
  });
