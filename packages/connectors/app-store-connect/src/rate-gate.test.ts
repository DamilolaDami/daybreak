import { generateKeyPair, exportPKCS8 } from 'jose';
import { describe, expect, it, vi } from 'vitest';
import { createAscClient } from './index';
import { BACKGROUND_RESERVE, createRateGate, parseRateLimit, retryAfterMs } from './rate-gate';

const creds = async () => {
  const { privateKey } = await generateKeyPair('ES256', { extractable: true });
  return {
    issuerId: '69a6de70-0000-47e3-e053-5b8c7c11a4d1',
    keyId: 'ABC1234567',
    privateKey: await exportPKCS8(privateKey),
  };
};
const reply = (status: number, rem: number | null, extra: Record<string, string> = {}) =>
  new Response(JSON.stringify({ data: [] }), {
    status,
    headers: {
      'content-type': 'application/json',
      ...(rem === null ? {} : { 'x-rate-limit': `user-hour-lim:3600;user-hour-rem:${rem};` }),
      ...extra,
    },
  });

describe('rate gate', () => {
  it('reads Apple’s header and Retry-After', () => {
    expect(parseRateLimit('user-hour-lim:3600;user-hour-rem:12;')).toEqual({
      limit: 3600,
      remaining: 12,
    });
    expect(parseRateLimit(null)).toBeNull();
    expect(retryAfterMs('30', 0)).toBe(30_000);
    expect(retryAfterMs('soon', 0)).toBeNull();
  });

  it('stops background work near the limit but lets the user through', () => {
    let t = 0;
    const gate = createRateGate(() => t);
    gate.after(
      200,
      new Headers({
        'x-rate-limit': `user-hour-lim:3600;user-hour-rem:${BACKGROUND_RESERVE - 1};`,
      }),
    );
    expect(() => gate.before('background')).toThrow(/Paused to save/);
    expect(() => gate.before('user')).not.toThrow();
    // An hour later the old count no longer applies.
    t = 3_600_001;
    expect(() => gate.before('background')).not.toThrow();
  });

  it('cools down after a 429 for everyone, then reopens', () => {
    let t = 0;
    const gate = createRateGate(() => t);
    gate.after(429, new Headers());
    expect(() => gate.before('user')).toThrow(/Try again in about 1 min/);
    t = 60_001;
    expect(() => gate.before('user')).not.toThrow();
  });
});

describe('ASC client with a gate', () => {
  it('retries a GET after a short Retry-After, then succeeds', async () => {
    const fetch = vi
      .fn()
      .mockResolvedValueOnce(reply(429, 0, { 'retry-after': '2' }))
      .mockResolvedValueOnce(reply(200, 3000));
    let t = 0;
    const sleep = vi.fn(async (ms: number) => void (t += ms));
    const http = createAscClient(await creds(), { fetch, sleep, now: () => t });
    await expect(http.get('https://api.appstoreconnect.apple.com/v1/apps')).resolves.toEqual({
      data: [],
    });
    expect(sleep).toHaveBeenCalledWith(2000);
    expect(fetch).toHaveBeenCalledTimes(2);
  });

  it('fails fast with the wait when Apple’s cool-down is long, and never retries a POST', async () => {
    const fetch = vi.fn().mockResolvedValue(reply(429, 0));
    const sleep = vi.fn(async () => undefined);
    const http = createAscClient(await creds(), { fetch, sleep });
    await expect(http.get('https://api.appstoreconnect.apple.com/v1/apps')).rejects.toMatchObject({
      code: 'RATE_LIMITED',
      message: expect.stringMatching(/Try again in about 1 min/),
    });
    expect(sleep).not.toHaveBeenCalled();
    // The gate now holds every request until the cool-down ends.
    await expect(http.post('/v1/things', {})).rejects.toMatchObject({ code: 'RATE_LIMITED' });
    expect(fetch).toHaveBeenCalledTimes(1);
  });

  it('skips background requests while the budget is low', async () => {
    const fetch = vi.fn().mockResolvedValue(reply(200, 10));
    const gate = createRateGate();
    const user = createAscClient(await creds(), { fetch, gate });
    const background = createAscClient(await creds(), { fetch, gate, priority: 'background' });
    await user.get('https://api.appstoreconnect.apple.com/v1/apps');
    await expect(
      background.get('https://api.appstoreconnect.apple.com/v1/apps'),
    ).rejects.toMatchObject({ code: 'RATE_LIMITED' });
    expect(fetch).toHaveBeenCalledTimes(1);
  });
});
