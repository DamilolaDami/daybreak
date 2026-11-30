import { describe, expect, it } from 'vitest';
import { candidateDirs } from './which';
import { claudeArgs, parseClaudeAuth, parseCodexLogin } from './local-cli';

describe('candidateDirs', () => {
  it('orders inherited PATH, known dirs, nvm newest first, then the login shell', () => {
    const dirs = candidateDirs({
      home: '/Users/me',
      inherited: '/usr/bin:/bin',
      fromShell: '/custom/bin:/usr/bin',
      listDir: () => ['v20.1.0', 'v22.12.0', 'v9.0.0'],
    });
    expect(dirs.slice(0, 2)).toEqual(['/usr/bin', '/bin']);
    expect(dirs).toContain('/Users/me/.claude/local');
    const nvm = dirs.filter((d) => d.includes('.nvm'));
    expect(nvm).toEqual([
      '/Users/me/.nvm/versions/node/v22.12.0/bin',
      '/Users/me/.nvm/versions/node/v20.1.0/bin',
      '/Users/me/.nvm/versions/node/v9.0.0/bin',
    ]);
    expect(dirs.at(-1)).toBe('/custom/bin');
    expect(new Set(dirs).size).toBe(dirs.length);
  });
});

describe('local CLI parsing', () => {
  it('reads claude auth status JSON', () => {
    expect(parseClaudeAuth('{"loggedIn":true,"authMethod":"claude.ai"}')).toEqual({
      signedIn: true,
      billing: 'subscription',
    });
    expect(parseClaudeAuth('{"loggedIn":true,"authMethod":"api_key"}').billing).toBe('api');
    expect(parseClaudeAuth('not json').signedIn).toBeNull();
  });

  it('reads codex login status text', () => {
    expect(parseCodexLogin('Logged in using ChatGPT')).toEqual({
      signedIn: true,
      billing: 'subscription',
    });
    expect(parseCodexLogin('Not logged in').signedIn).toBe(false);
  });

  it('runs claude read-only over stream-json', () => {
    const args = claudeArgs({ model: 'sonnet' });
    expect(args).toContain('stream-json');
    expect(args.join(' ')).toMatch(/--disallowedTools \S*Bash\S*Edit/);
    expect(args.join(' ')).not.toMatch(/bypassPermissions|dangerously/);
  });
});

describe('local chat', () => {
  const mcp = { url: 'http://127.0.0.1:5555/mcp', token: 'tok' };

  it('runs claude with no built-in tools, no user settings, only Daybreak MCP', async () => {
    const { claudeChatArgs } = await import('./local-chat');
    const first = claudeChatArgs({ system: 'Be brief', sessionId: null, mcp });
    expect(first).toEqual(
      expect.arrayContaining(['--tools', '', '--setting-sources', '', '--strict-mcp-config']),
    );
    expect(first[first.indexOf('--allowedTools') + 1]).toBe('mcp__daybreak');
    const cfg = JSON.parse(first[first.indexOf('--mcp-config') + 1] ?? '{}');
    expect(cfg.mcpServers.daybreak).toEqual({
      type: 'http',
      url: mcp.url,
      headers: { Authorization: 'Bearer tok' },
    });
    expect(first).toContain('--append-system-prompt');
    const next = claudeChatArgs({ system: 'Be brief', sessionId: 's1', mcp: null });
    expect(next).toEqual(expect.arrayContaining(['--resume', 's1']));
    expect(next).not.toContain('--mcp-config');
  });

  it('runs codex read-only and keeps the MCP token out of argv', async () => {
    const { codexChatArgs, CODEX_TOKEN_ENV } = await import('./local-chat');
    const args = codexChatArgs({ system: 'S', prompt: 'hi', sessionId: 't1', cwd: '/tmp/x', mcp });
    expect(args.slice(0, 7)).toEqual([
      'exec',
      '--json',
      '--sandbox',
      'read-only',
      '--skip-git-repo-check',
      '-C',
      '/tmp/x',
    ]);
    expect(args).toContain(`mcp_servers.daybreak.bearer_token_env_var="${CODEX_TOKEN_ENV}"`);
    expect(args).toContain('mcp_servers.daybreak.default_tools_approval_mode="approve"');
    expect(args.join(' ')).not.toContain('tok"');
    expect(args.slice(-3)).toEqual(['resume', 't1', 'hi']);
  });

  it('streams Claude text deltas and tool calls in order', async () => {
    const { claudeStreamParser } = await import('./local-chat');
    const events: unknown[] = [];
    const p = claudeStreamParser((e) => events.push(e));
    const lines = [
      { type: 'system', subtype: 'init', session_id: 's9' },
      {
        type: 'stream_event',
        event: { type: 'content_block_delta', delta: { type: 'text_delta', text: 'Let me ' } },
      },
      {
        type: 'stream_event',
        event: { type: 'content_block_delta', delta: { type: 'text_delta', text: 'check.' } },
      },
      {
        type: 'assistant',
        message: {
          content: [
            { type: 'text', text: 'Let me check.' },
            { type: 'tool_use', id: 't1', name: 'mcp__daybreak__list_apps', input: {} },
          ],
        },
      },
      {
        type: 'user',
        message: {
          content: [
            { type: 'tool_result', tool_use_id: 't1', content: [{ type: 'text', text: '[]' }] },
          ],
        },
      },
      {
        type: 'stream_event',
        event: { type: 'content_block_delta', delta: { type: 'text_delta', text: 'No apps.' } },
      },
      {
        type: 'result',
        subtype: 'success',
        is_error: false,
        result: 'No apps.',
        session_id: 's9',
        usage: { input_tokens: 3, output_tokens: 4 },
      },
    ];
    for (const l of lines) p.line(JSON.stringify(l));
    expect(events).toEqual([
      { type: 'text', delta: 'Let me ', block: false },
      { type: 'text', delta: 'check.', block: false },
      { type: 'tool', id: 't1', name: 'list_apps', status: 'running', input: {} },
      { type: 'tool', id: 't1', name: '', status: 'done', output: '[]' },
      { type: 'text', delta: 'No apps.', block: true },
    ]);
    expect(p.finish()).toEqual({
      text: 'No apps.',
      sessionId: 's9',
      usage: { inputTokens: 3, outputTokens: 4 },
    });
  });

  it('streams Codex messages and MCP tool calls, and surfaces failures', async () => {
    const { codexStreamParser } = await import('./local-chat');
    const events: unknown[] = [];
    const p = codexStreamParser((e) => events.push(e));
    const lines = [
      { type: 'thread.started', thread_id: 't9' },
      { type: 'item.completed', item: { id: 'i0', type: 'agent_message', text: 'Checking.' } },
      {
        type: 'item.started',
        item: {
          id: 'i1',
          type: 'mcp_tool_call',
          server: 'daybreak',
          tool: 'list_apps',
          arguments: {},
          status: 'in_progress',
        },
      },
      {
        type: 'item.completed',
        item: {
          id: 'i1',
          type: 'mcp_tool_call',
          tool: 'list_apps',
          arguments: {},
          result: { content: [{ type: 'text', text: '[]' }] },
          error: null,
          status: 'completed',
        },
      },
      { type: 'item.completed', item: { id: 'i2', type: 'agent_message', text: 'None.' } },
      { type: 'turn.completed', usage: { input_tokens: 10, output_tokens: 1 } },
    ];
    for (const l of lines) p.line(JSON.stringify(l));
    expect(
      events.map(
        (e) => (e as { type: string; status?: string }).status ?? (e as { type: string }).type,
      ),
    ).toEqual(['text', 'running', 'done', 'text']);
    expect(p.finish()).toEqual({
      text: 'Checking.\n\nNone.',
      sessionId: 't9',
      usage: { inputTokens: 10, outputTokens: 1 },
    });

    const failed = codexStreamParser(() => undefined);
    failed.line(JSON.stringify({ type: 'turn.failed', error: { message: 'Rate limited' } }));
    expect(() => failed.finish()).toThrow('Rate limited');
  });
});

describe('versions', () => {
  it('parses and orders CLI versions', async () => {
    const { compareVersions, parseVersion } = await import('./which');
    expect(parseVersion('2.1.310 (Claude Code)')).toBe('2.1.310');
    expect(parseVersion('codex-cli 0.165.0-alpha.1.2')).toBe('0.165.0-alpha.1.2');
    expect(parseVersion('nope')).toBeNull();
    expect(compareVersions('2.1.310', '1.0.62')).toBeGreaterThan(0);
    expect(compareVersions('1.10.0', '1.9.9')).toBeGreaterThan(0);
    expect(compareVersions('0.165.0-alpha.1', '0.165.0')).toBe(0);
  });
});

it('passes each Codex MCP timeout as a config override, never a positional argument', async () => {
  const { codexChatArgs } = await import('./local-chat');
  for (const sessionId of [null, 'session']) {
    const args = codexChatArgs({
      system: 'System',
      sessionId,
      prompt: 'Prompt',
      cwd: '/tmp',
      mcp: { url: 'http://127.0.0.1:1234/mcp', token: 'secret' },
    });
    const i = args.indexOf('mcp_servers.daybreak.tool_timeout_sec=1800');
    expect(i).toBeGreaterThan(0);
    expect(args[i - 1]).toBe('-c');
    expect(args.join(' ')).not.toContain('secret');
  }
});

it('isolates structured review work from user MCP servers and rules', async () => {
  const { claudeChatArgs, codexChatArgs } = await import('./local-chat');
  const request = {
    system: 'JSON only',
    sessionId: null,
    prompt: 'Review data',
    cwd: '/tmp',
    isolated: true,
  };
  const claude = claudeChatArgs(request);
  const i = claude.indexOf('--mcp-config');
  expect(JSON.parse(claude[i + 1] ?? '{}')).toEqual({ mcpServers: {} });
  expect(claude[claude.indexOf('--tools') + 1]).toBe('');
  const codex = codexChatArgs(request);
  expect(codex).toContain('--ignore-user-config');
  expect(codex).toContain('--ignore-rules');
  expect(codex[codex.indexOf('--sandbox') + 1]).toBe('read-only');
});

it('passes selected models only to new CLI sessions', async () => {
  const { claudeChatArgs, codexChatArgs } = await import('./local-chat');
  const input = {
    system: 'system',
    sessionId: null,
    prompt: 'hi',
    cwd: '/empty',
    model: 'chosen-model',
  };
  expect(claudeChatArgs(input)).toContain('--model');
  expect(claudeChatArgs(input)).toContain('chosen-model');
  expect(codexChatArgs(input)).toContain('chosen-model');
  expect(claudeChatArgs({ ...input, sessionId: 'resume' })).not.toContain('--model');
  expect(codexChatArgs({ ...input, sessionId: 'resume' })).not.toContain('--model');
});
