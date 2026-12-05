import type { AgeRatingAnswers } from './app-store-settings';

/** How the questionnaire is grouped on screen; `advanced` is optional and folded away. */
export type AgeRatingGroup = 'features' | 'content' | 'gambling' | 'kids' | 'advanced';
export const AGE_RATING_GROUPS: { id: AgeRatingGroup; title: string; hint: string }[] = [
  { id: 'features', title: 'What people can do', hint: 'Features anyone using the app can reach.' },
  { id: 'content', title: 'What the app shows', hint: 'How often each kind of content appears.' },
  { id: 'gambling', title: 'Gambling and contests', hint: 'Real or simulated.' },
  { id: 'kids', title: 'Made for Kids', hint: 'Only for apps in the Kids category.' },
  {
    id: 'advanced',
    title: 'Overrides and regional ratings',
    hint: 'Optional. Most apps leave these alone.',
  },
];

type Field = {
  key: keyof AgeRatingAnswers;
  label: string;
  kind: 'boolean' | 'frequency' | 'choice' | 'text';
  options: { value: string; label: string }[];
  group: AgeRatingGroup;
  /** A short plain-words explanation, when the label alone is ambiguous. */
  hint?: string;
};
const boolean = (
  key: Field['key'],
  label: string,
  group: AgeRatingGroup,
  hint?: string,
): Field => ({
  key,
  label,
  group,
  ...(hint ? { hint } : {}),
  kind: 'boolean',
  options: [
    { value: 'true', label: 'Yes' },
    { value: 'false', label: 'No' },
  ],
});
const frequency = (
  key: Field['key'],
  label: string,
  group: AgeRatingGroup,
  hint?: string,
): Field => ({
  key,
  label,
  group,
  ...(hint ? { hint } : {}),
  kind: 'frequency',
  options: [
    { value: 'NONE', label: 'None' },
    { value: 'INFREQUENT', label: 'Infrequent' },
    { value: 'FREQUENT', label: 'Frequent' },
  ],
});
const choice = (
  key: Field['key'],
  label: string,
  group: AgeRatingGroup,
  options: Field['options'],
): Field => ({
  key,
  label,
  group,
  kind: 'choice',
  options,
});
const text = (key: Field['key'], label: string): Field => ({
  key,
  label,
  group: 'advanced',
  kind: 'text',
  options: [],
});

export const AGE_RATING_FIELDS: Field[] = [
  boolean('advertising', 'Advertising', 'features', 'Ads shown inside the app'),
  boolean('messagingAndChat', 'Messaging and chat', 'features', 'People can message each other'),
  boolean(
    'userGeneratedContent',
    'User generated content',
    'features',
    'People can post things others can see',
  ),
  boolean('socialMedia', 'Social media', 'features'),
  boolean('socialMediaAgeRestricted', 'Social media age restricted', 'features'),
  boolean('sharedLocation', 'Shared location', 'features', 'People can share where they are'),
  boolean(
    'unrestrictedWebAccess',
    'Unrestricted web access',
    'features',
    'An in-app browser that can open any website',
  ),
  boolean('datingAndRelationships', 'Dating and relationships', 'features'),
  boolean('parentalControls', 'Parental controls', 'features'),
  boolean('ageAssurance', 'Age verification', 'features', 'The app checks people’s age'),
  boolean(
    'healthOrWellnessTopics',
    'Health or wellness topics',
    'content',
    'Health, fitness or wellbeing content',
  ),
  frequency('medicalOrTreatmentInformation', 'Medical or treatment information', 'content'),
  frequency(
    'alcoholTobaccoOrDrugUseOrReferences',
    'Alcohol, tobacco or drug references',
    'content',
  ),
  frequency('profanityOrCrudeHumor', 'Profanity or crude humor', 'content'),
  frequency('matureOrSuggestiveThemes', 'Mature or suggestive themes', 'content'),
  frequency('horrorOrFearThemes', 'Horror or fear themes', 'content'),
  frequency('sexualContentOrNudity', 'Sexual content or nudity', 'content'),
  frequency('sexualContentGraphicAndNudity', 'Graphic sexual content and nudity', 'content'),
  frequency('violenceCartoonOrFantasy', 'Cartoon or fantasy violence', 'content'),
  frequency('violenceRealistic', 'Realistic violence', 'content'),
  frequency(
    'violenceRealisticProlongedGraphicOrSadistic',
    'Prolonged graphic or sadistic realistic violence',
    'content',
  ),
  frequency('gunsOrOtherWeapons', 'Guns or other weapons', 'content'),
  boolean('gambling', 'Gambling', 'gambling', 'Betting with real money'),
  frequency(
    'gamblingSimulated',
    'Simulated gambling',
    'gambling',
    'Casino-style games without real money',
  ),
  frequency('contests', 'Contests', 'gambling', 'Sweepstakes or prize contests'),
  boolean('lootBox', 'Loot boxes', 'gambling', 'Paid items with random contents'),
  choice('kidsAgeBand', 'Made for Kids age band', 'kids', [
    { value: 'FIVE_AND_UNDER', label: 'Five and under' },
    { value: 'SIX_TO_EIGHT', label: 'Six to eight' },
    { value: 'NINE_TO_ELEVEN', label: 'Nine to eleven' },
  ]),
  choice('ageRatingOverrideV2', 'Higher age rating', 'advanced', [
    { value: 'NONE', label: 'None' },
    { value: 'NINE_PLUS', label: '9+' },
    { value: 'THIRTEEN_PLUS', label: '13+' },
    { value: 'SIXTEEN_PLUS', label: '16+' },
    { value: 'EIGHTEEN_PLUS', label: '18+' },
    { value: 'UNRATED', label: 'Unrated' },
  ]),
  choice('koreaAgeRatingOverride', 'Korea age rating override', 'advanced', [
    { value: 'NONE', label: 'None' },
    { value: 'ALL', label: 'All' },
    { value: 'TWELVE_PLUS', label: '12+' },
    { value: 'FIFTEEN_PLUS', label: '15+' },
    { value: 'NINETEEN_PLUS', label: '19+' },
  ]),
  text('gracRatingClassificationNumber', 'Korean GRAC classification number'),
  text('developerAgeRatingInfoUrl', 'Age suitability information URL'),
];
