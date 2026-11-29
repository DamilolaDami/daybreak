/**
 * App Store images (icons, screenshots) go through the main process's
 * `daybreak-img:` protocol, which caches them on disk. The renderer never
 * fetches from the network itself (AGENTS.md §2).
 */
export const IMAGE_SCHEME = 'daybreak-img';

export const cachedImage = (url: string) => `${IMAGE_SCHEME}://cache/?u=${encodeURIComponent(url)}`;
