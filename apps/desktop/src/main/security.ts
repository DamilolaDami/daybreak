import type { IpcMainInvokeEvent } from 'electron';

export const APP_SCHEME = 'app';
export const APP_ORIGIN = `${APP_SCHEME}://daybreak`;

/** Dev server URL from electron-vite, only in development. */
export const devServerUrl = (): string | null =>
  process.env.ELECTRON_RENDERER_URL && !process.env.NODE_ENV?.startsWith('prod')
    ? process.env.ELECTRON_RENDERER_URL
    : null;

export const CSP = [
  "default-src 'self'",
  "script-src 'self'",
  "style-src 'self' 'unsafe-inline'",
  // App icons and screenshots come through the on-disk image cache; the
  // renderer never loads images from the web directly.
  "img-src 'self' data: daybreak-img:",
  "font-src 'self'",
  "connect-src 'self'",
  "object-src 'none'",
  "base-uri 'none'",
  "frame-ancestors 'none'",
].join('; ');

function originOf(url: string | undefined): string | null {
  if (!url) return null;
  try {
    const u = new URL(url);
    return u.protocol === `${APP_SCHEME}:` ? `${u.protocol}//${u.host}` : u.origin;
  } catch {
    return null;
  }
}

/** Only the app's own top-level frame may call IPC. */
export function isTrustedSender(e: IpcMainInvokeEvent): boolean {
  const frame = e.senderFrame;
  if (!frame || frame.parent) return false;
  const origin = originOf(frame.url);
  const dev = devServerUrl();
  return origin === APP_ORIGIN || (dev !== null && origin === originOf(dev));
}

/** External links open in the system browser only if they are plain https. */
export function isSafeExternal(url: string): boolean {
  try {
    const u = new URL(url);
    return u.protocol === 'https:' && !u.username && !u.password;
  } catch {
    return false;
  }
}
