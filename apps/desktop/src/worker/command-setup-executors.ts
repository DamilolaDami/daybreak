import {
  SETUP_STEP,
  SetupBuildStepSchema,
  SetupCommandStepSchema,
  SetupTestStepSchema,
  type StepExecutor,
} from '@daybreak/agent';
import {
  sameCommand,
  type AppCommand,
  type AppCommandDraft,
  type BuildStore,
  type ReleaseBuild,
  type TestCommand,
} from '@daybreak/contracts';
import { appError } from '@daybreak/core';

export interface CommandSetupDeps {
  listCommands(appId: string): AppCommand[];
  saveCommand(appId: string, id: string | null, draft: AppCommandDraft): AppCommand;
  setTestCommand(appId: string, testCommand: TestCommand): unknown;
  setReleaseBuild(appId: string, store: BuildStore, build: ReleaseBuild): unknown;
}

/** Approved command setup (ADR 0025): Daybreak's own settings, one step each. */
export const commandSetupExecutors = (
  appId: string,
  deps: CommandSetupDeps | undefined,
): Record<string, StepExecutor> => {
  const need = () => {
    if (!deps) throw appError('UNAVAILABLE', 'Settings can’t be changed here.');
    return deps;
  };
  return {
    [SETUP_STEP.command]: async (raw) => {
      const d = need();
      const { id, command } = SetupCommandStepSchema.parse(raw);
      // Saving twice is harmless; match by the command itself so a retry updates.
      const now = d.listCommands(appId).find((c) => c.id === id || sameCommand(c, command));
      const saved = d.saveCommand(appId, now?.id ?? null, command);
      return { id: saved.id, label: saved.label, mode: saved.mode };
    },
    [SETUP_STEP.testCommand]: async (raw) => {
      const { testCommand } = SetupTestStepSchema.parse(raw);
      need().setTestCommand(appId, testCommand);
      return { set: true };
    },
    [SETUP_STEP.releaseBuild]: async (raw) => {
      const { store, build } = SetupBuildStepSchema.parse(raw);
      need().setReleaseBuild(appId, store, build);
      return { set: true, store };
    },
  };
};
