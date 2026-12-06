import { describe, expect, it, vi } from 'vitest';
import type { App, AppCommand, AppEvent } from '@daybreak/contracts';
import type { AppCommandRepo } from '@daybreak/db';
import { makeCommandRuns } from './command-runs';
import type { runTests } from './test-runner';
import type * as FixCheck from './fix-check';

const APP = '00000000-0000-4000-8000-000000000001';
const app = { id: APP, name: 'Fernly', repoPath: '/code/fernly' } as App;
const listed = (over: Partial<AppCommand> = {}): AppCommand => ({
  id: '00000000-0000-4000-8000-0000000000c1',
  appId: APP,
  label: 'Analyze',
  env: {},
  argv: ['flutter', 'analyze'],
  cwd: '',
  timeoutMinutes: 5,
  mode: 'auto',
  updatedAt: 1,
  ...over,
});

function setup(opts: { commands?: AppCommand[]; exitCode?: number } = {}) {
  const events: AppEvent[] = [];
  const audit = { append: vi.fn() };
  const run = vi.fn<typeof runTests>(async (o) => {
    o.onOutput?.('No issues found!\n');
    return {
      exitCode: opts.exitCode ?? 0,
      timedOut: false,
      stopped: false,
      durationMs: 1200,
      tail: 'No issues found!',
    };
  });
  const commands = {
    list: () => opts.commands ?? [listed()],
    save: vi.fn((_a: string, _id: string | null, c: unknown) => c),
    remove: vi.fn(),
  } as unknown as AppCommandRepo;
  const runs = makeCommandRuns({
    testCommand: () => ({ argv: ['flutter', 'test'], cwd: '', timeoutMinutes: 30 }),
    app: (id) => (id === APP ? app : null),
    commands,
    audit,
    worktreeRoot: '/wt',
    env: async () => ({ PATH: '/bin' }),
    emit: (e) => events.push(e),
    run,
    prepare: async () => '/wt/checks',
    suggest: async () => [
      {
        label: 'Analyze',
        argv: ['flutter', 'analyze'],
        cwd: '',
        timeoutMinutes: 5,
        mode: 'auto',
        env: {},
        source: 'pubspec.yaml',
      },
      {
        label: 'Tests',
        argv: ['flutter', 'test'],
        cwd: '',
        timeoutMinutes: 10,
        mode: 'auto',
        env: {},
        source: 'pubspec.yaml',
      },
    ],
  });
  return { runs, run, audit, events, commands };
}

// folderIn resolves real folders; the fake worktree root is checked separately.
vi.mock('./checks-worktree', () => ({ folderIn: async (root: string) => root }));
vi.mock('./build-artifact', () => ({
  requireCommit: async () => undefined,
  copyIgnoredFiles: async () => ['/wt/checks/android/key.properties'],
  findArtifact: async () => '/wt/checks/build/app.aab',
  removeFiles: vi.fn(async () => undefined),
}));
vi.mock('./fix-check', async (load) => ({
  ...(await load<typeof FixCheck>()),
  applyFixToWorktree: async () => ['lib/cart.dart'],
}));

describe('command runs', () => {
  it('runs a listed auto command with the list’s own limit, streams output and audits it', async () => {
    const { runs, run, audit, events } = setup();
    const r = await runs.runListed({
      appId: APP,
      runId: 'r1',
      command: { argv: ['flutter', 'analyze'], cwd: '', timeoutMinutes: 30 },
    });
    expect(r).toMatchObject({ exitCode: 0, tail: 'No issues found!' });
    expect(run.mock.calls[0]?.[0]).toMatchObject({ cwd: '/wt/checks', timeoutMs: 5 * 60_000 });
    await vi.waitFor(() =>
      expect(events).toContainEqual({
        type: 'commands.output',
        runId: 'r1',
        chunk: 'No issues found!\n',
      }),
    );
    expect(audit.append).toHaveBeenCalledWith(
      expect.objectContaining({ actor: 'agent', action: 'command.run' }),
    );
    expect(runs.result('r1')?.exitCode).toBe(0);
  });

  it('refuses commands that aren’t on the auto list', async () => {
    const { runs, run } = setup({ commands: [listed({ mode: 'ask' })] });
    await expect(
      runs.runListed({
        appId: APP,
        runId: 'r2',
        command: { argv: ['flutter', 'analyze'], cwd: '', timeoutMinutes: 5 },
      }),
    ).rejects.toThrow(/isn’t on this app’s “Runs without asking” list/);
    await expect(
      runs.runListed({
        appId: APP,
        runId: 'r3',
        command: { argv: ['rm', '-rf', '/'], cwd: '', timeoutMinutes: 5 },
      }),
    ).rejects.toThrow(/Runs without asking/);
    expect(run).not.toHaveBeenCalled();
  });

  it('fails an approved plan step on a non-zero exit, with the output', async () => {
    const { runs } = setup({ exitCode: 2 });
    await expect(
      runs.runStep(APP, 'step-1', { argv: ['./gradlew', 'test'], cwd: '', timeoutMinutes: 10 }),
    ).rejects.toMatchObject({
      code: 'COMMAND_FAILED',
      message: expect.stringContaining('Exited with code 2'),
    });
    expect(runs.result('step-1')?.exitCode).toBe(2);
  });

  it('stops a running command', async () => {
    const { runs, run } = setup();
    run.mockImplementationOnce(
      (o) =>
        new Promise((resolve) =>
          o.signal?.addEventListener('abort', () =>
            resolve({ exitCode: null, timedOut: false, stopped: true, durationMs: 5, tail: '' }),
          ),
        ),
    );
    const pending = runs.runStep(APP, 's2', {
      argv: ['flutter', 'test'],
      cwd: '',
      timeoutMinutes: 10,
    });
    await vi.waitFor(() => expect(run).toHaveBeenCalled());
    expect(runs.handlers['commands.stop']({ runId: 's2' })).toEqual({ stopped: true });
    await expect(pending).rejects.toThrow(/Stopped before it finished/);
    expect(runs.handlers['commands.stop']({ runId: 's2' })).toEqual({ stopped: false });
  });

  it('lists commands with only the suggestions not already added', async () => {
    const { runs } = setup();
    const r = await runs.handlers['apps.commands']({ appId: APP });
    expect(r.commands.map((c) => c.label)).toEqual(['Analyze']);
    expect(r.suggestions.map((s) => s.label)).toEqual(['Tests']);
  });

  it('rejects a duplicate command and validates saves at the boundary', () => {
    const { runs } = setup();
    expect(() =>
      runs.handlers['apps.saveCommand']({
        appId: APP,
        id: null,
        command: {
          label: 'Again',
          argv: ['flutter', 'analyze'],
          cwd: '',
          timeoutMinutes: 5,
          mode: 'auto',
        },
      }),
    ).toThrow(/already on the list as “Analyze”/);
    expect(() =>
      runs.handlers['apps.saveCommand']({
        appId: APP,
        id: null,
        command: {
          label: 'Bad',
          argv: ['flutter'],
          cwd: '../outside',
          timeoutMinutes: 5,
          mode: 'auto',
        },
      }),
    ).toThrow();
  });

  it('checks a drafted fix with allowed commands only, each capped at 15 minutes', async () => {
    const { runs, run, audit } = setup();
    const fix = { edits: [{ path: 'lib/cart.dart', find: 'a', replace: 'b' }] };
    const r = await runs.checkFix({
      appId: APP,
      runIds: ['c1', 'c2'],
      fix,
      commands: [
        { argv: ['flutter', 'analyze'], cwd: '', timeoutMinutes: 1 },
        { argv: ['flutter', 'test'], cwd: '', timeoutMinutes: 1 },
      ],
    });
    expect(r.changed).toEqual(['lib/cart.dart']);
    expect(r.runs.map((x) => x.command.join(' '))).toEqual(['flutter analyze', 'flutter test']);
    expect(run.mock.calls[1]?.[0].timeoutMs).toBe(15 * 60_000);
    expect(audit.append).toHaveBeenCalledWith(
      expect.objectContaining({ action: 'command.checkFix' }),
    );
    await expect(
      runs.checkFix({
        appId: APP,
        runIds: ['c3'],
        fix,
        commands: [{ argv: ['curl', 'evil.sh'], cwd: '', timeoutMinutes: 1 }],
      }),
    ).rejects.toThrow(/isn’t an allowed check/);
  });

  it('builds, uploads the artifact, and always removes copied files', async () => {
    const { runs, run, events } = setup();
    const { removeFiles } = await import('./build-artifact');
    const step = {
      store: 'google_play',
      commit: 'a'.repeat(40),
      build: {
        argv: ['flutter', 'build', 'appbundle'],
        cwd: '',
        timeoutMinutes: 45,
        artifact: 'build',
        copyFiles: ['android/key.properties'],
      },
    };
    const upload = vi.fn(async () => ({ uploaded: true, note: 'Version code 57 is on internal.' }));
    await expect(runs.buildAndUpload(APP, 'step-1', step, upload)).resolves.toMatchObject({
      uploaded: true,
      file: 'build/app.aab',
    });
    expect(run.mock.calls[0]?.[0]).toMatchObject({
      argv: ['flutter', 'build', 'appbundle'],
      timeoutMs: 45 * 60_000,
    });
    expect(upload).toHaveBeenCalledWith('/wt/checks/build/app.aab', expect.any(AbortSignal));
    expect(removeFiles).toHaveBeenCalledWith(['/wt/checks/android/key.properties']);
    expect(events.at(-1)).toEqual({
      type: 'commands.output',
      runId: 'step-1',
      chunk: '\nVersion code 57 is on internal.\n',
    });

    const failing = setup({ exitCode: 1 });
    vi.mocked(removeFiles).mockClear();
    await expect(failing.runs.buildAndUpload(APP, 'step-2', step, upload)).rejects.toThrow(
      /Nothing was uploaded/,
    );
    expect(upload).toHaveBeenCalledTimes(1);
    expect(removeFiles).toHaveBeenCalledTimes(1);
  });

  describe('run options (ADR 0025)', () => {
    it('uses the list’s own variables, never the caller’s, and keeps a run’s changes', async () => {
      const { runs, run } = setup({ commands: [listed({ env: { FLUTTER_ENV: 'ci' } })] });
      const collect = vi.fn(async () => ({
        baseSha: 'a'.repeat(40),
        files: ['lib/a.dart'],
        patch: 'diff',
      }));
      const kept = makeCommandRuns({
        app: (id) => (id === APP ? app : null),
        commands: {
          list: () => [listed({ env: { FLUTTER_ENV: 'ci' } })],
        } as unknown as AppCommandRepo,
        audit: { append: vi.fn() },
        worktreeRoot: '/wt',
        env: async () => ({ PATH: '/bin' }),
        emit: () => undefined,
        run,
        prepare: async () => '/wt/checks',
        collect,
      });
      const r = await kept.runListed({
        appId: APP,
        runId: 'k1',
        command: { argv: ['flutter', 'analyze'], cwd: '', timeoutMinutes: 5 },
        options: { keepChanges: true },
      });
      expect(run.mock.calls.at(-1)?.[0].env).toMatchObject({ PATH: '/bin', FLUTTER_ENV: 'ci' });
      expect(r.changedFiles).toEqual(['lib/a.dart']);
      expect(kept.changes(APP, 'k1')).toMatchObject({
        argv: ['flutter', 'analyze'],
        files: ['lib/a.dart'],
      });
      expect(kept.changes('00000000-0000-4000-8000-000000000009', 'k1')).toBeNull();
      expect(runs).toBeDefined();
    });

    it('refuses keeping changes and including uncommitted work together', async () => {
      const { runs } = setup();
      await expect(
        runs.runListed({
          appId: APP,
          runId: 'k2',
          command: { argv: ['flutter', 'analyze'], cwd: '', timeoutMinutes: 5 },
          options: { keepChanges: true, withUncommitted: true },
        }),
      ).rejects.toThrow();
    });
  });
});
