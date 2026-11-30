// @vitest-environment jsdom
import { afterEach, expect, it, vi } from 'vitest';
import { AskUserRequestSchema, DEFAULT_SETTINGS, type SoundPreferences } from '@daybreak/contracts';
import { makeAgentSoundListener, playSound } from './agent-sounds';

afterEach(() => vi.unstubAllGlobals());
it('plays distinct cues once per turn or question, using current settings', () => {
  let settings: SoundPreferences = { ...DEFAULT_SETTINGS };
  const play = vi.fn();
  const listen = makeAgentSoundListener(() => settings, play);
  const request = AskUserRequestSchema.parse({
    requestId: '11111111-1111-4111-8111-111111111111',
    turnId: 'turn-1',
    questions: [{ question: 'Which app?' }],
  });
  listen({ type: 'agent.question', request });
  listen({ type: 'agent.question', request });
  listen({ type: 'agent.finished', turnId: 'turn-1', sessionId: null, text: 'Done', error: null });
  listen({ type: 'agent.finished', turnId: 'turn-1', sessionId: null, text: 'Done', error: null });
  expect(play.mock.calls).toEqual([
    ['question', 50],
    ['soft-chime', 50],
  ]);
  settings = { ...settings, agentFinishedSound: 'bright-chime', soundVolume: 25 };
  listen({ type: 'agent.finished', turnId: 'turn-2', sessionId: null, text: 'Done', error: null });
  expect(play).toHaveBeenLastCalledWith('bright-chime', 25);
  settings = { ...settings, agentFinishedSound: 'off' };
  listen({ type: 'agent.finished', turnId: 'turn-3', sessionId: null, text: 'Done', error: null });
  settings = { ...settings, agentFinishedSound: 'soft-chime', soundVolume: 0 };
  listen({ type: 'agent.finished', turnId: 'turn-4', sessionId: null, text: 'Done', error: null });
  expect(play).toHaveBeenCalledTimes(3);
});
it('does not play completion cues for errors, cancellations or unrelated events', () => {
  const play = vi.fn();
  const listen = makeAgentSoundListener(() => DEFAULT_SETTINGS, play);
  listen({
    type: 'agent.finished',
    turnId: 'cancelled',
    sessionId: null,
    text: '',
    error: null,
    cancelled: true,
  });
  listen({ type: 'agent.finished', turnId: 'failed', sessionId: null, text: '', error: 'Failed' });
  listen({
    type: 'agent.stream',
    turnId: 'turn',
    event: { type: 'text', delta: 'Hello', block: false },
  });
  expect(play).not.toHaveBeenCalled();
});
it('plays bundled media at the chosen volume and handles a playback rejection', async () => {
  const play = vi.fn(async () => undefined);
  const pause = vi.fn();
  const clips: { volume: number; play: typeof play; pause: typeof pause; onended: null }[] = [];
  vi.stubGlobal(
    'Audio',
    vi.fn(function () {
      const clip = { volume: 1, play, pause, onended: null };
      clips.push(clip);
      return clip;
    }),
  );
  expect(await playSound('soft-chime', 30)).toBe(true);
  expect(clips[0]?.volume).toBe(0.3);
  expect(await playSound('question', 50)).toBe(true);
  expect(pause).toHaveBeenCalled();
  play.mockRejectedValueOnce(new Error('No audio output'));
  expect(await playSound('bright-chime', 50)).toBe(false);
  expect(await playSound('off', 50)).toBe(true);
});

it('mutes agent cues during quiet hours without replaying missed cues later', () => {
  const play = vi.fn();
  const listen = makeAgentSoundListener(
    () => ({ ...DEFAULT_SETTINGS, quietHoursEnabled: true, quietHoursStart: 0, quietHoursEnd: 0 }),
    play,
  );
  listen({ type: 'agent.finished', turnId: 'quiet', sessionId: null, text: 'Done', error: null });
  expect(play).not.toHaveBeenCalled();
});
