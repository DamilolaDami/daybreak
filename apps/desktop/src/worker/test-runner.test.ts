import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { runTests, testEnv } from './test-runner';

const node = process.execPath;
const dirs: string[] = [];
afterEach(() => dirs.splice(0).forEach((d) => rmSync(d, { recursive: true, force: true })));
const tmp = () => {
  const d = mkdtempSync(join(tmpdir(), 'daybreak-tests-'));
  dirs.push(d);
  return d;
};
const env = { PATH: process.env.PATH ?? '' };

describe('runTests', () => {
  it('reports a passing run with its output tail', async () => {
    const r = await runTests({
      argv: [node, '-e', 'console.log("all 12 tests passed")'],
      cwd: tmp(),
      env,
      timeoutMs: 20_000,
    });
    expect(r).toMatchObject({ exitCode: 0, timedOut: false });
    expect(r.tail).toBe('all 12 tests passed');
  });

  it('keeps stderr and the exit code of a failing run', async () => {
    const r = await runTests({
      argv: [node, '-e', 'console.error("1 test failed: cart"); process.exit(3)'],
      cwd: tmp(),
      env,
      timeoutMs: 20_000,
    });
    expect(r).toMatchObject({ exitCode: 3, timedOut: false });
    expect(r.tail).toContain('1 test failed: cart');
  });

  it.skipIf(process.platform === 'win32')(
    'stops a run that is too slow, children included',
    async () => {
      const dir = tmp();
      const pidFile = join(dir, 'child.pid');
      // The "test" starts a long-lived child of its own, then hangs.
      const script = `const c = require('child_process').spawn(process.execPath, ['-e', 'setInterval(() => {}, 1000)'], { stdio: 'ignore' }); require('fs').writeFileSync(${JSON.stringify(pidFile)}, String(c.pid)); setInterval(() => {}, 1000);`;
      const r = await runTests({ argv: [node, '-e', script], cwd: dir, env, timeoutMs: 500 });
      expect(r.timedOut).toBe(true);
      const childPid = Number(readFileSync(pidFile, 'utf8'));
      await new Promise((res) => setTimeout(res, 300));
      expect(() => process.kill(childPid, 0)).toThrow();
    },
    20_000,
  );

  it('streams output as it arrives and stops on request', async () => {
    const ctrl = new AbortController();
    const chunks: string[] = [];
    const r = await runTests({
      argv: [node, '-e', 'console.log("analyzing"); setInterval(() => {}, 1000)'],
      cwd: tmp(),
      env,
      timeoutMs: 20_000,
      signal: ctrl.signal,
      onOutput: (c) => {
        chunks.push(c);
        ctrl.abort();
      },
    });
    expect(chunks.join('')).toContain('analyzing');
    expect(r).toMatchObject({ stopped: true, timedOut: false });
  });

  it('explains a missing program', async () => {
    await expect(
      runTests({ argv: ['definitely-not-a-test-runner'], cwd: tmp(), env, timeoutMs: 5_000 }),
    ).rejects.toThrow(/Couldn’t find “definitely-not-a-test-runner”/);
  });

  it('passes PATH and toolchain variables only, never secrets', async () => {
    const e = testEnv('/usr/bin', {
      HOME: '/Users/me',
      JAVA_HOME: '/jdk',
      DAYBREAK_MCP_TOKEN: 'secret',
      ANTHROPIC_API_KEY: 'sk-ant',
      AWS_SECRET_ACCESS_KEY: 'x',
    });
    expect(e).toEqual({ PATH: '/usr/bin', CI: 'true', HOME: '/Users/me', JAVA_HOME: '/jdk' });
    const r = await runTests({
      argv: [node, '-e', 'console.log(Object.keys(process.env).sort().join(","))'],
      cwd: tmp(),
      env: e,
      timeoutMs: 20_000,
    });
    expect(r.tail).not.toMatch(/TOKEN|KEY|SECRET/);
    // Guard against a shell sneaking in: && is just an argument.
    const literal = await runTests({
      argv: [node, '-e', 'console.log(process.argv.slice(1).join(" "))', '&&', 'echo', 'hi'],
      cwd: tmp(),
      env,
      timeoutMs: 20_000,
    });
    expect(literal.tail).toBe('&& echo hi');
  });
});
