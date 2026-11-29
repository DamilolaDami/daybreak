import { afterEach, describe, expect, it } from 'vitest';
import { z } from 'zod';
import { defineTool, startMcpServer, type McpServerHandle } from './mcp-server';

let server: McpServerHandle | null = null;
afterEach(async () => {
  await server?.close();
  server = null;
});

const calls: unknown[] = [];
async function start() {
  server = await startMcpServer({
    name: 'daybreak',
    version: '0.0.0',
    onCall: (_t, input) => calls.push(input),
    tools: [
      defineTool({
        name: 'echo',
        title: 'Echo',
        description: 'Echo a word',
        readOnly: true,
        input: z.object({ word: z.string().min(1) }),
        run: async ({ word }) => ({ said: word }),
      }),
      defineTool({
        name: 'boom',
        title: 'Boom',
        description: 'Always fails',
        readOnly: true,
        input: z.object({}),
        run: async () => {
          throw new Error('secret internals sk-123');
        },
      }),
    ],
  });
  return server;
}

interface Reply {
  result: { isError: boolean; content: { text: string }[]; tools: unknown[]; [k: string]: unknown };
  error: { code: number };
}
const json = async (r: Promise<Response>) => (await (await r).json()) as Reply;

const rpc = (s: McpServerHandle, body: unknown, auth = `Bearer ${s.token}`) =>
  fetch(s.url, {
    method: 'POST',
    headers: { authorization: auth, 'content-type': 'application/json' },
    body: JSON.stringify(body),
  });

describe('MCP server', () => {
  it('rejects requests without the token', async () => {
    const s = await start();
    expect((await rpc(s, { jsonrpc: '2.0', id: 1, method: 'ping' }, 'Bearer nope')).status).toBe(
      401,
    );
    expect((await rpc(s, { jsonrpc: '2.0', id: 1, method: 'ping' }, '')).status).toBe(401);
  });

  it('rejects a non-loopback Host header (DNS rebinding)', async () => {
    const s = await start();
    const { request } = await import('node:http');
    const status = await new Promise<number>((resolve) => {
      const u = new URL(s.url);
      const r = request(
        {
          host: '127.0.0.1',
          port: u.port,
          path: '/mcp',
          method: 'POST',
          headers: { host: 'evil.example', authorization: `Bearer ${s.token}` },
        },
        (res) => resolve(res.statusCode ?? 0),
      );
      r.end('{}');
    });
    expect(status).toBe(403);
  });

  it('initializes, lists tools with JSON schemas, and calls them', async () => {
    const s = await start();
    const init = await json(
      rpc(s, {
        jsonrpc: '2.0',
        id: 1,
        method: 'initialize',
        params: { protocolVersion: '2025-06-18' },
      }),
    );
    expect(init.result).toMatchObject({
      protocolVersion: '2025-06-18',
      serverInfo: { name: 'daybreak' },
    });

    expect((await rpc(s, { jsonrpc: '2.0', method: 'notifications/initialized' })).status).toBe(
      202,
    );

    const list = await json(rpc(s, { jsonrpc: '2.0', id: 2, method: 'tools/list' }));
    expect(list.result.tools[0]).toMatchObject({
      name: 'echo',
      inputSchema: { type: 'object', properties: { word: { type: 'string' } }, required: ['word'] },
      annotations: { readOnlyHint: true },
    });

    const ok = await json(
      rpc(s, {
        jsonrpc: '2.0',
        id: 3,
        method: 'tools/call',
        params: { name: 'echo', arguments: { word: 'hi' } },
      }),
    );
    expect(ok.result.isError).toBe(false);
    expect(JSON.parse(ok.result.content[0]?.text ?? '')).toEqual({ said: 'hi' });
  });

  it('reports bad input and tool failures as tool errors, without leaking internals', async () => {
    const s = await start();
    const bad = await json(
      rpc(s, {
        jsonrpc: '2.0',
        id: 4,
        method: 'tools/call',
        params: { name: 'echo', arguments: {} },
      }),
    );
    expect(bad.result.isError).toBe(true);
    const boom = await json(
      rpc(s, {
        jsonrpc: '2.0',
        id: 5,
        method: 'tools/call',
        params: { name: 'boom', arguments: {} },
      }),
    );
    expect(boom.result.isError).toBe(true);
    expect(boom.result.content[0]?.text).not.toContain('sk-123');
    const unknown = await json(
      rpc(s, { jsonrpc: '2.0', id: 6, method: 'tools/call', params: { name: 'nope' } }),
    );
    expect(unknown.error.code).toBe(-32602);
  });
});
