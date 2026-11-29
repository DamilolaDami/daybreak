import { decodeJwt, exportPKCS8, generateKeyPair } from 'jose';
import { describe, expect, it } from 'vitest';
import { createPlayClient, PackageNameSchema, parseServiceAccount } from './index';

async function accountJson() {
  const { privateKey } = await generateKeyPair('RS256', { extractable: true });
  return JSON.stringify({
    type: 'service_account',
    project_id: 'daybreak-test',
    private_key: await exportPKCS8(privateKey),
    client_email: 'play@daybreak-test.iam.gserviceaccount.com',
    token_uri: 'https://oauth2.googleapis.com/token',
  });
}

const json = (status: number, body: unknown) => new Response(JSON.stringify(body), { status });

describe('Google Play', () => {
  it('parses a service-account key and rejects other JSON', async () => {
    const a = parseServiceAccount(await accountJson());
    expect(a.clientEmail).toBe('play@daybreak-test.iam.gserviceaccount.com');
    expect(() => parseServiceAccount('{"type":"authorized_user"}')).toThrow(
      /not a service-account key/,
    );
    expect(() => parseServiceAccount('nope')).toThrow(/not JSON/);
    expect(PackageNameSchema.safeParse('com.example.app').success).toBe(true);
    expect(PackageNameSchema.safeParse('example').success).toBe(false);
  });

  it('exchanges a signed assertion for a token, then reads one review', async () => {
    const calls: string[] = [];
    const fetchFake = (async (url: string, init?: RequestInit) => {
      calls.push(url);
      if (url.includes('oauth2')) {
        const assertion = new URLSearchParams(String(init?.body)).get('assertion') ?? '';
        expect(decodeJwt(assertion)).toMatchObject({
          iss: 'play@daybreak-test.iam.gserviceaccount.com',
          scope: 'https://www.googleapis.com/auth/androidpublisher',
          aud: 'https://oauth2.googleapis.com/token',
        });
        return json(200, { access_token: 'ya29.test', expires_in: 3600 });
      }
      expect(new Headers(init?.headers).get('Authorization')).toBe('Bearer ya29.test');
      return json(200, { reviews: [] });
    }) as typeof fetch;
    const client = createPlayClient(parseServiceAccount(await accountJson()), { fetch: fetchFake });
    await client.checkPackage('com.example.app');
    await client.checkPackage('com.example.app');
    expect(calls.filter((u) => u.includes('oauth2'))).toHaveLength(1); // token cached
    expect(calls.at(-1)).toContain('/applications/com.example.app/reviews?maxResults=1');
  });

  it('explains missing access and unknown packages', async () => {
    const acct = parseServiceAccount(await accountJson());
    const f = (status: number) =>
      (async (url: string) =>
        url.includes('oauth2')
          ? json(200, { access_token: 't', expires_in: 3600 })
          : json(status, { error: { message: 'x' } })) as unknown as typeof fetch;
    await expect(createPlayClient(acct, { fetch: f(403) }).checkPackage('com.x.y')).rejects.toThrow(
      /has no access to com.x.y/,
    );
    await expect(
      createPlayClient(acct, { fetch: f(404) }).checkPackage('com.x.y'),
    ).rejects.toMatchObject({ code: 'NOT_FOUND' });
  });
});

describe('Google Play reviews', () => {
  const rev = (id: string, secs: number, text: string, replied = false) => ({
    reviewId: id,
    authorName: 'Ada ',
    comments: [
      {
        userComment: {
          text,
          lastModified: { seconds: String(secs) },
          starRating: 2,
          reviewerLanguage: 'en_GB',
          appVersionName: '2.3.1',
        },
      },
      ...(replied ? [{ developerComment: { text: 'Thanks!' } }] : []),
    ],
  });

  it('splits titles, follows page tokens, marks replies, stops at `since`', async () => {
    const { playReviewSource, splitPlayText } = await import('./index');
    expect(splitPlayText('Crashes\tOn launch')).toEqual({ title: 'Crashes', body: 'On launch' });
    expect(splitPlayText('Just text')).toEqual({ title: null, body: 'Just text' });

    const urls: string[] = [];
    const get = async (url: string) => {
      urls.push(url);
      return urls.length === 1
        ? {
            reviews: [rev('p1', 2000, 'Crashes\tOn launch', true), rev('p2', 1900, 'Slow')],
            tokenPagination: { nextPageToken: 'T2' },
          }
        : { reviews: [rev('p3', 1500, 'Fine'), rev('p4', 100, 'Old')] };
    };
    const out = [];
    for await (const r of playReviewSource({ get }).listReviews(
      { store: 'google_play', storeAppId: 'com.x.app' },
      { since: 1000_000 },
    ))
      out.push(r);
    expect(out.map((r) => r.storeReviewId)).toEqual(['p1', 'p2', 'p3']);
    expect(out[0]).toMatchObject({
      title: 'Crashes',
      body: 'On launch',
      replied: true,
      author: 'Ada',
      locale: 'en_GB',
      appVersion: '2.3.1',
      createdAt: 2000_000,
    });
    expect(urls[1]).toContain('&token=T2');
  });
});

describe('replyToPlayReview', () => {
  it('replies once, is idempotent, and refuses to overwrite', async () => {
    const { replyToPlayReview } = await import('./index');
    const mk = (existing: string | null) => {
      const posts: unknown[] = [];
      return {
        posts,
        client: {
          get: async () => ({
            comments: [
              { userComment: {} },
              ...(existing !== null ? [{ developerComment: { text: existing } }] : []),
            ],
          }),
          postJson: async (url: string, _pkg: string, body: unknown) => (
            posts.push({ url, body }),
            {}
          ),
        },
      };
    };
    const a = mk(null);
    expect(
      await replyToPlayReview(a.client, {
        packageName: 'com.x.app',
        reviewId: 'r1',
        body: 'Thanks!',
      }),
    ).toEqual({ changed: true });
    expect(a.posts).toEqual([
      {
        url: 'https://androidpublisher.googleapis.com/androidpublisher/v3/applications/com.x.app/reviews/r1:reply',
        body: { replyText: 'Thanks!' },
      },
    ]);
    expect(
      await replyToPlayReview(mk('Thanks!').client, {
        packageName: 'com.x.app',
        reviewId: 'r1',
        body: 'Thanks!',
      }),
    ).toEqual({ changed: false });
    await expect(
      replyToPlayReview(mk('Other').client, {
        packageName: 'com.x.app',
        reviewId: 'r1',
        body: 'Thanks!',
      }),
    ).rejects.toThrow(/already has a reply/);
    await expect(
      replyToPlayReview(a.client, {
        packageName: 'com.x.app',
        reviewId: 'r1',
        body: 'x'.repeat(351),
      }),
    ).rejects.toThrow(/350/);
  });
});
