/**
 * App Store images (icons, screenshots) go through the main process's
 * `daybreak-img:` protocol, which caches them on disk. The renderer never
 * fetches from the network itself (AGENTS.md §2).
 */
export const IMAGE_SCHEME = 'daybreak-img';

// Inline data: images are already local (mock mode's app icons), so they skip the cache.
export const cachedImage = (url: string) =>
  url.startsWith('data:image/') ? url : `${IMAGE_SCHEME}://cache/?u=${encodeURIComponent(url)}`;
