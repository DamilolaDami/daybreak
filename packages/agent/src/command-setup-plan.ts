import { z } from 'zod';
import {
  AppCommandDraftSchema,
  BuildStoreSchema,
  joinCommand,
  ReleaseBuildSchema,
  sameCommand,
  TestCommandSchema,
  type AppCommand,
  type AppCommandDraft,
  type BuildStore,
  type Plan,
  type ReleaseBuild,
  type TestCommand,
} from '@daybreak/contracts';
import { appError } from '@daybreak/core';
import { PlanBuilder } from './plan-builder';

/**
 * The agent proposes how an app's commands are set up (ADR 0025): listed
 * commands, the fix-branch test command and the build per store. Nothing is
 * saved until the user approves; then each step writes Daybreak's own settings.
 */
export const SETUP_STEP = {
  command: 'settings.command.save',
  testCommand: 'settings.testCommand.set',
  releaseBuild: 'settings.releaseBuild.set',
} as const;
export const SetupCommandStepSchema = z.object({
  /** The listed command this replaces, or null to add one. */
  id: z.string().uuid().nullable(),
  command: AppCommandDraftSchema,
});
export const SetupTestStepSchema = z.object({ testCommand: TestCommandSchema });
export const SetupBuildStepSchema = z.object({
  store: BuildStoreSchema,
  build: ReleaseBuildSchema,
});

const STORE: Record<BuildStore, string> = {
  app_store: 'App Store → TestFlight',
  google_play: 'Google Play → internal testing',
};
const where = (c: { cwd: string }) => (c.cwd ? ` in ${c.cwd}` : '');
const vars = (env: Record<string, string>) => {
  const names = Object.keys(env);
  return names.length ? ` · sets ${names.join(', ')}` : '';
};
const same = (a: AppCommandDraft, b: AppCommand) =>
  a.label === b.label &&
  a.mode === b.mode &&
  a.timeoutMinutes === b.timeoutMinutes &&
  JSON.stringify(Object.entries(a.env).sort()) === JSON.stringify(Object.entries(b.env).sort());

export function buildCommandSetupPlan(input: {
  appId: string;
  appName: string;
  existing: {
    commands: AppCommand[];
    testCommand: TestCommand | null;
    releaseBuilds: Partial<Record<BuildStore, ReleaseBuild | null>>;
  };
  commands: AppCommandDraft[];
  testCommand?: TestCommand | undefined;
  releaseBuilds?: Partial<Record<BuildStore, ReleaseBuild>> | undefined;
  goal?: string | undefined;
}): Plan {
  const builds = Object.entries(input.releaseBuilds ?? {}) as [BuildStore, ReleaseBuild][];
  if (!input.commands.length && !input.testCommand && !builds.length)
    throw appError('INVALID_INPUT', 'Propose at least one command, test command or build.');
  const plan = PlanBuilder.start({
    appId: input.appId,
    kind: 'command-setup',
    title: `Set up commands for ${input.appName}`,
    goal: input.goal?.trim() || 'Let the agent run checks and builds for this app',
  });
  for (const draft of input.commands) {
    const c = AppCommandDraftSchema.parse(draft);
    const found = input.existing.commands.find((e) => sameCommand(e, c));
    const unchanged = found ? same(c, found) : false;
    const auto = c.mode === 'auto';
    plan.add({
      kind: SETUP_STEP.command,
      input: { id: found?.id ?? null, command: c },
      change: unchanged ? 'unchanged' : found ? 'update' : 'create',
      group: 'Commands',
      title: `${found ? (unchanged ? 'Keep' : 'Update') : 'Add'} “${c.label}”: ${joinCommand(c.argv)}${where(c)}`,
      // Granting "Runs without asking" is the one setting that lets the agent act alone.
      detail: `${auto ? 'Runs without asking: the agent can run it any time' : 'Asks first: you approve each run'} · stops after ${c.timeoutMinutes} min${vars(c.env)}`,
    });
  }
  if (input.testCommand) {
    const t = TestCommandSchema.parse(input.testCommand);
    const now = input.existing.testCommand;
    const unchanged = !!now && sameCommand(now, t) && now.timeoutMinutes === t.timeoutMinutes;
    plan.add({
      kind: SETUP_STEP.testCommand,
      input: { testCommand: t },
      change: unchanged ? 'unchanged' : now ? 'update' : 'create',
      group: 'Tests for fix branches',
      title: `Run ${joinCommand(t.argv)}${where(t)} before committing a fix`,
      detail:
        now && !unchanged
          ? `Replaces ${joinCommand(now.argv)}`
          : `Stops after ${t.timeoutMinutes} min`,
    });
  }
  for (const [store, raw] of builds) {
    const b = ReleaseBuildSchema.parse(raw);
    const now = input.existing.releaseBuilds[store] ?? null;
    const unchanged = !!now && JSON.stringify(now) === JSON.stringify(b);
    plan.add({
      kind: SETUP_STEP.releaseBuild,
      input: { store, build: b },
      change: unchanged ? 'unchanged' : now ? 'update' : 'create',
      group: 'Build and upload for testers',
      title: `${STORE[store]}: ${joinCommand(b.argv)}${where(b)}`,
      detail: `Output ${b.artifact}${b.copyFiles.length ? ` · copies ${b.copyFiles.join(', ')}` : ''} · uploads still need your approval each time`,
    });
  }
  return plan.finalize();
}
