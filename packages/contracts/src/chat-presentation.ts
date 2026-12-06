import { z } from 'zod';

const Label = z.string().trim().min(1).max(120);
const Text = z.string().max(6000);
const Integer = z.number().int().safe();
const Id = z.string().regex(/^[a-zA-Z0-9_-]{1,64}$/);
export const ChatTabSchema = z.enum([
  'overview',
  'builds',
  'sales',
  'impact',
  'reviews',
  'subscriptions',
]);
const ActionBase = {
  label: z.string().trim().min(1).max(60),
  hint: z.string().max(160).optional(),
};
/** These actions only navigate or start another normal agent turn. Never apply writes. */
export const ChatActionSchema = z.discriminatedUnion('kind', [
  z
    .object({
      ...ActionBase,
      kind: z.literal('open_app'),
      appId: z.string().uuid(),
      tab: ChatTabSchema,
    })
    .strict(),
  z.object({ ...ActionBase, kind: z.literal('open_plan'), planId: z.string().uuid() }).strict(),
  z
    .object({
      ...ActionBase,
      kind: z.literal('open_settings'),
      section: z.enum(['general', 'appearance', 'agents', 'keys', 'apps', 'budget', 'about']),
    })
    .strict(),
  z
    .object({ ...ActionBase, kind: z.literal('navigate'), view: z.enum(['brief', 'reviews']) })
    .strict(),
  z
    .object({
      ...ActionBase,
      kind: z.literal('ask_agent'),
      prompt: z.string().trim().min(1).max(2000),
      appId: z.string().uuid().optional(),
    })
    .strict(),
]);
export type ChatAction = z.infer<typeof ChatActionSchema>;
export const ChatFormatSchema = z.discriminatedUnion('kind', [
  z.object({ kind: z.literal('count') }).strict(),
  /** Percent values are integer basis points: 10,000 = 100%. */
  z.object({ kind: z.literal('percent') }).strict(),
  /** Monetary values are integer micros, one currency per block. */
  z.object({ kind: z.literal('money'), currency: z.string().regex(/^[A-Z]{3}$/) }).strict(),
]);
export type ChatFormat = z.infer<typeof ChatFormatSchema>;
export const ChatChartSchema = z
  .object({
    kind: z.literal('chart'),
    title: Label,
    style: z.enum(['line', 'bar']),
    format: ChatFormatSchema,
    source: z.string().trim().min(1).max(300),
    labels: z.array(z.string().min(1).max(48)).min(2).max(40),
    series: z
      .array(
        z
          .object({
            name: z.string().min(1).max(60),
            values: z.array(Integer.nullable()).min(2).max(40),
          })
          .strict(),
      )
      .min(1)
      .max(3),
  })
  .strict()
  .superRefine((chart, context) => {
    if (new Set(chart.labels).size !== chart.labels.length)
      context.addIssue({ code: 'custom', message: 'Chart labels must be unique' });
    if (new Set(chart.series.map((series) => series.name)).size !== chart.series.length)
      context.addIssue({ code: 'custom', message: 'Series names must be unique' });
    if (chart.series.some((series) => series.values.length !== chart.labels.length))
      context.addIssue({
        code: 'custom',
        message: 'Each series needs one value or null for each label',
      });
  });
export type ChatChart = z.infer<typeof ChatChartSchema>;
export const ChatBlockSchema = z.discriminatedUnion('kind', [
  z.object({ kind: z.literal('markdown'), text: Text }).strict(),
  z
    .object({
      kind: z.literal('callout'),
      tone: z.enum(['info', 'success', 'warning', 'danger']),
      title: Label,
      body: Text,
    })
    .strict(),
  z
    .object({
      kind: z.literal('metrics'),
      source: z.string().trim().min(1).max(300),
      items: z
        .array(
          z
            .object({
              label: Label,
              value: Integer.nullable(),
              format: ChatFormatSchema,
              note: z.string().max(180).optional(),
            })
            .strict(),
        )
        .min(1)
        .max(6),
    })
    .strict(),
  ChatChartSchema,
  z
    .object({
      kind: z.literal('table'),
      title: Label,
      columns: z.array(Label).min(1).max(6),
      rows: z.array(z.array(z.string().max(400)).max(6)).max(20),
      source: z.string().max(300).optional(),
    })
    .strict()
    .superRefine((table, context) => {
      if (table.rows.some((row) => row.length !== table.columns.length))
        context.addIssue({ code: 'custom', message: 'Each row must match the column count' });
    }),
  z
    .object({
      kind: z.literal('checklist'),
      title: Label,
      items: z
        .array(
          z
            .object({
              label: Label,
              status: z.enum(['done', 'pending', 'blocked']),
              detail: z.string().max(400).optional(),
            })
            .strict(),
        )
        .min(1)
        .max(12),
    })
    .strict(),
  z.object({ kind: z.literal('details'), title: Label, body: Text }).strict(),
  /** Text the user pastes somewhere Daybreak can't write to, with a Copy button. */
  z
    .object({
      kind: z.literal('copyable'),
      title: Label,
      text: z.string().trim().min(1).max(6000),
      hint: z.string().max(200).optional(),
    })
    .strict(),
]);
export type ChatBlock = z.infer<typeof ChatBlockSchema>;
export const ChatSourceSchema = z
  .object({
    label: Label,
    detail: z.string().max(300).optional(),
    url: z
      .url()
      .refine((value) => {
        const url = new URL(value);
        return url.protocol === 'https:' && !url.username && !url.password;
      }, 'Sources must use plain HTTPS URLs')
      .optional(),
  })
  .strict();
/** No markup, scripts, CSS, tool calls or unrecognized action types are accepted. */
export const ChatCardInputSchema = z
  .object({
    id: Id,
    title: Label,
    description: z.string().max(500).optional(),
    blocks: z.array(ChatBlockSchema).min(1).max(12),
    actions: z.array(ChatActionSchema).max(4).default([]),
    sources: z.array(ChatSourceSchema).max(6).default([]),
  })
  .strict();
export type ChatCardInput = z.infer<typeof ChatCardInputSchema>;
/** Provenance is assigned by main, not by the agent's presentation tool. */
export const ChatCardSchema = ChatCardInputSchema.extend({
  origin: z.enum(['agent', 'tool']).default('agent'),
  presentedAt: z.number().int().nonnegative().nullable().default(null),
});
export type ChatCard = z.infer<typeof ChatCardSchema>;
