import type { App, CredentialSummary, Review, Store } from '@daybreak/contracts';

export interface Clock {
  now(): number;
}

/** Opaque pointer into the secret store. Never the secret itself. */
export type SecretRef = `secret:${string}`;

export interface SecretStore {
  get(ref: SecretRef): Promise<string | null>;
  set(ref: SecretRef, value: string): Promise<void>;
  delete(ref: SecretRef): Promise<void>;
  list(): Promise<SecretRef[]>;
}

export interface AppRef {
  store: Store;
  /** ASC app id or Play package name. */
  storeAppId: string;
}

export interface StoreReview {
  storeReviewId: string;
  rating: number;
  title: string | null;
  body: string;
  locale: string | null;
  territory: string | null;
  appVersion: string | null;
  author: string | null;
  createdAt: number;
  /** Last edit by the reviewer (or createdAt). Edits re-sync the row. */
  updatedAt: number;
  /** The developer has already replied (in Daybreak or on the store's site). */
  replied: boolean;
  raw: unknown;
}

/**
 * Reads reviews from one store, newest first. `since` is a hint: sources stop
 * paging once reviews are older than it, so a sync costs a page or two.
 */
export interface ReviewSource {
  readonly store: Store;
  listReviews(app: AppRef, opts: { since?: number }): AsyncIterable<StoreReview>;
}

export type UpsertResult = 'added' | 'updated' | 'unchanged';

export interface ReviewQuery {
  appId?: string | undefined;
  status?: Review['status'] | undefined;
  category?: NonNullable<Review['category']> | undefined;
  store?: Store | undefined;
  minRating?: number | undefined;
  maxRating?: number | undefined;
  search?: string | undefined;
  cursor: string | null;
  limit: number;
}

export interface NewApp {
  name: string;
  bundleId: string | null;
  packageName: string | null;
  ascAppId: string | null;
  ascCredentialId: string | null;
  playCredentialId: string | null;
  repoPath: string | null;
}

export interface AppRepo {
  list(): App[];
  get(id: string): App | null;
  create(input: NewApp): App;
  /** Link (or, with null, unlink) the app's code folder. Null when the app is gone. */
  setRepoPath(id: string, repoPath: string | null): App | null;
}

export type CredentialKind = CredentialSummary['kind'];

/** A saved credential: non-secret metadata plus a pointer into the SecretStore. */
export interface StoredCredential extends CredentialSummary {
  secretRef: SecretRef;
  /** Stable identity of the key (e.g. issuer+key id), used to avoid duplicates. */
  fingerprint: string;
  meta: Record<string, string>;
}

export interface CredentialRepo {
  list(): StoredCredential[];
  get(id: string): StoredCredential | null;
  findByFingerprint(kind: CredentialKind, fingerprint: string): StoredCredential | null;
  save(
    c: Omit<StoredCredential, 'addedAt' | 'vendorNumber' | 'reportsBucket'> & { addedAt?: number },
  ): StoredCredential;
}

export interface ReviewRepo {
  latestTimestamp(appId: string, store: Store): number | undefined;
  /** Unique on (store, storeReviewId). Edits and new replies update the row. */
  upsert(appId: string, store: Store, review: StoreReview): UpsertResult;
  list(q: ReviewQuery): { items: Review[]; nextCursor: string | null };
}

export interface AuditEntry {
  actor: 'user' | 'agent' | 'system';
  action: string;
  target: string;
  payload: unknown;
  result: unknown;
}

export interface AuditLog {
  append(entry: AuditEntry): void;
}

export interface ModelUsage {
  inputTokens: number;
  outputTokens: number;
}

export type ModelTask = 'triage' | 'reply' | 'brief' | 'crash-fix' | 'store-setup' | 'listing';

/**
 * What agents see of a model. `packages/llm` implements it over API keys or
 * a local agent CLI; agents never know which one ran.
 */
export interface LanguageModelPort {
  generate(req: {
    task: ModelTask;
    system: string;
    prompt: string;
    signal?: AbortSignal;
  }): Promise<{ text: string; usage: ModelUsage; billing: 'api' | 'subscription' | 'local' }>;
}
