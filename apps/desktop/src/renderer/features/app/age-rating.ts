import { AGE_RATING_FIELDS, type AgeRatingAnswers } from '@daybreak/contracts';

/** Apple's rating codes as people read them on the App Store. */
const RATINGS: Record<string, string> = {
  FOUR_PLUS: '4+',
  NINE_PLUS: '9+',
  TWELVE_PLUS: '12+',
  THIRTEEN_PLUS: '13+',
  SIXTEEN_PLUS: '16+',
  SEVENTEEN_PLUS: '17+',
  EIGHTEEN_PLUS: '18+',
  UNRATED: 'Unrated',
};
export const ratingLabel = (code: string | null) =>
  code === null ? null : (RATINGS[code] ?? code.replaceAll('_', ' ').toLowerCase());

/**
 * The questions every app answers. Kids and the overrides are left out: most
 * apps rightly leave them empty, so they shouldn't count as unfinished.
 */
export const REQUIRED_FIELDS = AGE_RATING_FIELDS.filter(
  (f) => f.group !== 'advanced' && f.group !== 'kids',
);

export const isAnswered = (v: AgeRatingAnswers[keyof AgeRatingAnswers]) =>
  v !== undefined && v !== null && v !== '';

export const unansweredCount = (answers: AgeRatingAnswers) =>
  REQUIRED_FIELDS.filter((f) => !isAnswered(answers[f.key])).length;
