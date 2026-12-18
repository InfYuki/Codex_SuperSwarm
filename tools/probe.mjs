import { spawn } from 'node:child_process';
import { existsSync, mkdtempSync, realpathSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { delimiter, dirname, isAbsolute, join, resolve } from 'node:path';
import { createInterface } from 'node:readline';
import { fileURLToPath } from 'node:url';
import pkg from '../package.json' with {type:'json'};

class ProbeError extends Error {}

// Prefer a native process so EOF and termination reach the actual server.
// Windows npm also distributes a .cmd shim. Run its JS entry without a shell.
function codexCommand() {
  if (process.platform !== 'win32') return ['codex'];
  const dirs = (process.env.PATH ?? '').split(delimiter).filter(isAbsolute);
  const native = dirs.map(dir => join(dir, 'codex.exe')).find(existsSync);
  if (native) return [native];
  const npm = dirs.map(dir => join(dir, 'node_modules/@openai/codex/bin/codex.js')).find(existsSync);
  if (npm) return [process.execPath, npm];
  throw new ProbeError('Codex CLI not found. Check PATH.');
}

// The caller owns this one stdio connection. No desktop session is attached.
export async function openAppServer({
  cwd, command = codexCommand(), extraArgs = [], env = {}, inheritEnv = true,
  experimentalApi = false, timeoutMs = 15_000, onNotification = () => {},
} = {}) {
  const [file, ...args] = command;
  const child = spawn(file, [...args, 'app-server', '--stdio', ...extraArgs], {
    cwd, env: inheritEnv ? { ...process.env, ...env } : env,
    windowsHide: true, shell: false, stdio: ['pipe', 'pipe', 'ignore'],
  });
  const pending = new Map();
  let sequence = 0;
  let failure;
  const closed = new Promise(resolveClose => child.once('close', resolveClose));

  function close(reason = new ProbeError('Codex app-server closed.')) {
    if (!failure) {
      failure = reason;
      for (const call of pending.values()) call.reject(failure);
      pending.clear();
      child.stdin.end();
      const timer = setTimeout(() => child.kill('SIGKILL'), 2_000);
      closed.then(() => clearTimeout(timer));
    }
    return closed;
  }

  function send(message) {
    if (failure) throw failure;
    child.stdin.write(JSON.stringify(message) + '\n');
  }

  async function request(method, params = {}, limitMs = timeoutMs) {
    const id = ++sequence;
    let timer;
    try {
      return await new Promise((resolveCall, reject) => {
        timer = setTimeout(() => reject(new ProbeError('Codex request timed out.')), limitMs);
        pending.set(id, { resolve: resolveCall, reject });
        send({ id, method, params });
      });
    } finally {
      clearTimeout(timer);
      pending.delete(id);
    }
  }

  child.on('error', () => close(new ProbeError('Cannot start Codex CLI. Check PATH.')));
  child.stdin.on('error', () => close(new ProbeError('Codex input pipe failed.')));
  closed.then(() => close());
  const lines = createInterface({ input: child.stdout, crlfDelay: Infinity });
  lines.on('error', () => close(new ProbeError('Codex output pipe failed.')));
  lines.on('line', line => {
    if (failure || !line.trim()) return;
    try {
      const message = JSON.parse(line);
      const { id, method, result, error } = message;
      if (typeof method === 'string') {
        if (id !== undefined) {
          // A server request may share an ID with a client request. Never approve it.
          send({ id, error: { code: -32601, message: 'Unsupported server request' } });
        } else {
          Promise.resolve(onNotification(message)).catch(() => {
            close(new ProbeError('Codex notification handler failed.'));
          });
        }
        return;
      }
      const call = pending.get(id);
      if (!call) return; // Late response after a timeout.
      if (error) {
        const code = Number.isInteger(error.code) ? error.code : 'unknown';
        call.reject(new ProbeError(`Codex RPC error (${code}).`));
      } else if (Object.hasOwn(message, 'result')) {
        call.resolve(result);
      } else {
        close(new ProbeError('Malformed Codex response.'));
      }
    } catch {
      close(new ProbeError('Cannot process Codex output.'));
    }
  });

  try {
    const init = await request('initialize', {
      clientInfo: { name: 'codex_stellaris', title: 'Stellaris for Codex', version: pkg.version },
      capabilities: { experimentalApi },
    });
    if (typeof init?.userAgent !== 'string') throw new ProbeError('Invalid Codex handshake.');
    send({ method: 'initialized' });
    const codexVersion = init.userAgent.match(/\/(\d+\.\d+\.\d+(?:-(?:alpha|beta|rc)\.\d+)?)(?=\s|$)/)?.[1] ?? null;
    return { request, close, closed, codexVersion };
  } catch (error) {
    await close();
    throw error;
  }
}

// Use a disposable profile, with no account tokens, project config or session DB.
export function isolatedEnv(home) {
  const env = Object.fromEntries(Object.entries(process.env).filter(([key]) =>
    /^(PATH|PATHEXT|SYSTEMROOT|SYSTEMDRIVE|WINDIR|COMSPEC)$/i.test(key)));
  for (const key of ['CODEX_HOME', 'CODEX_SQLITE_HOME', 'HOME', 'USERPROFILE', 'TMPDIR',
    'TEMP', 'TMP', 'APPDATA', 'LOCALAPPDATA', 'XDG_CONFIG_HOME', 'XDG_CACHE_HOME']) {
    env[key] = home;
  }
  env.CODEX_SANDBOX_NETWORK_DISABLED = '1';
  env.HTTP_PROXY = env.HTTPS_PROXY = env.ALL_PROXY = 'http://127.0.0.1:1';
  return env;
}

export async function probe({ command, timeoutMs } = {}) {
  const root = realpathSync(tmpdir());
  const home = mkdtempSync(join(root, 'stellaris-probe-'));
  const env = isolatedEnv(home);
  let rpc;
  try {
    rpc = await openAppServer({
      command, timeoutMs, env, cwd: home, inheritEnv: false,
      extraArgs: ['-c', 'analytics.enabled=false', '-c', 'check_for_update_on_startup=false'],
    });
    const result = await rpc.request('experimentalFeature/list', { limit: 512 });
    if (!Array.isArray(result?.data)) throw new ProbeError('Invalid Codex feature list.');
    const features = {};
    for (const name of ['multi_agent', 'multi_agent_v2', 'plugins', 'agent_message_board']) {
      const enabled = result.data.find(entry => entry?.name === name)?.enabled;
      features[name] = typeof enabled === 'boolean' ? enabled : null;
    }
    return { ok: true, transport: 'stdio', profile: 'isolated', codexVersion: rpc.codexVersion, features };
  } finally {
    await rpc?.close();
    if (dirname(home) === root) rmSync(home, { recursive: true, force: true, maxRetries: 4 });
  }
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  try {
    console.log(JSON.stringify(await probe(), null, 2));
  } catch (error) {
    const message = error instanceof ProbeError ? error.message : 'Local Codex probe failed.';
    console.error(JSON.stringify({ ok: false, error: message }));
    process.exitCode = 1;
  }
}
