import { afterEach, expect, it } from 'vitest';
import { z } from 'zod';
import { defineTool, startMcpServer, type McpServerHandle } from '@daybreak/agent';
import { AskUserInputSchema, type AppEvent } from '@daybreak/contracts';
import { makeAgentInteractions } from './agent-interactions';

let server: McpServerHandle | null = null;
afterEach(async () => {
  await server?.close();
  server = null;
});

it('holds an MCP tool call until the matching UI answer, then returns the answer to the agent', async () => {
  let publish: (event: AppEvent) => void = () => undefined;
  const requested = new Promise<AppEvent>((resolve) => {
    publish = resolve;
  });
  const broker = makeAgentInteractions({
    broadcast: (e) => {
      if (e.type === 'agent.question') publish(e);
    },
    getPlan: async () => null,
  });
  broker.begin('turn');
  server = await startMcpServer({
    name: 'test',
    version: '1',
    tools: [
      defineTool({
        name: 'ask_user',
        title: 'Ask',
        description: 'Ask',
        readOnly: true,
        input: AskUserInputSchema,
        run: (input) => broker.ask(input),
      }),
    ],
  });
  const pending = fetch(server.url, {
    method: 'POST',
    headers: { 'content-type': 'application/json', Authorization: `Bearer ${server.token}` },
    body: JSON.stringify({
      jsonrpc: '2.0',
      id: 1,
      method: 'tools/call',
      params: { name: 'ask_user', arguments: { questions: [{ question: 'What price?' }] } },
    }),
  }).then((r) => r.json());
  const event = await requested;
  if (event.type !== 'agent.question') throw new Error('Wrong event');
  broker.answer({
    requestId: event.request.requestId,
    turnId: 'turn',
    answers: [{ picked: [], custom: '$4.99' }],
    cancelled: false,
  });
  const result = z
    .object({
      result: z.object({ isError: z.boolean(), content: z.array(z.object({ text: z.string() })) }),
    })
    .parse(await pending);
  expect(result.result.isError).toBe(false);
  expect(result.result.content[0]?.text).toContain('$4.99');
  expect(result.result.content[0]?.text).toContain('answered');
});
