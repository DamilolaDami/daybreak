import { lintLocalizations, subscriptionReadiness } from './release-lint';
import { bool, EDITABLE, parse, q, rel, str } from './release-shared';
import type { AscHttp } from './subscriptions';

// ── Readiness ─────────────────────────────────────────────────────────

export interface ReadinessCheck {
  id: string;
  label: string;
  status: 'ok' | 'missing' | 'warning';
  detail: string;
  /** Who can fix it: the agent (via a plan), or only the user (Apple's website, Xcode). */
  fix: 'agent' | 'user' | null;
}

export interface Readiness {
  version: { id: string; versionString: string; state: string; editable: boolean } | null;
  checks: ReadinessCheck[];
  ready: boolean;
}

/** Everything Apple checks before review, for the version being prepared. */
export async function readReadiness(
  http: AscHttp,
  ascAppId: string,
  locale = 'en-US',
): Promise<Readiness> {
  const versions = parse(
    await http.get(
      q(`/v1/apps/${encodeURIComponent(ascAppId)}/appStoreVersions`, {
        'filter[platform]': 'IOS',
        limit: 10,
      }),
    ),
  ).data;
  const live = versions.find((v) =>
    ['READY_FOR_SALE', 'READY_FOR_DISTRIBUTION'].includes(str(v, 'appStoreState') ?? ''),
  );
  const next = versions.find(
    (v) =>
      ![
        'READY_FOR_SALE',
        'READY_FOR_DISTRIBUTION',
        'REPLACED_WITH_NEW_VERSION',
        'REMOVED_FROM_SALE',
        'DEVELOPER_REMOVED_FROM_SALE',
      ].includes(str(v, 'appStoreState') ?? ''),
  );
  const checks: ReadinessCheck[] = [];
  const add = (c: ReadinessCheck) => checks.push(c);
  if (!next) {
    add({
      id: 'version',
      label: 'New version',
      status: 'missing',
      detail: `No version is being prepared${live ? ` (live: ${str(live, 'versionString')})` : ''}.`,
      fix: 'agent',
    });
    return { version: null, checks, ready: false };
  }
  const state = str(next, 'appStoreState') ?? 'UNKNOWN';
  const editable = EDITABLE.has(state);
  const vs = str(next, 'versionString') ?? '';
  add({
    id: 'version',
    label: `Version ${vs}`,
    status: editable ? 'ok' : 'warning',
    detail: editable ? 'Being prepared.' : `Already ${state.replaceAll('_', ' ').toLowerCase()}.`,
    fix: null,
  });

  const full = parse(
    await http.get(
      q(`/v1/appStoreVersions/${next.id}`, {
        include: 'build,appStoreVersionLocalizations,appStoreReviewDetail',
        'limit[appStoreVersionLocalizations]': 50,
      }),
    ),
  );
  const inc = (type: string) => full.included.filter((r) => r.type === type);
  const build = inc('builds')[0];
  add(
    build
      ? {
          id: 'build',
          label: 'Build',
          status: 'ok',
          detail: `Build ${str(build, 'version')} attached.`,
          fix: null,
        }
      : {
          id: 'build',
          label: 'Build',
          status: 'missing',
          detail: `No build attached. Upload a ${vs} build from Xcode or CI, then attach it.`,
          fix: 'agent',
        },
  );
  if (build) {
    const enc = bool(build, 'usesNonExemptEncryption');
    add(
      enc === null
        ? {
            id: 'compliance',
            label: 'Export compliance',
            status: 'missing',
            detail: 'Not answered for the attached build.',
            fix: 'agent',
          }
        : {
            id: 'compliance',
            label: 'Export compliance',
            status: 'ok',
            detail: enc ? 'Uses non-exempt encryption.' : 'Standard encryption only.',
            fix: null,
          },
    );
  }

  const locs = inc('appStoreVersionLocalizations');
  const loc = locs.find((l) => str(l, 'locale') === locale) ?? locs[0];
  const need = (field: string, label: string, required: boolean) => {
    const v = str(loc, field);
    add(
      v && v.trim()
        ? { id: field, label, status: 'ok', detail: `${v.length} characters.`, fix: null }
        : {
            id: field,
            label,
            status: required ? 'missing' : 'warning',
            detail: required ? 'Required by Apple.' : 'Recommended.',
            fix: 'agent',
          },
    );
  };
  need('description', 'Description', true);
  need('keywords', 'Keywords', true);
  need('supportUrl', 'Support URL', true);
  if (live) need('whatsNew', 'What’s New', true);

  if (loc) {
    const sets = parse(
      await http.get(
        q(`/v1/appStoreVersionLocalizations/${loc.id}/appScreenshotSets`, {
          include: 'appScreenshots',
          limit: 30,
        }),
      ),
    );
    const iphone = sets.data.filter(
      (s) =>
        (str(s, 'screenshotDisplayType') ?? '').startsWith('APP_IPHONE') &&
        rel(s, 'appScreenshots').length > 0,
    );
    add(
      iphone.length
        ? {
            id: 'screenshots',
            label: 'Screenshots',
            status: 'ok',
            detail: `${sets.data.length} device size${sets.data.length === 1 ? '' : 's'}.`,
            fix: null,
          }
        : {
            id: 'screenshots',
            label: 'Screenshots',
            status: 'missing',
            detail:
              'No iPhone screenshots. Add them in Daybreak or ask the agent to upload linked-folder assets.',
            fix: 'agent',
          },
    );
  }

  const review = inc('appStoreReviewDetails')[0];
  const contact = ['contactFirstName', 'contactLastName', 'contactPhone', 'contactEmail'].every(
    (k) => str(review, k),
  );
  add(
    contact
      ? {
          id: 'reviewContact',
          label: 'App Review contact',
          status: 'ok',
          detail: `${str(review, 'contactFirstName')} ${str(review, 'contactLastName')}`,
          fix: null,
        }
      : {
          id: 'reviewContact',
          label: 'App Review contact',
          status: 'missing',
          detail: 'Apple needs a name, phone and email to contact.',
          fix: 'agent',
        },
  );
  if (bool(review, 'demoAccountRequired')) {
    const demo = str(review, 'demoAccountName') && str(review, 'demoAccountPassword');
    add(
      demo
        ? {
            id: 'demoAccount',
            label: 'Demo account',
            status: 'ok',
            detail: 'Sign-in provided.',
            fix: null,
          }
        : {
            id: 'demoAccount',
            label: 'Demo account',
            status: 'missing',
            detail: 'Sign-in required but not provided. Enter it in Daybreak (never in chat).',
            fix: 'user',
          },
    );
  }

  const infos = parse(
    await http.get(
      q(`/v1/apps/${encodeURIComponent(ascAppId)}/appInfos`, {
        include: 'appInfoLocalizations,primaryCategory',
        limit: 5,
      }),
    ),
  );
  const info =
    infos.data.find(
      (i) => !['READY_FOR_DISTRIBUTION', 'REPLACED_WITH_NEW_INFO'].includes(str(i, 'state') ?? ''),
    ) ?? infos.data[0];
  const infoLocs = infos.included.filter(
    (r) =>
      r.type === 'appInfoLocalizations' &&
      (!info || rel(info, 'appInfoLocalizations').includes(r.id)),
  );
  const infoLoc = infoLocs.find((r) => str(r, 'locale') === locale) ?? infoLocs[0];
  add(
    str(infoLoc, 'privacyPolicyUrl')
      ? {
          id: 'privacy',
          label: 'Privacy policy URL',
          status: 'ok',
          detail: str(infoLoc, 'privacyPolicyUrl') ?? '',
          fix: null,
        }
      : {
          id: 'privacy',
          label: 'Privacy policy URL',
          status: 'missing',
          detail: 'Required for every app.',
          fix: 'user',
        },
  );
  add(
    info && rel(info, 'primaryCategory').length
      ? {
          id: 'category',
          label: 'Category',
          status: 'ok',
          detail: rel(info, 'primaryCategory')[0] ?? '',
          fix: null,
        }
      : {
          id: 'category',
          label: 'Category',
          status: 'missing',
          detail: 'Choose a primary category in Daybreak or ask the agent.',
          fix: 'agent',
        },
  );
  add(
    str(info, 'appStoreAgeRating')
      ? {
          id: 'ageRating',
          label: 'Age rating',
          status: 'ok',
          detail: str(info, 'appStoreAgeRating') ?? '',
          fix: null,
        }
      : {
          id: 'ageRating',
          label: 'Age rating',
          status: 'missing',
          detail: 'Answer the age-rating questionnaire in Daybreak or with the agent.',
          fix: 'agent',
        },
  );
  add(
    str(next, 'copyright')
      ? {
          id: 'copyright',
          label: 'Copyright',
          status: 'ok',
          detail: str(next, 'copyright') ?? '',
          fix: null,
        }
      : {
          id: 'copyright',
          label: 'Copyright',
          status: 'missing',
          detail: 'E.g. “2026 Your Name”.',
          fix: 'agent',
        },
  );

  checks.push(
    ...lintLocalizations({
      versionLocs: locs,
      infoLocs,
      isUpdate: !!live,
      primaryLocale: str(loc, 'locale'),
    }),
  );
  const subs = await subscriptionReadiness(http, ascAppId).catch(() => ({
    id: 'subscriptions',
    label: 'Subscriptions',
    status: 'warning' as const,
    detail: 'Couldn’t check them just now.',
    fix: null,
  }));
  if (subs) add(subs);

  return {
    version: { id: next.id, versionString: vs, state, editable },
    checks,
    ready: editable && checks.every((c) => c.status !== 'missing'),
  };
}
