import { randomBytes } from 'node:crypto';
import { existsSync, mkdirSync } from 'node:fs';
import { homedir } from 'node:os';
import { dirname, join, resolve, sep } from 'node:path';
import { createRequire } from 'node:module';
import { beginTeam, postTeam } from './team.mjs';

function required(value, name, limit = 400) {
  if (typeof value !== 'string' || !value.trim() || value.length > limit)
    throw new Error(name + ' must contain 1–' + limit + ' characters.');
  return value.trim();
}

export function begin(input, runId, at = Date.now()) {
  if (!Object.hasOwn(input,'taskA') && !Object.hasOwn(input,'taskB')) return beginTeam(input,runId,at);
  if (Object.keys(input).some(k=>!['title','taskA','taskB'].includes(k)))
    throw new Error('Choose either workers or the legacy taskA/taskB format.');
  const {title,taskA,taskB}=input;
  const run = {runId, title:required(title, 'title', 100), tasks:{}, events:[]};
  for (const [key, name] of [['A', taskA], ['B', taskB]]) {
    run.tasks[key] = {name:required(name, 'task' + key, 120), revision:0, state:'working'};
    record(run, {action:'assign', task:key, from:'C', to:key, text:run.tasks[key].name}, at);
  }
  return run;
}

function record(run, fields, at) {
  run.events.push({seq:run.events.length + 1, at, ...fields});
}

// One accepted task stays accepted when its sibling is sent back.
export function post(run, input, at = Date.now()) {
  if (run.runId !== input.runId) throw new Error('Run mismatch.');
  if (run.done) throw new Error('Run already complete.');
  if (run.format===2) return postTeam(run,input,at);
  if (Object.keys(input).some(k=>!['runId','action','task','text','revision','evidence'].includes(k)))
    throw new Error('This is a legacy two-task run. Use the original post arguments.');
  const {task, action} = input;
  if (!['A','B'].includes(task)) throw new Error('Unknown task.');
  const item = run.tasks[task];
  const text = required(input.text, 'text');
  const event = {action, task, text};
  if (action === 'submit') {
    if (!['working','revision'].includes(item.state)) throw new Error('Expected an open task.');
    event.evidence = required(input.evidence, 'evidence', 800);
    event.from = task;
    event.to = 'V';
    item.revision++;
    item.state = 'review';
  } else if (action === 'accept' || action === 'reject') {
    if (item.state !== 'review' || item.revision !== input.revision)
      throw new Error('Review must reference the current pending revision.');
    event.evidence = required(input.evidence, 'evidence', 800);
    event.from = 'V';
    event.to = action === 'accept' ? 'C' : task;
    item.state = action === 'accept' ? 'accepted' : 'revision';
  } else if (action === 'note') {
    event.from = 'C';
    event.to = task;
  } else throw new Error('Unknown action.');
  record(run, {...event,revision:item.revision}, at);
  if (Object.values(run.tasks).every(t => t.state === 'accepted')) {
    run.done = true;
    record(run, {from:'C',to:'all',action:'done',text:'两项均已验收，交付记录已生成。'}, at);
  }
  return run;
}

// Codex PLUGIN_DATA names observed in isolated installs of stellaris@stellaris-local
// and super-swarm@superswarm-local. Only this pair in the same profile can share runs.
const currentPlugin = 'b80e3e9a24b52c7e05ba883504805e358d2379a13b5e8eb438f2cc5d87a500b2';
const formerPlugin = 'f88c7ae0e141ee2b44bec268438c48094f37ef0ffa98a340fc3d49ab2a68014d';

function ledgerDirs(dir) {
  if (dir !== undefined) return [dir];
  const override = process.env.STELLARIS_DATA || process.env.SUPERSWARM_DATA;
  if (override) return [override];
  if (!process.env.PLUGIN_DATA) return [join(homedir(), '.codex-stellaris'), join(homedir(), '.codex-superswarm')];
  const data = resolve(process.env.PLUGIN_DATA);
  if (data.endsWith(sep + join('plugins', 'data', 'agent-plugins', currentPlugin)))
    return [data, join(dirname(data), formerPlugin)];
  return [data];
}

function openStore(dir, create) {
  const file = join(dir, 'runs.sqlite');
  if (create) mkdirSync(dir,{recursive:true,mode:0o700});
  else if (!existsSync(file)) return;
  const { DatabaseSync } = createRequire(import.meta.url)('node:sqlite');
  const db = new DatabaseSync(file);
  try {
    db.exec('PRAGMA busy_timeout=3000');
    if (create) db.exec('CREATE TABLE IF NOT EXISTS runs (id TEXT PRIMARY KEY, data TEXT NOT NULL)');
    return {db, select:db.prepare('SELECT data FROM runs WHERE id=?')};
  } catch (error) {
    db.close();
    throw error;
  }
}

export function openLedger(dir) {
  const [primaryDir, legacyDir] = ledgerDirs(dir);
  const primary = openStore(primaryDir, true);
  let legacy;
  function find(runId) {
    if (typeof runId !== 'string' || !/^[a-f0-9]{32}$/.test(runId)) throw new Error('Invalid runId.');
    const row = primary.select.get(runId);
    if (row) return {store:primary, row};
    if (legacyDir) {
      legacy ??= openStore(legacyDir, false);
      const old = legacy?.select.get(runId);
      if (old) return {store:legacy, row:old};
    }
    throw new Error('Unknown runId.');
  }
  return {
    start(input) {
      const run = begin(input, randomBytes(16).toString('hex'));
      primary.db.prepare('INSERT INTO runs VALUES (?,?)').run(run.runId,JSON.stringify(run));
      return run;
    },
    read({runId}) {
      return JSON.parse(find(runId).row.data);
    },
    post(input) {
      // Another stdio process may have posted since lookup. Read again under the
      // original database's write lock so both plugin versions see the same history.
      const {db, select} = find(input.runId).store;
      db.exec('BEGIN IMMEDIATE');
      try {
        const row = select.get(input.runId);
        if (!row) throw new Error('Unknown runId.');
        const run = JSON.parse(row.data);
        if (run.format!==2 && run.events.length >= 100) throw new Error('Demo limit of 100 posts reached.');
        post(run,input);
        db.prepare('UPDATE runs SET data=? WHERE id=?').run(JSON.stringify(run),run.runId);
        db.exec('COMMIT');
        return run;
      } catch (error) {
        db.exec('ROLLBACK');
        throw error;
      }
    },
    close() {
      legacy?.db.close();
      primary.db.close();
    }
  };
}
