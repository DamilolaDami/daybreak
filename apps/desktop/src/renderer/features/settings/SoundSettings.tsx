import { useState } from 'react';
import { Button, Slider } from '@daybreak/ui';
import { DEFAULT_SETTINGS, type Sound } from '@daybreak/contracts';
import { useSettings, useUpdateSettings } from '../../lib/ipc';
import { playSound, SOUND_OPTIONS } from '../../lib/agent-sounds';
import { Group, Row, Select } from './parts';

export function SoundSettings() {
  const query = useSettings();
  const update = useUpdateSettings();
  const settings = query.data ?? DEFAULT_SETTINGS;
  const [volume, setVolume] = useState<number | null>(null);
  const [error, setError] = useState<string | null>(null);
  const save = (patch: Parameters<typeof update.mutate>[0]) => {
    setError(null);
    update.mutate(patch, {
      onError: () => setError('Couldn’t save sound preferences. Try again.'),
      onSuccess: () => {
        if (patch.soundVolume !== undefined)
          setVolume((current) => (current === patch.soundVolume ? null : current));
      },
    });
  };
  const preview = async (sound: Sound) => {
    setError(null);
    if (!(await playSound(sound, volume ?? settings.soundVolume)))
      setError('Couldn’t play this sound. Check your audio output and try again.');
  };
  if (query.isPending)
    return (
      <Group title="Agent sounds">
        <p role="status" className="px-4 py-3 text-sm text-fg-muted">
          Loading sound preferences…
        </p>
      </Group>
    );
  const disabled = update.isPending;
  return (
    <Group
      title="Agent sounds"
      footer="Different cues when a response finishes or the agent needs an answer. Sounds also play while Daybreak is in front; stopped or failed turns stay quiet."
    >
      {query.isError ? (
        <p role="alert" className="px-4 py-3 text-sm text-danger">
          Couldn’t load sound preferences.
        </p>
      ) : (
        <>
          <Row label="Turn finished" description="When the agent finishes its response.">
            <div className="flex items-center gap-2">
              <Select<Sound>
                label="Turn finished sound"
                value={settings.agentFinishedSound}
                options={SOUND_OPTIONS}
                disabled={disabled}
                onChange={(agentFinishedSound) => save({ agentFinishedSound })}
              />
              <Button
                size="sm"
                tooltip="Preview the turn finished sound"
                disabledReason={
                  query.isPending
                    ? 'Loading sound preferences'
                    : settings.agentFinishedSound === 'off' || settings.soundVolume === 0
                      ? 'Choose a sound and turn up the volume to preview it'
                      : undefined
                }
                onClick={() => void preview(settings.agentFinishedSound)}
              >
                Preview completion
              </Button>
            </div>
          </Row>
          <Row label="New question" description="When the agent asks for your input.">
            <div className="flex items-center gap-2">
              <Select<Sound>
                label="New question sound"
                value={settings.agentQuestionSound}
                options={SOUND_OPTIONS}
                disabled={disabled}
                onChange={(agentQuestionSound) => save({ agentQuestionSound })}
              />
              <Button
                size="sm"
                tooltip="Preview the new question sound"
                disabledReason={
                  query.isPending
                    ? 'Loading sound preferences'
                    : settings.agentQuestionSound === 'off' || settings.soundVolume === 0
                      ? 'Choose a sound and turn up the volume to preview it'
                      : undefined
                }
                onClick={() => void preview(settings.agentQuestionSound)}
              >
                Preview question
              </Button>
            </div>
          </Row>
          <Row label="Volume" description="For both agent cues and previews.">
            <div
              onBlurCapture={() => {
                if (volume !== null && volume !== settings.soundVolume)
                  save({ soundVolume: volume });
              }}
              onPointerUp={() => {
                if (volume !== null && volume !== settings.soundVolume)
                  save({ soundVolume: volume });
              }}
              onKeyUp={() => {
                if (volume !== null && volume !== settings.soundVolume)
                  save({ soundVolume: volume });
              }}
            >
              <Slider
                label="Agent sound volume"
                value={volume ?? settings.soundVolume}
                min={0}
                max={100}
                unit="%"
                onChange={(value) => {
                  setVolume(value);
                }}
              />
            </div>
          </Row>
        </>
      )}
      {error && (
        <p role="alert" className="px-4 py-3 text-sm text-danger">
          {error}
        </p>
      )}
    </Group>
  );
}
