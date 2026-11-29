import { describe, expect, it, vi } from 'vitest';

vi.mock('electron', () => ({ BrowserWindow: {}, dialog: {} }));
const { imageSize } = await import('./screenshots');

const png = (w: number, h: number) => {
  const b = Buffer.alloc(33);
  b.writeUInt32BE(0x89504e47, 0);
  b.writeUInt32BE(0x0d0a1a0a, 4);
  b.write('IHDR', 12, 'latin1');
  b.writeUInt32BE(w, 16);
  b.writeUInt32BE(h, 20);
  return b;
};
const jpeg = (w: number, h: number) =>
  Buffer.from([
    0xff,
    0xd8,
    // APP0, 4 bytes long
    0xff,
    0xe0,
    0x00,
    0x04,
    0x00,
    0x00,
    // SOF0: length, precision, height, width
    0xff,
    0xc0,
    0x00,
    0x11,
    0x08,
    h >> 8,
    h & 0xff,
    w >> 8,
    w & 0xff,
    0x03,
  ]);

describe('picked screenshot files', () => {
  it('reads the pixel size of PNG and JPEG files', () => {
    expect(imageSize(png(1290, 2796))).toEqual({ type: 'png', width: 1290, height: 2796 });
    expect(imageSize(jpeg(1242, 2688))).toEqual({ type: 'jpeg', width: 1242, height: 2688 });
  });

  it('rejects anything else', () => {
    expect(imageSize(Buffer.from('GIF89a........................'))).toBeNull();
  });
});
