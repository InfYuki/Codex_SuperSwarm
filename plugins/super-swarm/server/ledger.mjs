import { randomBytes } from 'node:crypto';
import { mkdirSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { createRequire } from 'node:module';

function required(value, name, limit = 400) {
  if (typeof value !== 'string' || !value.trim() || value.length > limit)
    throw new Error(name + ' must contain 1–' + limit + ' characters.');
  return value.trim();
}

export function begin({title, taskA, taskB}, runId, at = Date.now()) {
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

// The stdio host may start multiple instances. Serialize read/modify/write in SQLite.
// A random run ID is required for every read. There is no "latest session" endpoint.
export function openLedger(dir = process.env.SUPERSWARM_DATA || process.env.PLUGIN_DATA ||
    join(homedir(), '.codex-superswarm')) {
  const { DatabaseSync } = createRequire(import.meta.url)('node:sqlite');
  mkdirSync(dir,{recursive:true,mode:0o700});
  const db = new DatabaseSync(join(dir, 'runs.sqlite'));
  db.exec('PRAGMA busy_timeout=3000; CREATE TABLE IF NOT EXISTS runs (id TEXT PRIMARY KEY, data TEXT NOT NULL)');
  const select = db.prepare('SELECT data FROM runs WHERE id=?');
  function read({runId}) {
    if (typeof runId !== 'string' || !/^[a-f0-9]{32}$/.test(runId)) throw new Error('Invalid runId.');
    const row = select.get(runId);
    if (!row) throw new Error('Unknown runId.');
    return JSON.parse(row.data);
  }
  return {
    start(input) {
      const run = begin(input, randomBytes(16).toString('hex'));
      db.prepare('INSERT INTO runs VALUES (?,?)').run(run.runId,JSON.stringify(run));
      return run;
    },
    read,
    post(input) {
      db.exec('BEGIN IMMEDIATE');
      try {
        const run = read(input);
        if (run.events.length >= 100) throw new Error('Demo limit of 100 posts reached.');
        post(run,input);
        db.prepare('UPDATE runs SET data=? WHERE id=?').run(JSON.stringify(run),run.runId);
        db.exec('COMMIT');
        return run;
      } catch (error) {
        db.exec('ROLLBACK');
        throw error;
      }
    },
    close:()=>db.close()
  };
}
