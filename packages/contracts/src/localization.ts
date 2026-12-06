import { z } from 'zod';
import { LISTING_LIMITS } from './entities';

/** Locales App Store Connect accepts for listing and in-app purchase text. */
export const APP_STORE_LOCALES = [
  'ar-SA',
  'ca',
  'cs',
  'da',
  'de-DE',
  'el',
  'en-AU',
  'en-CA',
  'en-GB',
  'en-US',
  'es-ES',
  'es-MX',
  'fi',
  'fr-CA',
  'fr-FR',
  'he',
  'hi',
  'hr',
  'hu',
  'id',
  'it',
  'ja',
  'ko',
  'ms',
  'nl-NL',
  'no',
  'pl',
  'pt-BR',
  'pt-PT',
  'ro',
  'ru',
  'sk',
  'sv',
  'th',
  'tr',
  'uk',
  'vi',
  'zh-Hans',
  'zh-Hant',
] as const;
export const AppStoreLocaleSchema = z.enum(APP_STORE_LOCALES);
export type AppStoreLocale = z.infer<typeof AppStoreLocaleSchema>;

/** Apple's limits for a subscription's localized display name and description. */
export const SUBSCRIPTION_TEXT_LIMITS = { name: 30, description: 45 } as const;

const text = z.string().nullable();

/** Every locale of the version being prepared, its app info and subscriptions. */
export const AppLocalizationsSchema = z.object({
  version: z
    .object({
      id: z.string(),
      versionString: z.string(),
      state: z.string(),
      locales: z.array(
        z.object({
          id: z.string(),
          locale: z.string(),
          description: text,
          keywords: text,
          promotionalText: text,
          whatsNew: text,
        }),
      ),
    })
    .nullable(),
  info: z
    .object({
      id: z.string(),
      state: z.string(),
      locales: z.array(
        z.object({ id: z.string(), locale: z.string(), name: text, subtitle: text }),
      ),
    })
    .nullable(),
  subscriptions: z.array(
    z.object({
      id: z.string(),
      productId: z.string(),
      name: z.string(),
      locales: z.array(
        z.object({ id: z.string(), locale: z.string(), name: text, description: text }),
      ),
    }),
  ),
});
export type AppLocalizations = z.infer<typeof AppLocalizationsSchema>;

const t = (max: number) => z.string().trim().min(1).max(max);

/** Translated text for one locale. Leave out anything that shouldn't change. */
export const LocaleTextSchema = z.object({
  locale: AppStoreLocaleSchema,
  version: z
    .object({
      description: t(LISTING_LIMITS.description),
      keywords: t(LISTING_LIMITS.keywords).describe('Comma-separated, no spaces after commas'),
      promotionalText: t(LISTING_LIMITS.promotionalText),
      whatsNew: t(LISTING_LIMITS.whatsNew),
    })
    .partial()
    .optional(),
  info: z
    .object({ name: t(LISTING_LIMITS.name), subtitle: t(LISTING_LIMITS.subtitle) })
    .partial()
    .optional(),
  subscriptions: z
    .array(
      z.object({
        productId: z.string().min(1),
        name: t(SUBSCRIPTION_TEXT_LIMITS.name),
        description: t(SUBSCRIPTION_TEXT_LIMITS.description).optional(),
      }),
    )
    .max(20)
    .optional(),
});
export type LocaleText = z.infer<typeof LocaleTextSchema>;
