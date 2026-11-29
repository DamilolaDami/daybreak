import { useUi } from '../../lib/ui-store';
import { AppearanceSettings } from './AppearanceSettings';
import { AboutSettings } from './AboutSettings';
import { AgentSettings } from './AgentSettings';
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
