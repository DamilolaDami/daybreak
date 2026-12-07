import { useUi } from '../../lib/ui-store';
import { AppearanceSettings } from './AppearanceSettings';
import { AboutSettings } from './AboutSettings';
import { AgentSettings } from './AgentSettings';
import { AgentMemory } from './AgentMemory';
import { ScheduledPrompts } from './ScheduledPrompts';
import { Page } from './parts';
import { AppsSettings } from './AppsSettings';
import { BudgetSettings } from './BudgetSettings';
import { GeneralSettings } from './GeneralSettings';
import { KeysSettings } from './KeysSettings';

/** The page for whichever section the settings sidebar has selected. */
export function SettingsView() {
  const section = useUi((s) => s.settingsSection);
  switch (section) {
    case 'appearance':
      return <AppearanceSettings />;
    case 'agents':
      return <AgentSettings />;
    case 'memory':
      return (
        <Page
          title="Memory"
          description="Notes every new chat starts with: your preferences, tone, what to leave alone."
        >
          <AgentMemory />
        </Page>
      );
    case 'schedules':
      return (
        <Page
          title="Scheduled prompts"
          description="Questions the agent answers on a schedule, like a weekly look at new reviews."
        >
          <ScheduledPrompts />
        </Page>
      );
    case 'keys':
      return <KeysSettings />;
    case 'apps':
      return <AppsSettings />;
    case 'budget':
      return <BudgetSettings />;
    case 'about':
      return <AboutSettings />;
    default:
      return <GeneralSettings />;
  }
}
