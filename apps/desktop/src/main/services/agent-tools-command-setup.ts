import { z } from 'zod';
import { buildChangesPlan, buildCommandSetupPlan, defineTool } from '@daybreak/agent';
import {
  AppCommandSchema,
  CommandEnvSchema,
  CommandModeSchema,
  contract,
  RepoPathSchema,
  splitCommand,
  TestCommandSchema,
  type App,
  type AppCommandDraft,
  type Plan,
} from '@daybreak/contracts';
import { appError } from '@daybreak/core';
import type { InternalChannel, WorkerChannel } from '../../shared/worker-protocol';
import type { AgentInteractions } from './agent-interactions';

export interface CommandSetupToolDeps {
  listApps(): Promise<App[]>;
  createPlan(plan: Plan): Promise<Plan>;
  interactions: AgentInteractions;
  worker(channel: WorkerChannel | InternalChannel, input: unknown): Promise<unknown>;
}

const appId = z.string().describe('Daybreak app id from list_apps');
const line = z.string().min(1).max(1000).describe('The command line, e.g. "flutter test"');
const folder = z
  .string()
  .max(300)
  .default('')
  .describe('Folder from the repo root; empty for root');
const clean = (f: string) => f.trim().replace(/^\.\/?|\/+$/g, '');

/** Parse a proposed command line the same way Settings does, or say why not. */
function spec<T extends z.ZodType>(schema: T, raw: unknown): z.infer<T> {
  const r = schema.safeParse(raw);
  if (!r.success)
    throw appError('INVALID_INPUT', r.error.issues[0]?.message ?? 'That command isn’t valid.');
  return r.data;
}

/**
 * The agent proposes; the user approves (ADR 0025). Setting up commands and
 * keeping a command's changes both become plans: nothing is saved or
 * committed until the user approves it.
 */
export function buildCommandSetupTools(deps: CommandSetupToolDeps) {
  const appOf = async (id: string) => {
    const app = (await deps.listApps()).find((a) => a.id === id);
    if (!app) throw appError('NOT_FOUND', 'No app with that id. Call list_apps.');
    if (!app.repoPath)
      throw appError(
        'INVALID_INPUT',
        `${app.name} has no linked code folder. Ask the user to link it in Daybreak.`,
      );
    return app;
  };

  return [
    defineTool({
      name: 'propose_command_setup',
      title: 'Drafting command setup',
      description:
        'Propose how an app’s commands are set up, as one plan the user approves: commands for the list (mode ask = “Asks first”, auto = “Runs without asking”), the test command fix branches run before committing, and the build per store for uploads to testers. Use list_commands first and base it on the repo (pubspec.yaml, Gradle, Fastfile, package.json). Only propose “Runs without asking” for read-only checks (analyze, lint, tests); never for anything that deploys, uploads, deletes or changes files. env sets variables like FLUTTER_ENV=ci; never put secrets in it. Existing commands with the same command line and folder are updated rather than duplicated.',
      readOnly: false,
      input: z.object({
        appId,
        commands: z
          .array(
            z.object({
              label: z.string().min(1).max(60).describe('What the list calls it, e.g. "Tests"'),
              command: line,
              folder,
              mode: CommandModeSchema,
              timeoutMinutes: z.number().int().min(1).max(30).default(10),
              env: CommandEnvSchema.default({}),
            }),
          )
          .max(12)
          .default([]),
        testCommand: z
          .object({
            command: line,
            folder,
            timeoutMinutes: z.number().int().min(1).max(30).default(10),
          })
          .optional(),
        builds: z
          .array(
            z.object({
              store: z.enum(['app_store', 'google_play']),
              command: line,
              folder,
              timeoutMinutes: z.number().int().min(1).max(90).default(45),
              artifact: RepoPathSchema.describe('The .ipa/.aab, or the folder it lands in'),
              copyFiles: z
                .array(RepoPathSchema)
                .max(10)
                .default([])
                .describe('Git-ignored files the build needs, e.g. android/key.properties'),
            }),
          )
          .max(2)
          .default([]),
        goal: z.string().max(200).optional(),
      }),
      run: async ({ appId: id, commands, testCommand, builds, goal }) => {
        const app = await appOf(id);
        const drafts: AppCommandDraft[] = commands.map((c) => ({
          ...spec(TestCommandSchema, {
            argv: splitCommand(c.command),
            cwd: clean(c.folder),
            timeoutMinutes: c.timeoutMinutes,
          }),
          label: c.label.trim(),
          mode: c.mode,
          env: c.env,
        }));
        const test = testCommand
          ? spec(TestCommandSchema, {
              argv: splitCommand(testCommand.command),
              cwd: clean(testCommand.folder),
              timeoutMinutes: testCommand.timeoutMinutes,
            })
          : undefined;
        const releaseBuilds = Object.fromEntries(
          builds.map((b) => [
            b.store,
            {
              ...spec(TestCommandSchema.pick({ argv: true, cwd: true }), {
                argv: splitCommand(b.command),
                cwd: clean(b.folder),
              }),
              timeoutMinutes: b.timeoutMinutes,
              artifact: b.artifact,
              copyFiles: b.copyFiles,
            },
          ]),
        );
        const [listed, nowTest, nowBuilds] = await Promise.all([
          deps
            .worker('commands.listed', { appId: id })
            .then((r) => z.array(AppCommandSchema).parse(r)),
          deps
            .worker('apps.testCommand', { appId: id })
            .then((r) => contract['apps.testCommand'].output.parse(r).testCommand),
          deps
            .worker('apps.releaseBuilds', { appId: id })
            .then((r) => contract['apps.releaseBuilds'].output.parse(r).builds),
        ]);
        const plan = await deps.createPlan(
          buildCommandSetupPlan({
            appId: id,
            appName: app.name,
            existing: { commands: listed, testCommand: nowTest, releaseBuilds: nowBuilds },
            commands: drafts,
            testCommand: test,
            releaseBuilds,
            goal,
          }),
        );
        const n = plan.steps.filter((s) => s.change !== 'unchanged').length;
        return deps.interactions.reviewPlan(
          plan,
          app.name,
          `${n} setting${n === 1 ? '' : 's'} to review`,
        );
      },
    }),
    defineTool({
      name: 'propose_command_changes',
      title: 'Drafting a branch with the changes',
      description:
        'After run_command with keepChanges reported changed files: propose committing exactly those changes on a new branch (daybreak/<branchName>) from the commit it ran on. The user reviews the plan; the branch is made in Daybreak’s own worktree, never the user’s checkout, and is never pushed. Say which command made the changes and why they help.',
      readOnly: false,
      input: z.object({
        appId,
        runId: z.string().min(1).max(64).describe('The runId run_command returned'),
        branchName: z
          .string()
          .min(1)
          .max(40)
          .describe('Short, lowercase, e.g. "format-code"; daybreak/ is added'),
        message: z.string().min(1).max(500).describe('The commit message'),
        reason: z.string().min(1).max(300).describe('One sentence the user sees'),
      }),
      run: async ({ appId: id, runId, branchName, message, reason }) => {
        const app = await appOf(id);
        const changes = z
          .object({
            argv: z.array(z.string()),
            baseSha: z.string(),
            files: z.array(z.string()),
            patch: z.string(),
          })
          .nullable()
          .parse(await deps.worker('commands.changes', { appId: id, runId }));
        if (!changes)
          throw appError(
            'NOT_FOUND',
            'Daybreak has no changes kept for that run. Run the command again with keepChanges.',
          );
        if (changes.patch.length > 2 * 1024 * 1024)
          throw appError(
            'INVALID_INPUT',
            `The command changed ${changes.files.length} files, too much to review as one plan. Run it on a smaller folder.`,
          );
        const plan = await deps.createPlan(
          buildChangesPlan({
            appId: id,
            appName: app.name,
            argv: changes.argv,
            baseSha: changes.baseSha,
            files: changes.files,
            patch: changes.patch,
            branchName,
            message,
            reason,
          }),
        );
        return deps.interactions.reviewPlan(
          plan,
          app.name,
          `${changes.files.length} changed file${changes.files.length === 1 ? '' : 's'} to review`,
        );
      },
    }),
  ];
}
