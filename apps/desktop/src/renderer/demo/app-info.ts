// Mock mode: App Store categories and the age-rating questionnaire for an app
// whose next version is being prepared. Some answers are left unknown on purpose.
import type { Output } from '@daybreak/contracts';

const CATEGORIES: [string, string][] = [
  ['BOOKS', 'Books'],
  ['BUSINESS', 'Business'],
  ['DEVELOPER_TOOLS', 'Developer Tools'],
  ['EDUCATION', 'Education'],
  ['ENTERTAINMENT', 'Entertainment'],
  ['FINANCE', 'Finance'],
  ['FOOD_AND_DRINK', 'Food & Drink'],
  ['GAMES', 'Games'],
  ['GRAPHICS_AND_DESIGN', 'Graphics & Design'],
  ['HEALTH_AND_FITNESS', 'Health & Fitness'],
  ['LIFESTYLE', 'Lifestyle'],
  ['MEDICAL', 'Medical'],
  ['MUSIC', 'Music'],
  ['NAVIGATION', 'Navigation'],
  ['NEWS', 'News'],
  ['PHOTO_AND_VIDEO', 'Photo & Video'],
  ['PRODUCTIVITY', 'Productivity'],
  ['REFERENCE', 'Reference'],
  ['SHOPPING', 'Shopping'],
  ['SOCIAL_NETWORKING', 'Social Networking'],
  ['SPORTS', 'Sports'],
  ['TRAVEL', 'Travel'],
  ['UTILITIES', 'Utilities'],
  ['WEATHER', 'Weather'],
];

export const appInfo: Output<'store.appInfo'> = {
  infoId: 'demo-info',
  state: 'PREPARE_FOR_SUBMISSION',
  editable: true,
  primaryCategory: 'LIFESTYLE',
  secondaryCategory: 'EDUCATION',
  categories: CATEGORIES.map(([id, name]) => ({ id, name })),
  ageRating: 'FOUR_PLUS',
  declarationId: 'demo-age',
  answers: {
    advertising: false,
    gambling: false,
    lootBox: false,
    messagingAndChat: false,
    userGeneratedContent: false,
    unrestrictedWebAccess: false,
    profanityOrCrudeHumor: 'NONE',
    violenceCartoonOrFantasy: 'NONE',
    violenceRealistic: 'NONE',
    healthOrWellnessTopics: null,
    sharedLocation: null,
  },
};
