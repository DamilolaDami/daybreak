import { describe, expect, it } from 'vitest';
import {
  applyEdits,
  buildCrashFixPlan,
  CrashFixSchema,
  FIX_STEP,
  RepoPathSchema,
  sha256,
} from './fix-plan';

const APP = '00000000-0000-4000-8000-000000000001';
const SHA = 'a'.repeat(40);
const cart = 'final items = cart.items;\nfinal first = items[0];\nreturn first.price;\n';

const fix = CrashFixSchema.parse({
  title: 'Fix crash when the cart is empty',
  explanation: 'items[0] throws a RangeError when the cart is empty; return 0 instead.',
  edits: [
    {
      path: 'lib/cart.dart',
      find: 'final first = items[0];\nreturn first.price;',
      replace: 'if (items.isEmpty) return 0;\nreturn items.first.price;',
    },
  ],
});

describe('buildCrashFixPlan', () => {
  it('plans a worktree branch, one diffed edit per file and a commit', () => {
    const plan = buildCrashFixPlan({
      appId: APP,
      appName: 'EatWise',
      baseSha: SHA,
      files: { 'lib/cart.dart': cart },
      fix,
      crash: { id: 'c1', title: 'EATWISE-1A' },
    });
    expect(plan.kind).toBe('crash-fix');
    expect(plan.goal).toBe('Fix crash: EATWISE-1A');
    expect(plan.steps.map((s) => s.kind)).toEqual([
      FIX_STEP.worktree,
      FIX_STEP.edit,
      FIX_STEP.commit,
    ]);
    expect(plan.steps.every((s) => !s.destructive && s.status === 'pending')).toBe(true);
    const branch = 'daybreak/fix-fix-crash-when-the-cart-is-empty-aaaaaaa';
    expect(plan.steps[0]?.input).toEqual({ branch, baseSha: SHA });
    expect(plan.steps[1]?.input).toMatchObject({
      branch,
      path: 'lib/cart.dart',
      beforeHash: sha256(cart),
      afterHash: sha256(applyEdits('lib/cart.dart', cart, fix.edits)),
    });
    expect(plan.steps[1]?.detail).toBe(
      '− final first = items[0];\n− return first.price;\n+ if (items.isEmpty) return 0;\n+ return items.first.price;',
    );
    expect(plan.steps[2]?.input).toMatchObject({ paths: ['lib/cart.dart'] });
    expect((plan.steps[2]?.input as { message: string }).message).toContain('Crash: EATWISE-1A');
  });

  it('refuses edits that are missing, ambiguous or outside tracked files', () => {
    const base = { appId: APP, appName: 'EatWise', baseSha: SHA };
    expect(() =>
      buildCrashFixPlan({ ...base, files: { 'lib/cart.dart': 'nothing here' }, fix }),
    ).toThrow(/isn’t in the file/);
    expect(() =>
      buildCrashFixPlan({
        ...base,
        files: { 'lib/cart.dart': `${cart}${cart}` },
        fix,
      }),
    ).toThrow(/more than once/);
    expect(() => buildCrashFixPlan({ ...base, files: {}, fix })).toThrow(/tracked file/);
  });

  it('accepts only plain repo-relative paths', () => {
    for (const bad of ['/etc/passwd', '../x', 'a/../../b', '.git/config', 'a//b', 'a\\b'])
      expect(RepoPathSchema.safeParse(bad).success).toBe(false);
    expect(RepoPathSchema.safeParse('ios/Runner/AppDelegate.swift').success).toBe(true);
  });
});

describe('fix plans with tests and file changes', () => {
  const base = { appId: APP, appName: 'EatWise', baseSha: SHA };
  const withFiles = CrashFixSchema.parse({
    title: 'Guard empty cart',
    explanation: 'items[0] throws on an empty cart; add a regression test.',
    edits: [
      {
        path: 'lib/cart.dart',
        find: 'final first = items[0];',
        replace: 'final first = items.firstOrNull;',
      },
    ],
    newFiles: [{ path: 'test/cart_test.dart', content: 'void main() {}\n' }],
    deleteFiles: ['lib/old_cart.dart'],
  });

  it('adds, deletes (destructive), runs the user’s tests, then commits every path', () => {
    const plan = buildCrashFixPlan({
      ...base,
      files: { 'lib/cart.dart': cart, 'lib/old_cart.dart': 'old\n' },
      fix: withFiles,
      test: { argv: ['flutter', 'test'], cwd: '', timeoutMinutes: 10 },
    });
    expect(plan.steps.map((s) => [s.kind, s.destructive])).toEqual([
      [FIX_STEP.worktree, false],
      [FIX_STEP.edit, false],
      [FIX_STEP.create, false],
      [FIX_STEP.remove, true],
      [FIX_STEP.test, false],
      [FIX_STEP.commit, false],
    ]);
    expect(plan.steps[2]?.detail).toBe('+ void main() {}\n+ ');
    expect(plan.steps[4]).toMatchObject({
      title: 'Run your tests: flutter test',
      input: { argv: ['flutter', 'test'], cwd: '', timeoutMinutes: 10 },
    });
    expect(plan.steps[5]?.input).toMatchObject({
      paths: ['lib/cart.dart', 'test/cart_test.dart', 'lib/old_cart.dart'],
    });
  });

  it('skips the test step when no command is set, and refuses overlapping or existing paths', () => {
    const files = { 'lib/cart.dart': cart, 'lib/old_cart.dart': 'old\n' };
    const plan = buildCrashFixPlan({ ...base, files, fix: withFiles });
    expect(plan.steps.some((s) => s.kind === FIX_STEP.test)).toBe(false);
    expect(() =>
      buildCrashFixPlan({
        ...base,
        files,
        fix: { ...withFiles, deleteFiles: ['lib/cart.dart'] },
      }),
    ).toThrow(/only one of them/);
    expect(() =>
      buildCrashFixPlan({
        ...base,
        files: { ...files, 'test/cart_test.dart': 'x' },
        fix: withFiles,
      }),
    ).toThrow(/already exists/);
    expect(() =>
      buildCrashFixPlan({
        ...base,
        files,
        fix: { ...withFiles, edits: [], newFiles: [], deleteFiles: [] },
      }),
    ).toThrow(/changes no files/);
  });
});
