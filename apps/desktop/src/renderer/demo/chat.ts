import type { Output } from '@daybreak/contracts';
import { appName, TIDEPOOL } from './apps';
import { REPLY_PLAN } from './brief';
import { HOUR, ago } from './time';

type Saved = NonNullable<Output<'chat.get'>>;

const THREAD = 'demo-thread';

const first: Output<'chat.list'>[number] = {
  id: THREAD,
  engine: 'claude',
  sessionId: null,
  title: 'Why did Tidepool reviews dip?',
  createdAt: ago(HOUR),
  updatedAt: ago(0.9 * HOUR),
};
export const threads: Output<'chat.list'> = [first];

export const thread: Saved = {
  thread: first,
  messages: [
    {
      id: 'm1',
      role: 'user',
      engine: 'claude',
      parts: [{ kind: 'text', text: 'Why did Tidepool’s rating dip this week?' }],
    },
    {
      id: 'm2',
      role: 'assistant',
      engine: 'claude',
      parts: [
        { kind: 'tool', id: 'tl1', name: 'search_reviews', status: 'done' },
        { kind: 'tool', id: 'tl2', name: 'get_release_impact', status: 'done' },
        { kind: 'tool', id: 'tl3', name: 'list_crashes', status: 'done' },
        {
          kind: 'text',
          text: 'It’s the **4.2 iCloud sync bug**. All 7 low ratings since Tuesday mention sync or missing entries, and Sentry shows a new `CKRecord zone not found` crash in 4.2.0 (41 people).\n\nDownloads held steady, so it’s only hurting existing users. **4.2.1 is already in review.**\n\nI drafted replies to the three people who wrote in. They explain that nothing was lost and the fix is on its way.',
        },
        {
          kind: 'plan',
          plan: {
            id: REPLY_PLAN,
            title: 'Reply to 3 Tidepool reviews',
            appName: appName(TIDEPOOL),
            summary: '3 replies · nothing is posted until you approve',
          },
        },
      ],
    },
  ],
};
