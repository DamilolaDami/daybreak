import { appError } from '@daybreak/core';
import { bool, one, parse, q, rel, str } from './release-shared';
import type { AscHttp } from './subscriptions';

/** Mirrors CustomProductPageSchema in contracts; main validates it before it leaves. */
export interface AscCustomProductPage {
  id: string;
  name: string;
  url: string | null;
  visible: boolean;
  version: {
    id: string;
    state: string;
    localizations: { id: string; locale: string; promotionalText: string | null }[];
  } | null;
}

export interface CustomProductPageInput {
  pageId?: string;
  name: string;
  visible?: boolean;
  localizations: { locale: string; promotionalText: string }[];
}

const EDITABLE = new Set(['PREPARE_FOR_SUBMISSION', 'REJECTED']);
const LIVE = new Set(['READY_FOR_SALE', 'READY_FOR_DISTRIBUTION']);

/** The App Store version customers see now, if any. */
export async function liveVersionId(http: AscHttp, ascAppId: string): Promise<string | null> {
  const versions = parse(
    await http.get(
      q(`/v1/apps/${encodeURIComponent(ascAppId)}/appStoreVersions`, {
        'filter[platform]': 'IOS',
        limit: 10,
      }),
    ),
  ).data;
  return versions.find((v) => LIVE.has(str(v, 'appStoreState') ?? ''))?.id ?? null;
}

async function versionLocalizations(http: AscHttp, versionId: string) {
  return parse(
    await http.get(
      q(
        `/v1/appCustomProductPageVersions/${encodeURIComponent(versionId)}/appCustomProductPageLocalizations`,
        { limit: 50 },
      ),
    ),
  ).data.map((l) => ({
    id: l.id,
    locale: str(l, 'locale') ?? '',
    promotionalText: str(l, 'promotionalText'),
  }));
}

/** An app's custom product pages, each with its newest version's text. */
export async function readCustomProductPages(
  http: AscHttp,
  ascAppId: string,
): Promise<AscCustomProductPage[]> {
  const d = parse(
    await http.get(
      q(`/v1/apps/${encodeURIComponent(ascAppId)}/appCustomProductPages`, {
        include: 'appCustomProductPageVersions',
        limit: 50,
        'limit[appCustomProductPageVersions]': 10,
      }),
    ),
  );
  const out: AscCustomProductPage[] = [];
  for (const p of d.data) {
    // Version strings count up ("1", "2", …); the highest is the one being worked on.
    const newest = rel(p, 'appCustomProductPageVersions')
      .map((id) => d.included.find((r) => r.type === 'appCustomProductPageVersions' && r.id === id))
      .filter((v) => v !== undefined)
      .sort((a, b) => Number(str(b, 'version') ?? 0) - Number(str(a, 'version') ?? 0))[0];
    out.push({
      id: p.id,
      name: str(p, 'name') ?? 'Untitled page',
      url: str(p, 'url'),
      visible: bool(p, 'visible') ?? false,
      version: newest
        ? {
            id: newest.id,
            state: str(newest, 'state') ?? 'UNKNOWN',
            localizations: await versionLocalizations(http, newest.id),
          }
        : null,
    });
  }
  return out;
}

/**
 * Create a custom product page, or rename, show or hide one, then set its
 * promotional text per locale. A new page starts from the live version's
 * screenshots and text. Found again by id or name, so a re-run never makes a
 * second page. Keywords, screenshots and review submission stay in App Store
 * Connect.
 */
export async function saveCustomProductPage(
  http: AscHttp,
  ascAppId: string,
  i: CustomProductPageInput,
) {
  const pages = await readCustomProductPages(http, ascAppId);
  let page = i.pageId ? pages.find((p) => p.id === i.pageId) : pages.find((p) => p.name === i.name);
  if (i.pageId && !page)
    throw appError(
      'NOT_FOUND',
      'That custom product page no longer exists. Reload and draft again.',
    );
  const created = !page;
  if (!page) {
    const template = await liveVersionId(http, ascAppId);
    const first = i.localizations[0];
    const id = parse(
      await http.post('/v1/appCustomProductPages', {
        data: {
          type: 'appCustomProductPages',
          attributes: { name: i.name },
          relationships: {
            app: one('apps', ascAppId),
            // With a live version, Apple copies its page; without one, start
            // the first version with one locale and add the rest below.
            ...(template
              ? { appStoreVersionTemplate: one('appStoreVersions', template) }
              : {
                  appCustomProductPageVersions: {
                    data: [{ type: 'appCustomProductPageVersions', id: '${version}' }],
                  },
                }),
          },
        },
        ...(template || !first
          ? {}
          : {
              included: [
                {
                  type: 'appCustomProductPageVersions',
                  id: '${version}',
                  relationships: {
                    appCustomProductPageLocalizations: {
                      data: [{ type: 'appCustomProductPageLocalizations', id: '${locale}' }],
                    },
                  },
                },
                {
                  type: 'appCustomProductPageLocalizations',
                  id: '${locale}',
                  attributes: { locale: first.locale, promotionalText: first.promotionalText },
                },
              ],
            }),
      }),
    ).data[0]?.id;
    if (!id)
      throw appError(
        'STORE_REJECTED',
        'App Store Connect didn’t return the new custom product page.',
      );
    page = (await readCustomProductPages(http, ascAppId)).find((p) => p.id === id);
    if (!page) throw appError('STORE_REJECTED', 'The new custom product page didn’t show up yet.');
  } else {
    const attributes = {
      ...(page.name !== i.name ? { name: i.name } : {}),
      ...(i.visible !== undefined && i.visible !== page.visible ? { visible: i.visible } : {}),
    };
    if (Object.keys(attributes).length)
      await http.patch(`/v1/appCustomProductPages/${encodeURIComponent(page.id)}`, {
        data: { type: 'appCustomProductPages', id: page.id, attributes },
      });
  }
  let locales = 0;
  if (i.localizations.length) {
    const v = page.version;
    if (!v || !EDITABLE.has(v.state))
      throw appError(
        'STORE_REJECTED',
        `“${page.name}” has no version being prepared, so its text can’t change. Start a new version of it in App Store Connect.`,
      );
    for (const l of i.localizations) {
      const have = v.localizations.find((x) => x.locale === l.locale);
      if (have?.promotionalText === l.promotionalText) continue;
      if (have)
        await http.patch(`/v1/appCustomProductPageLocalizations/${encodeURIComponent(have.id)}`, {
          data: {
            type: 'appCustomProductPageLocalizations',
            id: have.id,
            attributes: { promotionalText: l.promotionalText },
          },
        });
      else
        await http.post('/v1/appCustomProductPageLocalizations', {
          data: {
            type: 'appCustomProductPageLocalizations',
            attributes: { locale: l.locale, promotionalText: l.promotionalText },
            relationships: {
              appCustomProductPageVersion: one('appCustomProductPageVersions', v.id),
            },
          },
        });
      locales++;
    }
  }
  return { pageId: page.id, created, locales };
}
