import { randomUUID } from 'node:crypto';
import type { App, CredentialSummary, SentryLink, SentryProject } from '@daybreak/contracts';
import { appError, type SecretRef, type StoredCredential } from '@daybreak/core';
import { createSentryClient } from '@daybreak/connector-sentry';
import { toSummary, type CredentialDb } from './credentials';
import { secrets } from './secrets';

type Links = Record<string, { org: string; id: string; slug: string; name: string }>;
const linksOf = (c: StoredCredential): Links => {
  try {
    const v: unknown = JSON.parse(c.meta.links ?? '{}');
    return v && typeof v === 'object' ? (v as Links) : {};
  } catch {
    return {};
  }
};

/** Every project a token can see, across its organizations. */
async function projectsFor(token: string, baseUrl: string): Promise<SentryProject[]> {
  const client = createSentryClient(token, { baseUrl });
  const orgs = await client.listOrganizations();
  const out: SentryProject[] = [];
  for (const org of orgs.slice(0, 10))
    for (const p of await client.listProjects(org.slug))
      out.push({ org: org.slug, orgName: org.name, ...p });
  return out;
}

/**
 * Verify the token by listing its projects before anything is saved. The
 * token goes to the keychain-backed store; SQLite gets the address, the orgs
 * and, later, which app maps to which project. Apps whose name matches a
 * project are linked straight away.
 */
export async function connectSentry(
  db: CredentialDb,
  apps: () => Promise<App[]>,
  input: { token: string; baseUrl: string },
): Promise<{ credential: CredentialSummary; projects: number }> {
  const token = input.token.trim();
  const projects = await projectsFor(token, input.baseUrl);
  if (projects.length === 0)
    throw appError('NOT_FOUND', 'This token can’t see any Sentry projects.');
  const orgs = [...new Set(projects.map((p) => p.org))];
  const fingerprint = `${new URL(input.baseUrl).host}:${orgs.join(',')}`;
  const existing = await db.findByFingerprint('sentry', fingerprint);
  const id = existing?.id ?? randomUUID();
  const secretRef: SecretRef = existing?.secretRef ?? `secret:sentry:${id}`;
  await (await secrets()).set(secretRef, token);

  const links: Links = existing ? linksOf(existing) : {};
  const norm = (s: string) => s.toLowerCase().replace(/[^a-z0-9]/g, '');
  for (const app of await apps()) {
    if (links[app.id]) continue;
    const name = norm(app.name.split(':')[0] ?? app.name);
    const match = projects.filter((p) => name && norm(p.slug).startsWith(name));
    // Only link when exactly one project fits; anything else is the user's call.
    if (match.length === 1 && match[0])
      links[app.id] = {
        org: match[0].org,
        id: match[0].id,
        slug: match[0].slug,
        name: match[0].name,
      };
  }
  const saved = await db.save({
    id,
    kind: 'sentry',
    label: `Sentry · ${projects[0]?.orgName ?? orgs[0]}`,
    last4: token.slice(-4),
    detail: `${projects.length} project${projects.length === 1 ? '' : 's'} · ${new URL(input.baseUrl).host}`,
    secretRef,
    fingerprint,
    meta: { baseUrl: input.baseUrl, orgs: orgs.join(','), links: JSON.stringify(links) },
  });
  return { credential: toSummary(saved), projects: projects.length };
}

/** Projects from every saved Sentry token, for the link picker. */
export async function sentryProjects(db: CredentialDb): Promise<SentryProject[]> {
  const out: SentryProject[] = [];
  for (const c of (await db.list()).filter((x) => x.kind === 'sentry')) {
    const token = await (await secrets()).get(c.secretRef);
    if (!token) continue;
    out.push(...(await projectsFor(token, c.meta.baseUrl ?? 'https://sentry.io')));
  }
  return out.slice(0, 500);
}

/**
 * Point an app at a Sentry project (or none). The link is saved on the token
 * that can see the project, and removed from every other token.
 */
export async function linkSentry(
  db: CredentialDb,
  link: SentryLink,
): Promise<{ credentialId: string | null }> {
  const keys = (await db.list()).filter((c) => c.kind === 'sentry');
  let owner: StoredCredential | null = null;
  if (link.project) {
    for (const c of keys) {
      const token = await (await secrets()).get(c.secretRef);
      if (!token) continue;
      const projects = await projectsFor(token, c.meta.baseUrl ?? 'https://sentry.io');
      if (projects.some((p) => p.org === link.project?.org && p.id === link.project.id)) {
        owner = c;
        break;
      }
    }
    if (!owner) throw appError('NOT_FOUND', 'None of your Sentry tokens can see that project.');
  }
  for (const c of keys) {
    const current = linksOf(c);
    const keep = c.id === owner?.id && link.project;
    if (!keep && !current[link.appId]) continue;
    const links: Links = Object.fromEntries(
      Object.entries(current).filter(([appId]) => appId !== link.appId),
    );
    if (keep && link.project) links[link.appId] = link.project;
    await db.save({
      id: c.id,
      kind: c.kind,
      label: c.label,
      last4: c.last4,
      detail: c.detail,
      secretRef: c.secretRef,
      fingerprint: c.fingerprint,
      meta: { ...c.meta, links: JSON.stringify(links) },
    });
  }
  return { credentialId: owner?.id ?? null };
}
