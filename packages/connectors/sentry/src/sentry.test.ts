import { http, HttpResponse } from 'msw';
import { setupServer } from 'msw/node';
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';
import { createSentryClient } from './index';

const TOKEN = 'sntryu_0123456789abcdef0123456789';
const API = 'https://sentry.io/api/0';
const day = (n: number) => [1_795_000_000 + n * 86_400, n === 13 ? 40 : 2];

const server = setupServer(
  http.get(`${API}/organizations/`, ({ request }) =>
    request.headers.get('authorization') === `Bearer ${TOKEN}`
      ? HttpResponse.json([
          // A region URL off Sentry's domain must be ignored.
          { slug: 'acme', name: 'Acme', links: { regionUrl: 'https://evil.example' } },
        ])
      : HttpResponse.json({ detail: 'Invalid token' }, { status: 401 }),
  ),
  http.get(`${API}/organizations/acme/projects/`, () =>
    HttpResponse.json([
      { id: '42', slug: 'eatwise-ios', name: 'eatwise-ios', platform: 'apple-ios' },
    ]),
  ),
  http.get(`${API}/organizations/acme/issues/`, ({ request }) => {
    const q = new URL(request.url).searchParams;
    expect(q.get('project')).toBe('42');
    expect(q.get('query')).toBe('is:unresolved');
    expect(q.get('groupStatsPeriod')).toBe('14d');
    return HttpResponse.json([
      {
        id: '1001',
        shortId: 'EATWISE-1',
        title: 'EXC_BAD_ACCESS',
        culprit: 'LoginView.swift',
        permalink: 'https://acme.sentry.io/issues/1001/',
        level: 'fatal',
        status: 'unresolved',
        count: '84',
        userCount: 12,
        firstSeen: '2026-11-15T10:00:00Z',
        lastSeen: '2026-11-29T09:00:00Z',
        stats: { '14d': Array.from({ length: 14 }, (_, i) => day(i)) },
      },
      {
        id: '1002',
        shortId: 'EATWISE-2',
        title: 'Bad link',
        permalink: 'javascript:alert(1)',
        status: 'unresolved',
        count: 1,
        firstSeen: '2026-11-28T10:00:00Z',
        lastSeen: '2026-11-28T10:00:00Z',
      },
    ]);
  }),
  http.get(`${API}/organizations/acme/issues/1001/`, () =>
    HttpResponse.json({ id: '1001', firstRelease: { version: 'com.eatwise@1.9.6+120' } }),
  ),
  http.get(`${API}/organizations/acme/issues/1001/events/latest/`, () =>
    HttpResponse.json({
      eventID: 'abc',
      dateCreated: '2026-11-29T09:00:00Z',
      release: { version: 'com.eatwise@1.9.6+120' },
      tags: [
        { key: 'os', value: 'iOS 26.1' },
        { key: 'user.email', value: 'someone@example.com' },
      ],
      entries: [
        {
          type: 'exception',
          data: {
            values: [
              {
                type: 'EXC_BAD_ACCESS',
                value: 'Attempted to dereference null',
                stacktrace: {
                  frames: [
                    { filename: 'UIKit', function: 'main', inApp: false },
                    {
                      filename: 'LoginView.swift',
                      function: 'submit()',
                      lineNo: 88,
                      inApp: true,
                      context: [[88, 'let token = session!.token']],
                    },
                  ],
                },
              },
            ],
          },
        },
      ],
    }),
  ),
);
beforeAll(() => server.listen({ onUnhandledFrame: 'error' }));
afterEach(() => server.resetHandlers());
afterAll(() => server.close());

describe('sentry connector', () => {
  const client = () => createSentryClient(TOKEN);

  it('lists organizations and projects, ignoring off-domain region URLs', async () => {
    const c = client();
    expect(await c.listOrganizations()).toEqual([{ slug: 'acme', name: 'Acme' }]);
    expect(await c.listProjects('acme')).toEqual([
      { id: '42', slug: 'eatwise-ios', name: 'eatwise-ios', platform: 'apple-ios' },
    ]);
  });

  it('maps issues with daily counts and drops unsafe links', async () => {
    const [a, b] = await client().listIssues('acme', '42');
    expect(a).toMatchObject({
      id: '1001',
      shortId: 'EATWISE-1',
      level: 'fatal',
      users: 12,
      firstSeen: Date.parse('2026-11-15T10:00:00Z'),
    });
    expect(a?.daily).toHaveLength(14);
    expect(a?.daily.at(-1)).toBe(40);
    expect(b).toMatchObject({ permalink: null, daily: [], culprit: null, level: 'error' });
  });

  it('reads the first release and a trimmed trace without personal tags', async () => {
    const c = client();
    expect(await c.firstRelease('acme', '1001')).toBe('com.eatwise@1.9.6+120');
    const trace = await c.latestTrace('acme', '1001');
    expect(trace.tags).toEqual([{ key: 'os', value: 'iOS 26.1' }]);
    expect(trace.exceptions[0]?.frames.at(-1)).toEqual({
      file: 'LoginView.swift',
      function: 'submit()',
      line: 88,
      inApp: true,
      context: ['88: let token = session!.token'],
    });
  });

  it('turns a rejected token into a readable error', async () => {
    await expect(
      createSentryClient('sntryu_wrongwrongwrongwrongwrong').listOrganizations(),
    ).rejects.toThrow('Sentry rejected this token');
  });
});
