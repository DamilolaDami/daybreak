import { appError } from '@daybreak/core';
import { EDITABLE_INFO, EDITABLE_VERSION, type INFO_FIELDS, type VERSION_FIELDS } from './listing';
import { one, parse, q, rel, str, type R } from './release-shared';
import { readCatalog, type AscHttp } from './subscriptions';

type VersionText = (typeof VERSION_FIELDS)[number];
type InfoText = (typeof INFO_FIELDS)[number];

export interface VersionLocale {
  id: string;
  locale: string;
  description: string | null;
  keywords: string | null;
  promotionalText: string | null;
  whatsNew: string | null;
}
export interface InfoLocale {
  id: string;
  locale: string;
  name: string | null;
  subtitle: string | null;
}
export interface SubscriptionLocale {
  id: string;
  locale: string;
  name: string | null;
  description: string | null;
}
export interface AppLocalizations {
  /** The version being prepared, which is the one that can take new text. */
  version: { id: string; versionString: string; state: string; locales: VersionLocale[] } | null;
  /** The editable app info (name, subtitle), present while a version is prepared. */
  info: { id: string; state: string; locales: InfoLocale[] } | null;
  subscriptions: { id: string; productId: string; name: string; locales: SubscriptionLocale[] }[];
}

const versionLocale = (r: R): VersionLocale => ({
  id: r.id,
  locale: str(r, 'locale') ?? '',
  description: str(r, 'description'),
  keywords: str(r, 'keywords'),
  promotionalText: str(r, 'promotionalText'),
  whatsNew: str(r, 'whatsNew'),
});
const infoLocale = (r: R): InfoLocale => ({
  id: r.id,
  locale: str(r, 'locale') ?? '',
  name: str(r, 'name'),
  subtitle: str(r, 'subtitle'),
});
const subLocale = (r: R): SubscriptionLocale => ({
  id: r.id,
  locale: str(r, 'locale') ?? '',
  name: str(r, 'name'),
  description: str(r, 'description'),
});

/** Every locale of the editable version, app info and subscriptions (read-only). */
export async function readLocalizations(
  http: AscHttp,
  ascAppId: string,
): Promise<AppLocalizations> {
  const app = encodeURIComponent(ascAppId);
  const versions = parse(
    await http.get(q(`/v1/apps/${app}/appStoreVersions`, { 'filter[platform]': 'IOS', limit: 10 })),
  ).data;
  const v = versions.find((x) => EDITABLE_VERSION.has(str(x, 'appStoreState') ?? ''));
  const infos = parse(
    await http.get(
      q(`/v1/apps/${app}/appInfos`, {
        include: 'appInfoLocalizations',
        limit: 5,
        'limit[appInfoLocalizations]': 50,
      }),
    ),
  );
  const info = infos.data.find((i) =>
    EDITABLE_INFO.has(str(i, 'state') ?? str(i, 'appStoreState') ?? ''),
  );
  const catalog = await readCatalog(http, ascAppId);
  const subs = catalog.flatMap((g) => g.subscriptions).slice(0, 20);
  return {
    version: v
      ? {
          id: v.id,
          versionString: str(v, 'versionString') ?? '',
          state: str(v, 'appStoreState') ?? '',
          locales: parse(
            await http.get(
              q(`/v1/appStoreVersions/${encodeURIComponent(v.id)}/appStoreVersionLocalizations`, {
                limit: 50,
              }),
            ),
          ).data.map(versionLocale),
        }
      : null,
    info: info
      ? {
          id: info.id,
          state: str(info, 'state') ?? str(info, 'appStoreState') ?? '',
          locales: rel(info, 'appInfoLocalizations')
            .map((id) =>
              infos.included.find((r) => r.type === 'appInfoLocalizations' && r.id === id),
            )
            .filter((r): r is R => !!r)
            .map(infoLocale),
        }
      : null,
    subscriptions: await Promise.all(
      subs.map(async (s) => ({
        id: s.id,
        productId: s.productId,
        name: s.name,
        locales: parse(
          await http.get(
            q(`/v1/subscriptions/${encodeURIComponent(s.id)}/subscriptionLocalizations`, {
              limit: 50,
            }),
          ),
        ).data.map(subLocale),
      })),
    ),
  };
}

type Texts = Record<string, string>;

/**
 * Create a locale, or update the fields that differ. Before writing, every
 * field must still read what the plan saw (`before`), so a translation never
 * overwrites someone's edit in App Store Connect.
 */
async function ensureLocale(
  http: AscHttp,
  o: {
    list: string;
    type: string;
    parent: { key: string; type: string; id: string };
    locale: string;
    after: Texts;
    before: Record<string, string | null>;
  },
): Promise<{ changed: boolean; created: boolean }> {
  const found = parse(await http.get(q(o.list, { limit: 50 }))).data.find(
    (r) => str(r, 'locale') === o.locale,
  );
  if (!found) {
    if (Object.values(o.before).some((v) => v !== null))
      throw appError(
        'STORE_REJECTED',
        `The ${o.locale} text was deleted in App Store Connect after the plan was drafted. Draft it again.`,
      );
    await http.post(`/v1/${o.type}`, {
      data: {
        type: o.type,
        attributes: { locale: o.locale, ...o.after },
        relationships: { [o.parent.key]: one(o.parent.type, o.parent.id) },
      },
    });
    return { changed: true, created: true };
  }
  const diff: Texts = {};
  for (const [k, v] of Object.entries(o.after)) {
    const now = str(found, k);
    if ((now ?? '') === v) continue;
    if ((now ?? '') !== (o.before[k] ?? ''))
      throw appError(
        'STORE_REJECTED',
        `The ${o.locale} ${k} changed in App Store Connect after the plan was drafted, so Daybreak left it alone. Draft it again.`,
      );
    diff[k] = v;
  }
  if (!Object.keys(diff).length) return { changed: false, created: false };
  await http.patch(`/v1/${o.type}/${encodeURIComponent(found.id)}`, {
    data: { type: o.type, id: found.id, attributes: diff },
  });
  return { changed: true, created: false };
}

export const ensureVersionLocalization = (
  http: AscHttp,
  i: {
    versionId: string;
    locale: string;
    after: Partial<Record<VersionText, string>>;
    before: Partial<Record<VersionText, string | null>>;
  },
) =>
  ensureLocale(http, {
    list: `/v1/appStoreVersions/${encodeURIComponent(i.versionId)}/appStoreVersionLocalizations`,
    type: 'appStoreVersionLocalizations',
    parent: { key: 'appStoreVersion', type: 'appStoreVersions', id: i.versionId },
    locale: i.locale,
    after: i.after as Texts,
    before: i.before as Record<string, string | null>,
  });

export const ensureInfoLocalization = (
  http: AscHttp,
  i: {
    appInfoId: string;
    locale: string;
    after: Partial<Record<InfoText, string>>;
    before: Partial<Record<InfoText, string | null>>;
  },
) =>
  ensureLocale(http, {
    list: `/v1/appInfos/${encodeURIComponent(i.appInfoId)}/appInfoLocalizations`,
    type: 'appInfoLocalizations',
    parent: { key: 'appInfo', type: 'appInfos', id: i.appInfoId },
    locale: i.locale,
    after: i.after as Texts,
    before: i.before as Record<string, string | null>,
  });

export const ensureSubscriptionLocalization = (
  http: AscHttp,
  i: {
    subscriptionId: string;
    locale: string;
    after: { name: string; description?: string };
    before: { name?: string | null; description?: string | null };
  },
) =>
  ensureLocale(http, {
    list: `/v1/subscriptions/${encodeURIComponent(i.subscriptionId)}/subscriptionLocalizations`,
    type: 'subscriptionLocalizations',
    parent: { key: 'subscription', type: 'subscriptions', id: i.subscriptionId },
    locale: i.locale,
    after: i.after,
    before: i.before,
  });
