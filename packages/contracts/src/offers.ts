import { z } from 'zod';
import { OfferDurationSchema } from './entities';

/**
 * Subscription offers and product page tests on the App Store (ADR 0024).
 * Shapes follow Apple's App Store Connect OpenAPI spec 4.6.1.
 */
export const OfferModeSchema = z.enum(['FREE_TRIAL', 'PAY_AS_YOU_GO', 'PAY_UP_FRONT']);
const Day = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Use YYYY-MM-DD');
const UsdPrice = z.string().regex(/^\d{1,4}(\.\d{2})?$/, 'A US price like 1.99');

const priced = <T extends { offerMode: string; usdPrice?: string | undefined; periods: number }>(
  o: T,
  ctx: z.RefinementCtx,
) => {
  if (o.offerMode !== 'FREE_TRIAL' && !o.usdPrice)
    ctx.addIssue({
      code: 'custom',
      path: ['usdPrice'],
      message: 'A paid offer needs its US price',
    });
  if (o.offerMode !== 'PAY_AS_YOU_GO' && o.periods !== 1)
    ctx.addIssue({
      code: 'custom',
      path: ['periods'],
      message: 'Free trials and pay-up-front offers last one period; set the length with duration',
    });
};

export const OfferCodeDraftSchema = z
  .object({
    productId: z.string().min(1).max(100),
    name: z.string().trim().min(1).max(64).describe('Shown only to you in App Store Connect'),
    customers: z
      .array(z.enum(['NEW', 'EXISTING', 'EXPIRED']))
      .min(1)
      .max(3),
    /** false: the code replaces an introductory offer instead of following it. */
    stackWithIntro: z.boolean().default(true),
    offerMode: OfferModeSchema,
    duration: OfferDurationSchema,
    periods: z.number().int().min(1).max(12).default(1),
    usdPrice: UsdPrice.optional(),
    /** Generate one-time codes too. They are downloaded in App Store Connect. */
    codes: z.object({ count: z.number().int().min(1).max(10_000), expires: Day }).optional(),
  })
  .superRefine(priced);
export type OfferCodeDraft = z.infer<typeof OfferCodeDraftSchema>;

export const WinBackDraftSchema = z
  .object({
    productId: z.string().min(1).max(100),
    referenceName: z.string().trim().min(1).max(64),
    offerId: z
      .string()
      .regex(/^[A-Za-z0-9_.-]{1,64}$/, 'Letters, numbers, dots, dashes and underscores'),
    offerMode: OfferModeSchema,
    duration: OfferDurationSchema,
    periods: z.number().int().min(1).max(12).default(1),
    usdPrice: UsdPrice.optional(),
    paidMonths: z
      .number()
      .int()
      .min(1)
      .max(24)
      .describe('Paid at least this many months before lapsing'),
    lapsedMonths: z
      .object({
        minimum: z.number().int().min(0).max(24),
        maximum: z.number().int().min(1).max(24),
      })
      .refine((r) => r.minimum <= r.maximum, 'minimum must not exceed maximum'),
    waitMonths: z.number().int().min(0).max(24).optional(),
    startDate: Day,
    endDate: Day.optional(),
    priority: z.enum(['HIGH', 'NORMAL']).default('NORMAL'),
    /** Let the App Store show it in its own win-back promotions. */
    promoted: z.boolean().default(false),
  })
  .superRefine(priced);
export type WinBackDraft = z.infer<typeof WinBackDraftSchema>;

export const ProductPageTestDraftSchema = z.object({
  name: z.string().trim().min(1).max(64),
  /** Share of App Store traffic that sees a treatment, in percent. */
  trafficPercent: z.number().int().min(1).max(100),
  treatments: z
    .array(
      z.object({
        name: z.string().trim().min(1).max(64),
        appIconName: z
          .string()
          .regex(/^[A-Za-z0-9_-]{1,64}$/)
          .optional()
          .describe('An alternate icon set already in the build'),
      }),
    )
    .min(1)
    .max(3),
});
export type ProductPageTestDraft = z.infer<typeof ProductPageTestDraftSchema>;

export const OFFER_STEP = {
  code: 'asc.offer.code',
  oneTimeCodes: 'asc.offer.oneTimeCodes',
  winBack: 'asc.offer.winBack',
  pageTest: 'asc.ppo.create',
} as const;
