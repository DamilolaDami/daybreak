import { z } from 'zod';

/**
 * How to run an app's tests in a fix branch. Run directly (argv, no shell),
 * in a folder inside the worktree, with a time limit. Only the user sets it.
 */
export const TestCommandSchema = z.object({
  argv: z
    .array(z.string().min(1).max(300))
    .min(1, 'Enter a command')
    .max(30)
    .refine((a) => !/\s/.test(a[0] ?? ''), 'The program name can’t contain spaces'),
  /** Folder relative to the repo root; '' is the root. */
  cwd: z
    .string()
    .max(300)
    .default('')
    .refine(
      (p) =>
        p === '' ||
        (!p.startsWith('/') &&
          !p.includes('\\') &&
          p.split('/').every((s) => s !== '' && s !== '.' && s !== '..')),
      'Use a folder inside the repo, like ios or app',
    ),
  timeoutMinutes: z.number().int().min(1).max(30).default(10),
});
export type TestCommand = z.infer<typeof TestCommandSchema>;

/**
 * Split a command line into argv the way a shell would for plain words and
 * quotes, without any shell features (no variables, globs, pipes or &&).
 */
export function splitCommand(text: string): string[] {
  const out: string[] = [];
  let word = '';
  let quote: '"' | "'" | null = null;
  let started = false;
  for (const ch of text.trim()) {
    if (quote) {
      if (ch === quote) quote = null;
      else word += ch;
    } else if (ch === '"' || ch === "'") {
      quote = ch;
      started = true;
    } else if (/\s/.test(ch)) {
      if (started) out.push(word);
      word = '';
      started = false;
    } else {
      word += ch;
      started = true;
    }
  }
  if (started) out.push(word);
  return out;
}

/** argv back to one line for display and editing. */
export const joinCommand = (argv: string[]) =>
  argv.map((a) => (a === '' || /[\s"']/.test(a) ? `"${a.replaceAll('"', "'")}"` : a)).join(' ');

export const testCommandContract = {
  /** The test command for one app, or null when none is set. */
  'apps.testCommand': {
    input: z.object({ appId: z.string().uuid() }),
    output: z.object({ testCommand: TestCommandSchema.nullable() }),
  },
  /** Set or clear it. Only the user does this, from Settings → Apps. */
  'apps.setTestCommand': {
    input: z.object({ appId: z.string().uuid(), testCommand: TestCommandSchema.nullable() }),
    output: z.object({ testCommand: TestCommandSchema.nullable() }),
  },
} as const;
