import { SidebarItem, cn } from '@daybreak/ui';
import {
  ArrowLeftIcon,
  BookIcon,
  ChartIcon,
  ClockIcon,
  GearIcon,
  InfoIcon,
  KeyIcon,
  PaletteIcon,
  SparkIcon,
  StoreIcon,
} from '../icons';
import { useUi, type SettingsSection } from '../lib/ui-store';
import { TRAFFIC_LIGHT_INSET } from './chrome';

export const SETTINGS_NAV: {
  id: SettingsSection;
  label: string;
  icon: () => React.JSX.Element;
}[] = [
  { id: 'general', label: 'General', icon: GearIcon },
  { id: 'appearance', label: 'Appearance', icon: PaletteIcon },
  { id: 'agents', label: 'Agents', icon: SparkIcon },
  { id: 'memory', label: 'Memory', icon: BookIcon },
  { id: 'schedules', label: 'Scheduled prompts', icon: ClockIcon },
  { id: 'keys', label: 'Store keys', icon: KeyIcon },
  { id: 'apps', label: 'Apps', icon: StoreIcon },
  { id: 'budget', label: 'Budget', icon: ChartIcon },
  { id: 'about', label: 'About', icon: InfoIcon },
];

/**
 * While settings are open, this replaces the main sidebar: one way back,
 * then the settings sections. Same look as the main nav.
 */
export function SettingsSidebar({ translucent }: { translucent: boolean }) {
  const { settingsSection, openSettings, leaveSettings } = useUi();
  return (
    <aside
      aria-label="Settings sidebar"
      className={cn(
        'flex h-full min-w-0 flex-col select-none',
        translucent ? 'bg-transparent' : 'bg-surface-1',
      )}
    >
      <div
        className="shrink-0 [-webkit-app-region:drag]"
        style={{ height: translucent ? TRAFFIC_LIGHT_INSET.top : 12 }}
      />
      <div className="px-3">
        <SidebarItem
          label="Back to app"
          icon={<ArrowLeftIcon />}
          shortcut="Esc"
          active={false}
          onClick={leaveSettings}
        />
      </div>

      <h2 className="mt-6 flex h-7 items-center pl-5 text-[11px] font-semibold tracking-[0.08em] text-fg/45 uppercase">
        Settings
      </h2>
      <nav aria-label="Settings" className="px-3 pt-1">
        <ul className="flex flex-col gap-0.5">
          {SETTINGS_NAV.map((n) => (
            <li key={n.id}>
              <SidebarItem
                label={n.label}
                icon={<n.icon />}
                active={settingsSection === n.id}
                onClick={() => openSettings(n.id)}
              />
            </li>
          ))}
        </ul>
      </nav>
    </aside>
  );
}
