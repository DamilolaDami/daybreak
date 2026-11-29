import { describe, expect, it, vi } from 'vitest';

vi.mock('electron', () => ({ net: {}, protocol: {} }));
const { isAllowedImageUrl, sniffImageType } = await import('./image-cache');

describe('image cache', () => {
  it('only allows Apple’s CDN over https', () => {
    expect(isAllowedImageUrl('https://is1-ssl.mzstatic.com/image/thumb/x/256x256bb.png')).toBe(
      true,
    );
    expect(isAllowedImageUrl('http://is1-ssl.mzstatic.com/x.png')).toBe(false);
    expect(isAllowedImageUrl('https://evil.com/?mzstatic.com')).toBe(false);
    expect(isAllowedImageUrl('https://mzstatic.com.evil.com/x.png')).toBe(false);
    expect(isAllowedImageUrl('https://user:pw@a1.mzstatic.com/x.png')).toBe(false);
    expect(isAllowedImageUrl('file:///etc/passwd')).toBe(false);
  });

  it('recognises images by their bytes', () => {
    expect(sniffImageType(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0]))).toBe(
      'image/png',
    );
    expect(sniffImageType(Buffer.from([0xff, 0xd8, 0xff, 0xe0]))).toBe('image/jpeg');
    expect(sniffImageType(Buffer.from('<html>'))).toBeNull();
  });
});
