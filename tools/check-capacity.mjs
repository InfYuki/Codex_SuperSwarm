// Exercise the real v2 scheduler with fixed, local Responses. No account or model calls.
// Only this disposable App Server sees the two-child limit. Never attach to the desktop.
import { createServer } from 'node:http';
import { randomUUID } from 'node:crypto';
import { mkdtempSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { isolatedEnv, openAppServer } from './probe.mjs';

class CheckError extends Error {}
function check(condition, message) {
  if (!condition) throw new CheckError(message);
}

const marker = randomUUID();
const finished = Promise.withResolvers();
const started = [], completed = [], held = [];
const active = new Set(), unloaded = new Set(), interacted = new Set();
let rpc, root, deadline, step = 0, sequence = 0;
let change = Promise.withResolvers();
function notify() {
  change.resolve();
  change = Promise.withResolvers();
}
async function until(ready) {
  while (!ready()) await change.promise;
}

function observe({ method, params: p }) {
  if (!root) return;
  if (method === 'turn/completed' && p.threadId === root) finished.resolve(p.turn.status);
  if (method === 'thread/status/changed') {
    if (p.status.type === 'active') active.add(p.threadId);
    else active.delete(p.threadId);
    if (p.status.type === 'notLoaded') unloaded.add(p.threadId);
  }
  if (method === 'item/completed' && p.threadId === root && p.item.type === 'subAgentActivity') {
    const { kind, agentThreadId } = p.item;
    if (kind === 'started') started.push(agentThreadId);
    if (kind === 'completed') completed.push(agentThreadId);
    if (kind === 'interacted') interacted.add(agentThreadId);
  }
  notify();
}

function reply(res, name, args) {
  const n = ++sequence;
  const item = name
    ? { type: 'function_call', namespace: 'collaboration', name, arguments: JSON.stringify(args),
        call_id: 'call_' + n, id: 'fc_' + n }
    : { type: 'message', role: 'assistant', id: 'msg_' + n, content: [{ type: 'output_text', text: 'ok' }] };
  res.writeHead(200, { 'Content-Type': 'text/event-stream', 'Cache-Control': 'no-store' });
  const event = data => res.write('event: ' + data.type + '\ndata: ' + JSON.stringify(data) + '\n\n');
  const response = { id: 'resp_' + n, object: 'response' };
  event({ type: 'response.created', response: { ...response, status: 'in_progress' } });
  if (!name) event({ type: 'response.output_item.added', output_index: 0, item: { ...item, content: [] } });
  event({ type: 'response.output_item.done', output_index: 0, item });
  event({ type: 'response.completed', response: { ...response, status: 'completed', output: [] } });
  res.end();
}

// Native tool failures can be plain text. Never include their payloads in errors.
function toolResult(output) {
  try { return JSON.parse(output); } catch { return null; }
}

function dispatched(output, name) {
  check(toolResult(output)?.task_name === '/root/' + name,
    'Native dispatch of ' + name + ' failed. Check v2 scheduling and the child thread limit.');
}

function roster(output, names, running) {
  const agents = toolResult(output)?.agents;
  check(agents?.length === 3 && names.every(name => agents.some(a =>
    a.agent_name === '/root/' + name && (running ? a.agent_status === 'running' : a.agent_status?.completed === 'ok'))),
    'Unexpected live roster or child status.');
}

async function coordinate(res, body) {
  const output = body.input.findLast(i => i.type === 'function_call_output')?.output;
  const spawn = name => reply(res, 'spawn_agent', { task_name: name, message: 'Reply ok.', fork_turns: 'none' });
  const [a, b] = started;
  switch (++step) {
    case 1: {
      const tools = body.tools?.find(t => t.name === 'collaboration')?.tools ?? [];
      check(['spawn_agent', 'list_agents', 'followup_task'].every(name => tools.some(t => t.name === name)),
        'Codex does not expose the required v2 collaboration tools.');
      return spawn('a');
    }
    case 2:
      dispatched(output, 'a');
      await until(() => held.length === 1 && active.has(started[0]));
      return spawn('b');
    case 3:
      dispatched(output, 'b');
      await until(() => held.length === 2 && active.has(started[1]));
      return spawn('overflow');
    case 4:
      check(/agent thread limit reached/i.test(output) && started.length === 2 && active.has(a) && active.has(b),
        'A third child was not rejected at the configured active limit.');
      for (const child of held.splice(0)) reply(child);
      await until(() => completed.includes(a) && completed.includes(b));
      return reply(res, 'list_agents', {});
    case 5:
      roster(output, ['a', 'b'], false);
      // Keep A active so B is the only completed child eligible for automatic eviction.
      return reply(res, 'followup_task', { target: 'a', message: 'Reply ok again.' });
    case 6:
      await until(() => interacted.has(a) && active.has(a) && held.length === 1);
      return spawn('d');
    case 7:
      dispatched(output, 'd');
      await until(() => unloaded.has(b) && active.has(started[2]) && held.length === 2);
      return reply(res, 'list_agents', {});
    case 8:
      roster(output, ['a', 'd'], true);
      for (const child of held.splice(0)) reply(child);
      await until(() => completed.filter(id => id === a).length === 2 && completed.includes(started[2]));
      return reply(res);
    default:
      throw new CheckError('Unexpected extra scheduler turn.');
  }
}

async function respond(req, res) {
  if (req.method !== 'POST' || req.url !== '/' + marker + '/v1/responses') {
    res.writeHead(404).end();
    return;
  }
  let raw = '';
  for await (const chunk of req.setEncoding('utf8')) {
    raw += chunk;
    check(raw.length <= 4_000_000, 'Unexpectedly large fixture request.');
  }
  const body = JSON.parse(raw);
  if (JSON.stringify(body.input).includes(marker)) return coordinate(res, body);
  // Hold both child requests open until the parent has observed the scheduling decision.
  held.push(res);
  notify();
}

const local = createServer((req, res) => {
  respond(req, res).catch(error => {
    finished.resolve(error instanceof CheckError ? error.message : 'Unexpected local Responses payload.');
    res.destroy();
  });
});
const parent = realpathSync(tmpdir());
const home = mkdtempSync(join(parent, 'stellaris-capacity-'));
try {
  await new Promise((ready, fail) => local.once('error', fail).listen(0, '127.0.0.1', ready));
  writeFileSync(join(home, 'config.toml'), [
    'model = "gpt-5.4"', 'model_provider = "local_fixture"', 'cli_auth_credentials_store = "file"',
    'check_for_update_on_startup = false', '[analytics]', 'enabled = false',
    '[model_providers.local_fixture]', 'name = "Local fixture"',
    'base_url = "http://127.0.0.1:' + local.address().port + '/' + marker + '/v1"',
    'wire_api = "responses"', 'requires_openai_auth = false', 'request_max_retries = 0', 'stream_max_retries = 0',
    '[agents]', 'max_threads = 2', 'max_depth = 1',
    '[features]', 'shell_tool = false', 'multi_agent = true', 'multi_agent_v2 = true'
  ].join('\n') + '\n');
  rpc = await openAppServer({
    cwd: home, env: { ...isolatedEnv(home), NO_PROXY: '127.0.0.1' }, inheritEnv: false,
    experimentalApi: true, onNotification: observe, timeoutMs: 30000
  });
  const { thread } = await rpc.request('thread/start', {
    cwd: home, ephemeral: true, approvalPolicy: 'never', sandbox: 'read-only'
  });
  check(thread.modelProvider === 'local_fixture', 'Local fixture provider not selected. Turn cancelled.');
  root = thread.id;
  deadline = setTimeout(() => finished.resolve('Timed out waiting for native v2 scheduling.'), 30000);
  await rpc.request('turn/start', { threadId: root, input: [{ type: 'text', text: marker }] });
  const status = await Promise.race([finished.promise, rpc.closed.then(() => 'App Server disconnected.')]);
  check(status === 'completed' && step === 8, 'Native turn did not finish as expected. ' + status);
  const { data } = await rpc.request('thread/loaded/list');
  const [a, b, d] = started;
  check(started.length === 3 && new Set(started).size === 3 && data.includes(a) && data.includes(d) && !data.includes(b),
    'The loaded thread list does not confirm replacement of B.');
  console.log('PASS', rpc.codexVersion, 'native v2 with local responses: two active children, overflow rejected,',
    'both completed, A reused, B unloaded by host, D dispatched.');
} catch (error) {
  console.error('FAIL native capacity, step', step, error instanceof CheckError ? error.message :
    'Could not run the isolated v2 App Server check. Check your Codex installation and protocol version.');
  process.exitCode = 1;
} finally {
  clearTimeout(deadline);
  await rpc?.close();
  local.close();
  local.closeAllConnections();
  check(dirname(home) === parent && realpathSync(home) === home, 'Unexpected disposable profile path.');
  rmSync(home, { recursive: true, force: true, maxRetries: 5 });
}
