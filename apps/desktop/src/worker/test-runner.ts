import { spawn } from 'node:child_process';
import { appError } from '@daybreak/core';

/** Environment variables a toolchain may need; everything else (our secrets) stays out. */
const KEEP = [
  'HOME',
  'USER',
  'LOGNAME',
  'LANG',
  'LC_ALL',
  'TMPDIR',
  'SHELL',
  'JAVA_HOME',
  'ANDROID_HOME',
  'ANDROID_SDK_ROOT',
  'FLUTTER_ROOT',
  'PUB_CACHE',
  'GRADLE_USER_HOME',
  'DEVELOPER_DIR',
  'GEM_HOME',
  'NVM_DIR',
  'SystemRoot',
  'TEMP',
  'TMP',
  'USERPROFILE',
  'APPDATA',
  'LOCALAPPDATA',
];

export function testEnv(path: string, from: NodeJS.ProcessEnv = process.env) {
  const env: Record<string, string> = { PATH: path, CI: 'true' };
  for (const k of KEEP) {
    const v = from[k];
    if (v !== undefined) env[k] = v;
  }
  return env;
}

export interface TestRun {
  exitCode: number | null;
  timedOut: boolean;
  durationMs: number;
  /** The last lines of combined output. */
  tail: string;
}

const MAX_KEEP = 64 * 1024;
const GRACE_MS = 5_000;

/**
 * Run the user's test command directly (no shell) in its own process group,
 * so a timeout kills everything it started. Output is kept only as a tail.
 */
export function runTests(opts: {
  argv: string[];
  cwd: string;
  env: Record<string, string>;
  timeoutMs: number;
  now?: () => number;
}): Promise<TestRun> {
  const now = opts.now ?? Date.now;
  const [cmd, ...args] = opts.argv;
  if (!cmd) return Promise.reject(appError('INVALID_INPUT', 'The test command is empty.'));
  const started = now();
  return new Promise((resolve, reject) => {
    const group = process.platform !== 'win32';
    const child = spawn(cmd, args, {
      cwd: opts.cwd,
      env: opts.env,
      shell: false,
      detached: group,
      windowsHide: true,
      stdio: ['ignore', 'pipe', 'pipe'],
    });
    let out = '';
    const keep = (chunk: Buffer) => {
      out += chunk.toString('utf8');
      if (out.length > MAX_KEEP) out = out.slice(-MAX_KEEP);
    };
    child.stdout.on('data', keep);
    child.stderr.on('data', keep);

    const kill = (signal: NodeJS.Signals) => {
      try {
        if (group && child.pid) process.kill(-child.pid, signal);
        else child.kill(signal);
      } catch {
        // Already gone.
      }
    };
    let timedOut = false;
    let hard: NodeJS.Timeout | undefined;
    const timer = setTimeout(() => {
      timedOut = true;
      kill('SIGTERM');
      hard = setTimeout(() => kill('SIGKILL'), GRACE_MS);
    }, opts.timeoutMs);

    child.on('error', (err: NodeJS.ErrnoException) => {
      clearTimeout(timer);
      clearTimeout(hard);
      reject(
        err.code === 'ENOENT'
          ? appError(
              'NOT_FOUND',
              `Couldn’t find “${cmd}”. Check the test command in Settings → Apps.`,
            )
          : appError('UNAVAILABLE', `Couldn’t start the tests (${err.code ?? 'error'}).`),
      );
    });
    child.on('close', (code) => {
      clearTimeout(timer);
      clearTimeout(hard);
      // Anything the tests left running in the group goes too.
      if (group) kill('SIGKILL');
      resolve({
        exitCode: code,
        timedOut,
        durationMs: now() - started,
        tail: out.split('\n').slice(-200).join('\n').trimEnd(),
      });
    });
  });
}
