import assert from 'node:assert/strict';
import { test } from 'node:test';
import { openAppServer, probe } from '../tools/probe.mjs';

// Actual pipes, with a child process that requires no installed Codex or account.
const command = source => [process.execPath, '--input-type=module', '--eval', source, '--'];
const server = handler => command(`
  import { createInterface } from 'node:readline';
  import assert from 'node:assert/strict';
  const send = message => console.log(JSON.stringify(message));
  let ready = false, first;
  for await (const line of createInterface({ input: process.stdin })) {
    const msg = JSON.parse(line);
    const { id, method, params } = msg;
    if (method === 'initialize') {
      assert.equal(id, 1);
      assert.equal(params.clientInfo.name, 'codex_superswarm');
      send({ id, result: { userAgent: 'codex/0.178.0-alpha.5 (private-host)', codexHome: 'PRIVATE' } });
    } else if (method === 'initialized') {
      assert.deepEqual(msg, { method: 'initialized' });
      ready = true;
    } else {
      assert.equal(ready, true);
      ${handler}
    }
  }
`);

test('probe only checks feature flags in an isolated profile and filters the result', async () => {
  const result = await probe({ command: server(`
    assert.equal(id, 2);
    assert.equal(method, 'experimentalFeature/list');
    assert.deepEqual(params, { limit: 512 });
    assert.equal(process.cwd(), process.env.CODEX_HOME);
    assert.equal(process.env.CODEX_SQLITE_HOME, process.env.CODEX_HOME);
    assert.equal(process.env.OPENAI_API_KEY, undefined);
    assert.equal(process.env.CODEX_THREAD_ID, undefined);
    console.error('PRIVATE');
    send({ method: 'notice', params: { text: 'PRIVATE' } });
    send({ id, result: { data: [
      { name: 'multi_agent', enabled: true, description: 'PRIVATE' },
      { name: 'multi_agent_v2', enabled: false },
      { name: 'plugins', enabled: 'PRIVATE' },
      { name: 'PRIVATE', enabled: true },
    ] } });
  `) });
  assert.deepEqual(result, {
    ok: true, transport: 'stdio', profile: 'isolated', codexVersion: '0.178.0-alpha.5',
    features: { multi_agent: true, multi_agent_v2: false, plugins: null, agent_message_board: null },
  });
});

test('server requests are rejected even when their ID matches a pending call', async t => {
  const notices = [];
  const rpc = await openAppServer({
    env: { SUPERSWARM_TEST: 'yes' },
    onNotification: msg => notices.push(msg),
    command: server(`
      assert.equal(process.env.SUPERSWARM_TEST, 'yes');
      if (method === 'one') {
        first = id;
        send({ id, method: 'item/commandExecution/requestApproval', params: {} });
      } else if (method === 'two') {
        send({ id, result: 2 });
      } else {
        assert.equal(id, first);
        assert.equal(msg.error.code, -32601);
        assert.equal('result' in msg, false);
        const line = JSON.stringify({ method: 'item/completed', params: { value: '分工' } });
        process.stdout.write(line.slice(0, 8));
        process.stdout.write(line.slice(8) + '\\r\\n');
        send({ id, result: 1 });
      }
    `),
  });
  t.after(() => rpc.close());
  assert.deepEqual(await Promise.all([rpc.request('one'), rpc.request('two')]), [1, 2]);
  assert.deepEqual(notices, [{ method: 'item/completed', params: { value: '分工' } }]);
  assert.equal(await rpc.close(), 0);
  await assert.rejects(rpc.request('after-close'), /closed/);
});

test('request timeouts discard late responses without affecting later calls', async t => {
  const rpc = await openAppServer({ command: server(`
    if (method === 'slow') first = id;
    if (method === 'next') {
      send({ id: first, result: 'stale' });
      send({ id, result: 'current' });
    }
  `) });
  t.after(() => rpc.close());
  await assert.rejects(rpc.request('slow', {}, 40), /timed out/);
  assert.equal(await rpc.request('next'), 'current');
});

test('a failing async notification handler closes the connection and rejects pending work', async t => {
  const rpc = await openAppServer({
    command: server("send({ method: 'item/started', params: {} })"),
    onNotification: async () => { throw new Error('PRIVATE'); },
  });
  t.after(() => rpc.close());
  await assert.rejects(rpc.request('waiting'), /notification handler failed/);
  assert.equal(await rpc.closed, 0);
});

test('RPC errors, malformed output and invalid results do not expose server text', async () => {
  for (const [reply, reason] of [
    ["send({ id, error: { code: -32601, message: 'PRIVATE' } })", /RPC error \(-32601\)/],
    ["console.log('PRIVATE')", /Cannot process/],
    ["send({ id, result: 'PRIVATE' })", /Invalid Codex feature list/],
  ]) {
    await assert.rejects(probe({ command: server(reply) }), error => {
      assert.doesNotMatch(error.message, /PRIVATE/);
      assert.match(error.message, reason);
      return true;
    });
  }
});

test('fails promptly on startup timeout, process exit or missing executable', async () => {
  await assert.rejects(openAppServer({
    command: command('process.stdin.resume()'), timeoutMs: 50,
  }), /timed out/);
  await assert.rejects(openAppServer({ command: command('process.exit(3)') }), /closed|pipe/);
  await assert.rejects(openAppServer({ command: ['missing-superswarm-cli-868f33'] }), /PATH/);
});
