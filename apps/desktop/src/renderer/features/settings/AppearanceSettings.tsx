import { Button, Slider } from '@daybreak/ui';
import type { Background } from '@daybreak/contracts';
import { useAppearance } from '../../lib/appearance-store';
import { useUi, type Theme } from '../../lib/ui-store';
import { Page, Group, Row } from './parts';

export const BACKGROUNDS: { id: Background; label: string }[] = [
  { id: 'first-light', label: 'First light' },
  { id: 'blue-hour', label: 'Blue hour' },
  { id: 'mist-coast', label: 'Mist coast' },
  { id: 'lunar-dunes', label: 'Lunar dunes' },
  { id: 'glass', label: 'Glass' },
  { id: 'plain', label: 'Plain' },
];
const THEMES: { id: Theme; label: string }[] = [
  { id: 'light', label: 'Light' },
  { id: 'dark', label: 'Dark' },
  { id: 'system', label: 'System' },
];

export function AppearanceSettings() {
  const { theme, setTheme } = useUi();
  const { appearance, update, reset } = useAppearance();
  return (
    <Page title="Appearance" description="Make a little room for your own kind of morning.">
      <section aria-label="Background" className="appearance-section">
        <h3 className="text-[15px] font-semibold">Background</h3>
        <p className="mt-1 text-[13px] text-fg-muted">
          Original Daybreak artwork, softened through the glass around your workspace.
        </p>
        <div
          className="appearance-choices appearance-backgrounds"
          role="group"
          aria-label="Choose a background"
        >
          {BACKGROUNDS.map((option) => (
            <Button
              key={option.id}
              variant="ghost"
              className="appearance-choice"
              aria-pressed={appearance.background === option.id}
              tooltip={`Use ${option.label.toLowerCase()} background`}
              onClick={() => update({ background: option.id })}
            >
              <span
                aria-hidden="true"
                className="appearance-thumbnail wallpaper-preview"
                data-wallpaper={option.id}
              />
              <span>{option.label}</span>
            </Button>
          ))}
        </div>
      </section>

      <section aria-label="Theme" className="appearance-section">
        <h3 className="text-[15px] font-semibold">Theme</h3>
        <p className="mt-1 text-[13px] text-fg-muted">
          System follows your Mac’s light and dark appearance.
        </p>
        <div className="appearance-choices" role="group" aria-label="Choose a theme">
          {THEMES.map((option) => (
            <Button
              key={option.id}
              variant="ghost"
              className="appearance-choice"
              aria-pressed={theme === option.id}
              tooltip={
                option.id === 'system'
                  ? 'Follow your Mac’s appearance'
                  : `Use ${option.label.toLowerCase()} theme`
              }
              onClick={() => setTheme(option.id)}
            >
              <ThemePreview theme={option.id} />
              <span>{option.label}</span>
            </Button>
          ))}
        </div>
      </section>

      <Group title="Agent sidebar">
        <Row
          label="Background"
          description="Glass matches the main sidebar. Plain uses a solid surface."
        >
          <div role="group" aria-label="Agent sidebar background" className="flex gap-2">
            <Button
              variant={appearance.agentBackground === 'glass' ? 'secondary' : 'ghost'}
              aria-pressed={appearance.agentBackground === 'glass'}
              tooltip="Match the main sidebar’s glass"
              onClick={() => update({ agentBackground: 'glass' })}
            >
              Glass
            </Button>
            <Button
              variant={appearance.agentBackground === 'plain' ? 'secondary' : 'ghost'}
              aria-pressed={appearance.agentBackground === 'plain'}
              tooltip="Use a solid agent sidebar"
              onClick={() => update({ agentBackground: 'plain' })}
            >
              Plain
            </Button>
          </div>
        </Row>
      </Group>

      <Group
        title="Make it yours"
        footer="Changes are saved on this Mac. Glass keeps the native window effect; Plain removes glass; intensity, opacity and blur adjust artwork backgrounds."
      >
        <Row label="Accent color" description="Buttons, selections and focus rings.">
          <Slider
            label="Accent color"
            value={appearance.accentHue}
            min={0}
            max={360}
            unit="°"
            onChange={(accentHue) => update({ accentHue })}
            spectrum
          />
        </Row>
        <Row label="Background intensity" description="From a quiet wash to richer color.">
          <Slider
            label="Background intensity"
            value={appearance.intensity}
            min={0}
            max={100}
            unit="%"
            onChange={(intensity) => update({ intensity })}
          />
        </Row>
        <Row label="Glass opacity" description="Higher values let less of the artwork through.">
          <Slider
            label="Glass opacity"
            value={appearance.glassOpacity}
            min={72}
            max={100}
            unit="%"
            onChange={(glassOpacity) => update({ glassOpacity })}
          />
        </Row>
        <Row label="Glass blur" description="Choose how softly the artwork blends behind panels.">
          <Slider
            label="Glass blur"
            value={appearance.blur}
            min={0}
            max={48}
            unit="px"
            onChange={(blur) => update({ blur })}
          />
        </Row>
      </Group>
      <div className="flex items-center justify-between gap-4">
        <p className="text-xs text-fg-muted">A fresh start for your workspace.</p>
        <Button
          tooltip="Restore the default background, glass, accent and system theme"
          onClick={() => {
            reset();
            setTheme('system');
          }}
        >
          Reset appearance
        </Button>
      </div>
    </Page>
  );
}

function ThemePreview({ theme }: { theme: Theme }) {
  return (
    <span
      aria-hidden="true"
      className="appearance-thumbnail theme-preview"
      data-preview-theme={theme}
    >
      <span className="preview-sidebar">
        <span className="preview-lights">
          <i />
          <i />
          <i />
        </span>
        <span className="preview-nav selected" />
        <span className="preview-nav" />
        <span className="preview-nav" />
      </span>
      <span className="preview-page">
        <span className="preview-heading">Today</span>
        <span className="preview-line" />
        <span className="preview-cards">
          <i />
          <i />
        </span>
      </span>
    </span>
  );
}
