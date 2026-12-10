import { appError } from '@daybreak/core';
import { one, parse, q, rel, str, type R } from './release-shared';
import type { AscHttp } from './subscriptions';

/** Mirrors InAppEventSchema in contracts; main validates it before it leaves. */
export interface AscAppEvent {
  id: string;
  referenceName: string;
  state: string;
  badge: string | null;
  purpose: string | null;
  priority: string | null;
  purchaseRequirement: string | null;
  primaryLocale: string | null;
  deepLink: string | null;
  schedules: {
    territories: string[];
    publishStart: number | null;
    eventStart: number | null;
    eventEnd: number | null;
  }[];
  localizations: {
    id: string;
    locale: string;
    name: string | null;
    shortDescription: string | null;
    longDescription: string | null;
  }[];
}

export interface AppEventInput {
  eventId?: string;
  referenceName: string;
  badge: string;
  purpose: string;
  priority: string;
  purchaseRequirement: string;
  primaryLocale: string;
  deepLink?: string;
  schedule: { territories: string[]; publishStart: string; eventStart: string; eventEnd: string };
  localizations: {
    locale: string;
    name: string;
    shortDescription: string;
    longDescription: string;
  }[];
}

const EDITABLE = new Set(['DRAFT', 'REJECTED']);
const ms = (v: unknown) => {
  const t = typeof v === 'string' ? Date.parse(v) : NaN;
  return Number.isFinite(t) ? t : null;
};

function schedules(e: R): AscAppEvent['schedules'] {
  const raw = e.attributes?.territorySchedules;
  if (!Array.isArray(raw)) return [];
  return raw.map((s: unknown) => {
    const o = (s ?? {}) as Record<string, unknown>;
    return {
      territories: Array.isArray(o.territories)
        ? o.territories.filter((t): t is string => typeof t === 'string')
        : [],
      publishStart: ms(o.publishStart),
      eventStart: ms(o.eventStart),
      eventEnd: ms(o.eventEnd),
    };
  });
}

/** An app's in-app events with their text in every locale, newest first. */
export async function readAppEvents(http: AscHttp, ascAppId: string): Promise<AscAppEvent[]> {
  const d = parse(
    await http.get(
      q(`/v1/apps/${encodeURIComponent(ascAppId)}/appEvents`, {
        include: 'localizations',
        limit: 50,
        'limit[localizations]': 50,
      }),
    ),
  );
  return d.data
    .map((e) => ({
      id: e.id,
      referenceName: str(e, 'referenceName') ?? 'Untitled event',
      state: str(e, 'eventState') ?? 'UNKNOWN',
      badge: str(e, 'badge'),
      purpose: str(e, 'purpose'),
      priority: str(e, 'priority'),
      purchaseRequirement: str(e, 'purchaseRequirement'),
      primaryLocale: str(e, 'primaryLocale'),
      deepLink: str(e, 'deepLink'),
      schedules: schedules(e),
      localizations: rel(e, 'localizations').flatMap((id) => {
        const l = d.included.find((r) => r.type === 'appEventLocalizations' && r.id === id);
        return l
          ? [
              {
                id: l.id,
                locale: str(l, 'locale') ?? '',
                name: str(l, 'name'),
                shortDescription: str(l, 'shortDescription'),
                longDescription: str(l, 'longDescription'),
              },
            ]
          : [];
      }),
    }))
    .sort((a, b) => (b.schedules[0]?.eventStart ?? 0) - (a.schedules[0]?.eventStart ?? 0));
}

/**
 * Create an in-app event as a draft, or change a draft or rejected one, then
 * set its text per locale. Found again by id or reference name, so a re-run
 * never makes a second event. Media and review submission stay in App Store
 * Connect.
 */
export async function saveAppEvent(http: AscHttp, ascAppId: string, i: AppEventInput) {
  const events = await readAppEvents(http, ascAppId);
  const found = i.eventId
    ? events.find((e) => e.id === i.eventId)
    : events.find((e) => e.referenceName === i.referenceName);
  if (i.eventId && !found)
    throw appError('NOT_FOUND', 'That in-app event no longer exists. Reload and draft again.');
  if (found && !EDITABLE.has(found.state))
    throw appError(
      'STORE_REJECTED',
      `“${found.referenceName}” is ${found.state.replaceAll('_', ' ').toLowerCase()}, so it can’t be changed here.`,
    );
  const attributes = {
    referenceName: i.referenceName,
    badge: i.badge,
    purpose: i.purpose,
    priority: i.priority,
    purchaseRequirement: i.purchaseRequirement,
    primaryLocale: i.primaryLocale,
    ...(i.deepLink ? { deepLink: i.deepLink } : {}),
    territorySchedules: [i.schedule],
  };
  let eventId = found?.id;
  if (eventId) {
    await http.patch(`/v1/appEvents/${encodeURIComponent(eventId)}`, {
      data: { type: 'appEvents', id: eventId, attributes },
    });
  } else {
    eventId = parse(
      await http.post('/v1/appEvents', {
        data: { type: 'appEvents', attributes, relationships: { app: one('apps', ascAppId) } },
      }),
    ).data[0]?.id;
    if (!eventId)
      throw appError('STORE_REJECTED', 'App Store Connect didn’t return the new in-app event.');
  }
  for (const l of i.localizations) {
    const text = {
      name: l.name,
      shortDescription: l.shortDescription,
      longDescription: l.longDescription,
    };
    const have = found?.localizations.find((x) => x.locale === l.locale);
    if (have)
      await http.patch(`/v1/appEventLocalizations/${encodeURIComponent(have.id)}`, {
        data: { type: 'appEventLocalizations', id: have.id, attributes: text },
      });
    else
      await http.post('/v1/appEventLocalizations', {
        data: {
          type: 'appEventLocalizations',
          attributes: { locale: l.locale, ...text },
          relationships: { appEvent: one('appEvents', eventId) },
        },
      });
  }
  return { eventId, created: !found, locales: i.localizations.length };
}
