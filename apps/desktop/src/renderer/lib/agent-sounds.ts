import { isQuietHours, type QuietHours } from '@daybreak/contracts';
import { useEffect } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import {
  DEFAULT_SETTINGS,
  type AppEvent,
  type Sound,
  type SoundPreferences,
} from '@daybreak/contracts';
import { useSettings } from './ipc';
import softChime from '../assets/sounds/confirmation_001.wav';
import brightChime from '../assets/sounds/confirmation_002.wav';
import question from '../assets/sounds/question_003.wav';

const SOURCES: Record<Exclude<Sound, 'off'>, string> = {
  'soft-chime': softChime,
  'bright-chime': brightChime,
  question,
};
export const SOUND_OPTIONS: { value: Sound; label: string }[] = [
  { value: 'off', label: 'Off' },
  { value: 'soft-chime', label: 'Soft chime' },
  { value: 'bright-chime', label: 'Bright chime' },
  { value: 'question', label: 'Question' },
];
let active: HTMLAudioElement | null = null;

/** Bundled media presentation only: no remote URLs, filesystem or network calls. */
export async function playSound(sound: Sound, volume: number): Promise<boolean> {
  if (sound === 'off' || volume === 0) return true;
  active?.pause();
  const audio = new Audio(SOURCES[sound]);
  active = audio;
  audio.volume = volume / 100;
  audio.onended = () => {
    if (active === audio) active = null;
  };
  try {
    await audio.play();
    return true;
  } catch {
    if (active === audio) active = null;
    return false;
  }
}

export function makeAgentSoundListener(
  getPreferences: () => SoundPreferences & Partial<QuietHours>,
  play: (sound: Sound, volume: number) => void,
) {
  const seen = new Set<string>();
  return (event: AppEvent) => {
    let key: string;
    let sound: Sound;
    const preferences = getPreferences();
    if (event.type === 'agent.question') {
      key = `question:${event.request.requestId}`;
      sound = preferences.agentQuestionSound;
    } else if (event.type === 'agent.finished') {
      key = `finished:${event.turnId}`;
      sound = preferences.agentFinishedSound;
      if (event.cancelled || event.error) {
        seen.add(key);
        return;
      }
    } else return;
    if (seen.has(key)) return;
    seen.add(key);
    // Bound memory while retaining recent events through settings changes.
    if (seen.size > 1000) {
      const oldest = seen.values().next().value;
      if (oldest) seen.delete(oldest);
    }
    if (isQuietHours(preferences)) return;
    if (sound !== 'off' && preferences.soundVolume > 0) play(sound, preferences.soundVolume);
  };
}

export function useAgentSounds() {
  useSettings();
  const client = useQueryClient();
  useEffect(() => {
    const listener = makeAgentSoundListener(
      () => client.getQueryData<SoundPreferences>(['settings.get']) ?? DEFAULT_SETTINGS,
      (sound, volume) => {
        void playSound(sound, volume);
      },
    );
    return window.daybreak.onEvent(listener);
  }, [client]);
}
