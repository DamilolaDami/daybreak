import { z } from 'zod';

/** Apple's OpenAPI 4.6.1 questionnaire. Unknown answers stay unset. */
const Frequency = z.enum(['NONE', 'INFREQUENT', 'FREQUENT']);
export const AgeRatingAnswersSchema = z.strictObject({
  advertising: z.boolean().nullable().optional(),
  alcoholTobaccoOrDrugUseOrReferences: Frequency.nullable().optional(),
  contests: Frequency.nullable().optional(),
  datingAndRelationships: z.boolean().nullable().optional(),
  gambling: z.boolean().nullable().optional(),
  gamblingSimulated: Frequency.nullable().optional(),
  gunsOrOtherWeapons: Frequency.nullable().optional(),
  healthOrWellnessTopics: z.boolean().nullable().optional(),
  kidsAgeBand: z.enum(['FIVE_AND_UNDER', 'SIX_TO_EIGHT', 'NINE_TO_ELEVEN']).nullable().optional(),
  lootBox: z.boolean().nullable().optional(),
  medicalOrTreatmentInformation: Frequency.nullable().optional(),
  messagingAndChat: z.boolean().nullable().optional(),
  parentalControls: z.boolean().nullable().optional(),
  profanityOrCrudeHumor: Frequency.nullable().optional(),
  ageAssurance: z.boolean().nullable().optional(),
  sexualContentGraphicAndNudity: Frequency.nullable().optional(),
  sexualContentOrNudity: Frequency.nullable().optional(),
  sharedLocation: z.boolean().nullable().optional(),
  socialMedia: z.boolean().nullable().optional(),
  socialMediaAgeRestricted: z.boolean().nullable().optional(),
  horrorOrFearThemes: Frequency.nullable().optional(),
  matureOrSuggestiveThemes: Frequency.nullable().optional(),
  unrestrictedWebAccess: z.boolean().nullable().optional(),
  userGeneratedContent: z.boolean().nullable().optional(),
  violenceCartoonOrFantasy: Frequency.nullable().optional(),
  violenceRealisticProlongedGraphicOrSadistic: Frequency.nullable().optional(),
  violenceRealistic: Frequency.nullable().optional(),
  ageRatingOverrideV2: z
    .enum(['NONE', 'NINE_PLUS', 'THIRTEEN_PLUS', 'SIXTEEN_PLUS', 'EIGHTEEN_PLUS', 'UNRATED'])
    .nullable()
    .optional(),
  koreaAgeRatingOverride: z
    .enum(['NONE', 'ALL', 'TWELVE_PLUS', 'FIFTEEN_PLUS', 'NINETEEN_PLUS'])
    .nullable()
    .optional(),
  gracRatingClassificationNumber: z.string().max(500).nullable().optional(),
  developerAgeRatingInfoUrl: z.string().max(500).url().nullable().optional(),
});
export type AgeRatingAnswers = z.infer<typeof AgeRatingAnswersSchema>;

export const CategorySelectionSchema = z
  .strictObject({
    primaryCategory: z.string().min(1),
    secondaryCategory: z.string().min(1).nullable(),
  })
  .refine(
    (v) => v.primaryCategory !== v.secondaryCategory,
    'Choose different primary and secondary categories',
  );
export type CategorySelection = z.infer<typeof CategorySelectionSchema>;

export const AppStoreSettingsSchema = z.object({
  infoId: z.string().nullable(),
  state: z.string().nullable(),
  editable: z.boolean(),
  primaryCategory: z.string().nullable(),
  secondaryCategory: z.string().nullable(),
  categories: z.array(z.object({ id: z.string(), name: z.string() })),
  ageRating: z.string().nullable(),
  declarationId: z.string().nullable(),
  answers: AgeRatingAnswersSchema,
});
export type AppStoreSettings = z.infer<typeof AppStoreSettingsSchema>;

export const AppStoreChangesSchema = z
  .strictObject({
    categories: CategorySelectionSchema.optional(),
    answers: AgeRatingAnswersSchema.optional(),
  })
  .refine(
    (v) => v.categories !== undefined || Object.keys(v.answers ?? {}).length > 0,
    'Nothing to change',
  );
export type AppStoreChanges = z.infer<typeof AppStoreChangesSchema>;

export const AppStoreStepSchema = z.object({
  infoId: z.string().min(1),
  declarationId: z.string().nullable(),
  before: z.object({
    categories: z
      .object({ primaryCategory: z.string().nullable(), secondaryCategory: z.string().nullable() })
      .optional(),
    answers: AgeRatingAnswersSchema.optional(),
  }),
  after: AppStoreChangesSchema,
});
