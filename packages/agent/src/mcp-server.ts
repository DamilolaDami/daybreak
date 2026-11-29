import { randomBytes, timingSafeEqual } from 'node:crypto';
import { createServer, type IncomingMessage, type ServerResponse } from 'node:http';
import type { AddressInfo } from 'node:net';
import { z } from 'zod';
import { toAppError } from '@daybreak/core';

/**
 * A minimal Model Context Protocol server (Streamable HTTP, JSON responses)
 * that exposes Daybreak's tools to the user's own agent CLI.
 *
 * Safety: bound to 127.0.0.1 on a random port, every request needs a random
 * bearer token, the Host header must be loopback (blocks DNS rebinding), and
 * tool inputs are validated with Zod. Tools never write to stores: anything
 * that changes state comes back as a proposal the user confirms in the UI.
 */

export interface ToolDef<S extends z.ZodType = z.ZodType> {
  name: string;
  /** Short title for the chat card ("Looking up your App Store apps"). */
  title: string;
  description: string;
  input: S;
  /** Read-only tools are marked so clients can auto-approve them. */
  readOnly: boolean;
  run(input: z.output<S>): Promise<unknown>;
}

export const defineTool = <S extends z.ZodType>(t: ToolDef<S>): ToolDef => t as unknown as ToolDef;

export interface McpServerHandle {
  url: string;
  token: string;
  close(): Promise<void>;
}

const PROTOCOL_VERSIONS = ['2025-06-18', '2025-03-26', '2024-11-05'];
const MAX_BODY_BYTES = 256 * 1024;

const RpcRequest = z.object({
  jsonrpc: z.literal('2.0'),
  id: z.union([z.string(), z.number()]).optional(),
  method: z.string(),
  params: z.record(z.string(), z.unknown()).optional(),
});
type Rpc = z.infer<typeof RpcRequest>;

export async function startMcpServer(opts: {
  name: string;
  version: string;
  tools: ToolDef[];
  onCall?: (tool: string, input: unknown) => void;
}): Promise<McpServerHandle> {
  const token = randomBytes(32).toString('base64url');
  const expected = Buffer.from(`Bearer ${token}`);
  const byName = new Map(opts.tools.map((t) => [t.name, t]));

  const toolList = opts.tools.map((t) => ({
    name: t.name,
    title: t.title,
    description: t.description,
    inputSchema: z.toJSONSchema(t.input, { target: 'draft-7', io: 'input' }),
    annotations: { title: t.title, readOnlyHint: t.readOnly, openWorldHint: false },
  }));

  async function handle(msg: Rpc): Promise<unknown> {
    switch (msg.method) {
      case 'initialize': {
        const asked =
          typeof msg.params?.protocolVersion === 'string' ? msg.params.protocolVersion : '';
        return {
          protocolVersion: PROTOCOL_VERSIONS.includes(asked) ? asked : PROTOCOL_VERSIONS[0],
          capabilities: { tools: { listChanged: false } },
          serverInfo: { name: opts.name, version: opts.version },
          instructions:
            'Daybreak tools. Read tools are safe. propose_new_app only shows the user a card to confirm; it never creates anything by itself.',
        };
      }
      case 'ping':
        return {};
      case 'tools/list':
        return { tools: toolList };
      case 'tools/call': {
        const name = String(msg.params?.name ?? '');
        const tool = byName.get(name);
        if (!tool) throw new RpcError(-32602, `Unknown tool ${name}`);
        const parsed = tool.input.safeParse(msg.params?.arguments ?? {});
        if (!parsed.success) {
          return toolText(
            `Invalid input: ${parsed.error.issues.map((i) => `${i.path.join('.')}: ${i.message}`).join('; ')}`,
            true,
          );
        }
        opts.onCall?.(name, parsed.data);
        try {
          return toolText(JSON.stringify(await tool.run(parsed.data), null, 2), false);
        } catch (err) {
          return toolText(toAppError(err).message, true);
        }
      }
      default:
        throw new RpcError(-32601, `Method not found: ${msg.method}`);
    }
  }

  const server = createServer((req, res) => {
    void route(req, res).catch(() => send(res, 500, null));
  });

  async function route(req: IncomingMessage, res: ServerResponse) {
    const port = (server.address() as AddressInfo).port;
    const host = req.headers.host ?? '';
    if (host !== `127.0.0.1:${port}` && host !== `localhost:${port}`) return send(res, 403, null);
    const auth = Buffer.from(req.headers.authorization ?? '');
    if (auth.length !== expected.length || !timingSafeEqual(auth, expected))
      return send(res, 401, null);
    if (req.url?.split('?')[0] !== '/mcp') return send(res, 404, null);
    if (req.method === 'DELETE') return send(res, 204, null);
    if (req.method !== 'POST') return send(res, 405, null, { Allow: 'POST' });

    const body = await readBody(req);
    if (body === null) return send(res, 413, null);
    let json: unknown;
    try {
      json = JSON.parse(body);
    } catch {
      return send(res, 400, rpcError(null, -32700, 'Parse error'));
    }
    const batch = Array.isArray(json) ? json : [json];
    const replies: unknown[] = [];
    for (const raw of batch) {
      const msg = RpcRequest.safeParse(raw);
      if (!msg.success) {
        replies.push(rpcError(null, -32600, 'Invalid request'));
        continue;
      }
      if (msg.data.id === undefined) continue; // notification
      try {
        replies.push({ jsonrpc: '2.0', id: msg.data.id, result: await handle(msg.data) });
      } catch (err) {
        const e = err instanceof RpcError ? err : new RpcError(-32603, 'Internal error');
        replies.push(rpcError(msg.data.id, e.code, e.message));
      }
    }
    if (replies.length === 0) return send(res, 202, null);
    return send(res, 200, Array.isArray(json) ? replies : replies[0]);
  }

  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  const { port } = server.address() as AddressInfo;
  return {
    url: `http://127.0.0.1:${port}/mcp`,
    token,
    close: () => new Promise((resolve) => server.close(() => resolve())),
  };
}

class RpcError extends Error {
  constructor(
    readonly code: number,
    message: string,
  ) {
    super(message);
  }
}

const rpcError = (id: string | number | null | undefined, code: number, message: string) => ({
  jsonrpc: '2.0',
  id: id ?? null,
  error: { code, message },
});

const toolText = (text: string, isError: boolean) => ({
  content: [{ type: 'text', text }],
  isError,
});

function send(
  res: ServerResponse,
  status: number,
  body: unknown,
  headers: Record<string, string> = {},
) {
  res.writeHead(status, {
    ...(body === null ? {} : { 'content-type': 'application/json' }),
    'cache-control': 'no-store',
    ...headers,
  });
  res.end(body === null ? undefined : JSON.stringify(body));
}

function readBody(req: IncomingMessage): Promise<string | null> {
  return new Promise((resolve, reject) => {
    let size = 0;
    const chunks: Buffer[] = [];
    req.on('data', (c: Buffer) => {
      size += c.length;
      if (size > MAX_BODY_BYTES) {
        resolve(null);
        req.destroy();
      } else chunks.push(c);
    });
    req.on('end', () => resolve(Buffer.concat(chunks).toString('utf8')));
    req.on('error', reject);
  });
}
