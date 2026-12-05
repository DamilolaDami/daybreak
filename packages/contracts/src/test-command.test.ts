import { describe, expect, it } from 'vitest';
import { joinCommand, splitCommand, TestCommandSchema } from './test-command';

describe('test commands', () => {
  it('splits words and quotes without shell features', () => {
    expect(splitCommand('flutter test')).toEqual(['flutter', 'test']);
    expect(splitCommand(`  ./gradlew  test --tests "Cart*" ''`)).toEqual([
      './gradlew',
      'test',
      '--tests',
      'Cart*',
      '',
    ]);
    expect(splitCommand('npm test && rm -rf /')).toEqual(['npm', 'test', '&&', 'rm', '-rf', '/']);
    expect(joinCommand(['xcodebuild', '-scheme', 'My App'])).toBe('xcodebuild -scheme "My App"');
  });

  it('keeps the folder inside the repo and limits the timeout', () => {
    const ok = TestCommandSchema.parse({ argv: ['flutter', 'test'] });
    expect(ok).toEqual({ argv: ['flutter', 'test'], cwd: '', timeoutMinutes: 10 });
    for (const cwd of ['/tmp', '../x', 'a/../../b', 'a\\b'])
      expect(TestCommandSchema.safeParse({ argv: ['x'], cwd }).success).toBe(false);
    expect(TestCommandSchema.safeParse({ argv: [] }).success).toBe(false);
    expect(TestCommandSchema.safeParse({ argv: ['x'], timeoutMinutes: 31 }).success).toBe(false);
  });
});
