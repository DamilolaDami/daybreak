/** Where the user is, as the agent panel sees it. */
export interface ChatContext {
  view: string;
  appName: string | null;
  appId?: string | null;
  tab?: string;
}

/**
 * Starter prompts for an empty chat, chosen for the page on screen so a
 * click does something useful right where the user is.
 */
export function suggestionsFor(ctx: ChatContext): string[] {
  const app = ctx.appName;
  if (ctx.view === 'App' && app) {
    switch (ctx.tab) {
      case 'builds':
        return [
          `Send the latest ${app} build to TestFlight testers`,
          `Write What to Test for the newest ${app} build`,
          `Which ${app} builds need export compliance?`,
          `Attach the newest build to the next ${app} version`,
        ];
      case 'reviews':
        return [
          `Draft replies to unanswered ${app} reviews`,
          `What are people complaining about in ${app}?`,
          `Summarize ${app}’s ratings this month`,
          `Find ${app} reviews that mention bugs`,
        ];
      case 'aso':
        return [
          `Why might ${app}’s downloads be changing? Check the store funnel`,
          `Suggest better keywords for ${app}`,
          `Compare ${app}’s listing with its top competitors`,
          `Where does ${app} lose people: impressions, page views or downloads?`,
        ];
      case 'impact':
        return [
          `Analyze what changed after ${app}’s last release`,
          `Did ${app}’s downloads or proceeds change after the update?`,
          `Which reviews could point to a regression in ${app}?`,
          `What evidence would explain ${app}’s download trend?`,
        ];
      case 'subscriptions':
        return [
          `Set up subscriptions for ${app}`,
          `Suggest prices and a free trial for ${app}`,
          `Check ${app}’s paywall product ids against the store`,
        ];
      default:
        return [
          `Submit the next ${app} version for App Review`,
          `What does ${app} still need before review?`,
          `Improve ${app}’s keywords and subtitle`,
          `Write What’s New for ${app} from recent commits`,
        ];
    }
  }
  switch (ctx.view) {
    case 'Reviews':
      return [
        'Draft replies to the newest unanswered reviews',
        'Which app has the most negative reviews lately?',
        'Fetch new reviews from the stores',
      ];
    case 'Crashes':
      return [
        'What’s the most urgent crash right now?',
        'Triage the crash that’s spiking',
        'Which crashes started with a recent release?',
      ];
    case 'Plans':
      return [
        'What do my draft plans do?',
        'Why did my last plan fail?',
        'Which plans are waiting for my approval?',
      ];
    case 'Settings':
      return ['Help me connect App Store Connect', 'Help me connect Google Play'];
    default:
      return [
        'What should I fix first today?',
        'Which of my apps can be submitted for review?',
        'Draft replies to reviews that need one',
        'Help me add my app to Daybreak',
      ];
  }
}
