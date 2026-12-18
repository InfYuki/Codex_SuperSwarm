// Two independent stdio servers share only a disposable profile. No model turns.
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, realpathSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';
import { fileURLToPath } from 'node:url';
import { isolatedEnv, openAppServer } from './probe.mjs';

const root = fileURLToPath(new URL('../', import.meta.url));
const marketplacePath = join(root, '.agents', 'plugins', 'marketplace.json');
const parent = realpathSync(tmpdir());
const home = mkdtempSync(join(parent, 'stellaris-refresh-'));
const config = join(home, 'config.toml');
const server = 'stellaris';
const tools = ['stellaris_board', 'stellaris_post', 'stellaris_read', 'stellaris_start'];
const open = () => openAppServer({
  cwd: home, env: isolatedEnv(home), inheritEnv: false, timeoutMs: 30_000,
  extraArgs: ['-c', 'analytics.enabled=false', '-c', 'check_for_update_on_startup=false',
    '-c', 'cli_auth_credentials_store="file"'],
});

async function installSeparately() {
  const installer = await open();
  try {
    await installer.request('marketplace/add', { source: root });
    await installer.request('plugin/install', { marketplacePath, pluginName: 'stellaris' });
  } finally {
    await installer.close();
  }
}

let host;
try {
  host = await open();
  const { request } = host;
  async function startThread() {
    const { thread } = await request('thread/start', {
      cwd: home, ephemeral: true, approvalPolicy: 'never', sandbox: 'read-only',
    });
    return thread.id;
  }

  async function inventory(threadId) {
    // An unfiltered list can show a newly installed server missing from this thread.
    const { data } = await request('mcpServerStatus/list', { threadId, serverName: server });
    return data.find(s => s.name === server)?.tools ?? {};
  }

  async function verify(threadId) {
    let available = await inventory(threadId);
    for (let i = 0; !available.stellaris_board && i < 30; i++) {
      await delay(100);
      available = await inventory(threadId);
    }
    assert.deepEqual(Object.keys(available).sort(), tools);
    const meta = available.stellaris_board._meta;
    assert.ok(meta['openai/ui'].entrypoints.some(entry => entry.type === 'thread'));
    const board = await request('mcpServer/tool/call', {
      threadId, server, tool: 'stellaris_board', arguments: {},
    });
    assert.ok(!board.isError && board.structuredContent?.demo === true);
    const { contents } = await request('mcpServer/resource/read', {
      threadId, server, uri: meta.ui.resourceUri,
    });
    assert.equal(contents[0].mimeType, 'text/html;profile=mcp-app');
    assert.ok(contents[0].text.includes('ui/initialize'));
  }

  const existing = await startThread();
  assert.deepEqual(await inventory(existing), {});
  await installSeparately();
  const installedConfig = readFileSync(config);
  const fresh = await startThread();
  assert.notEqual(fresh, existing);
  await verify(fresh);
  const beforeReload = Object.keys(await inventory(existing)).length;
  if (beforeReload) await verify(existing);

  await request('config/batchWrite', { edits: [], reloadUserConfig: true });
  await verify(existing);
  assert.ok(readFileSync(config).equals(installedConfig), 'Reload changed config.toml');
  console.log('PASS', host.codexVersion, 'external install, new thread 4 tools,',
    `existing thread 0 → ${beforeReload} before reload → 4 after reload,`,
    'stellaris_board + HTML resource on both threads, config unchanged');
} finally {
  await host?.close();
  assert.equal(dirname(home), parent);
  assert.equal(realpathSync(home), home);
  rmSync(home, { recursive: true, force: true, maxRetries: 5 });
}
