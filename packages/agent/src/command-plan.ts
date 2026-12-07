import {
  COMMAND_STEP,
  CommandSpecSchema,
  joinCommand,
  type CommandSpec,
  type Plan,
  type RunOptions,
} from '@daybreak/contracts';
import { PlanBuilder } from './plan-builder';

/**
 * A command the agent wants to run that isn't on the app's "Runs without
 * asking" list (ADR 0022): one step, shown with the exact argv and folder,
 * run by the plan engine only after the user approves it.
 */
export function buildCommandPlan(input: {
  appId: string;
  appName: string;
  command: CommandSpec;
  reason: string;
  options?: RunOptions;
}): Plan {
  const opts = input.options ?? { withUncommitted: false, keepChanges: false };
  const spec = CommandSpecSchema.parse(input.command);
  const line = joinCommand(spec.argv);
  const plan = PlanBuilder.start({
    appId: input.appId,
    kind: 'command',
    title: `Run ${line.length > 60 ? `${line.slice(0, 59)}…` : line} for ${input.appName}`,
    goal: input.reason.trim() || 'Run a command in the app’s repo',
  });
  plan.add({
    kind: COMMAND_STEP,
    input: { ...spec, ...opts },
    title: `Run ${line}`,
    detail: `In ${spec.cwd || 'the repo root'}, in a copy of the latest commit${opts.withUncommitted ? ' with your uncommitted changes' : ''} · stops after ${spec.timeoutMinutes} min${opts.keepChanges ? ' · changed files are kept for you to review, not applied' : ''}`,
    change: 'create',
    group: 'Command',
  });
  return plan.finalize();
}
