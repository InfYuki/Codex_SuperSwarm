import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, mkdirSync, mkdtempSync, realpathSync, rmSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { homedir, tmpdir } from 'node:os';
import { DatabaseSync } from 'node:sqlite';
import { begin, post, openLedger } from '../plugins/stellaris/server/ledger.mjs';
import { sample } from '../plugins/stellaris/server/fixture.mjs';
import { page } from '../plugins/stellaris/server/view.mjs';

const spec={title:'Report',taskA:'Statistics',taskB:'Parameters'};
const submit={runId:'demo',task:'A',action:'submit',text:'report',evidence:'sample'};
const approve={...submit,action:'accept',revision:1};

test('only author of rejected task resubmits, exact revision required, closed runs immutable',()=>{
  const r=begin(spec,'demo');
  post(r,submit);
  post(r,{...submit,task:'B'});
  post(r,{...approve,task:'B'});
  post(r,{...approve,action:'reject'});
  assert.equal(r.tasks.B.state,'accepted');
  assert.equal(r.tasks.A.state,'revision');
  assert.throws(()=>post(r,{...submit,task:'B'}),/open task/);
  post(r,submit);
  assert.throws(()=>post(r,approve),/current pending/);
  assert.ok(!r.done);
  post(r,{...approve,revision:2});
  assert.equal(r.done,true);
  assert.equal(r.events.at(-1).action,'done');
  assert.deepEqual(r.events.map(e=>e.seq),[1,2,3,4,5,6,7,8,9]);
  assert.throws(()=>post(r,submit),/complete/);
});

test('no missing evidence, empty answers, duplicate submission or cross-run writes',()=>{
  const r=begin(spec,'demo');
  for (const bad of [{runId:'other'},{task:'C'},{evidence:''},{text:'  '},{action:'done'}, {evidence:'x'.repeat(801)}])
    assert.throws(()=>post(r,{...submit,...bad}));
  assert.equal(r.events.length,2);
  post(r,submit);
  assert.throws(()=>post(r,submit),/open task/);
  assert.throws(()=>post(r,{...approve,evidence:' '}),/evidence/);
  assert.equal(r.tasks.A.state,'review');
});

function isolatedLedgers(t) {
  const parent = realpathSync(tmpdir());
  const root = mkdtempSync(join(parent,'stellaris-db-'));
  const handles = [];
  const keys = ['HOME','USERPROFILE','PLUGIN_DATA','SUPERSWARM_DATA','STELLARIS_DATA'];
  const saved = keys.map(key=>[key,process.env[key]]);
  t.after(()=>{
    for (const [key,value] of saved) {
      if (value === undefined) delete process.env[key];
      else process.env[key] = value;
    }
    for (const handle of handles) handle.close();
    assert.equal(dirname(root),parent);
    assert.equal(realpathSync(root),root);
    rmSync(root,{recursive:true,force:true,maxRetries:4});
  });
  for (const key of keys) delete process.env[key];
  process.env.HOME = process.env.USERPROFILE = root;
  assert.equal(homedir(),root);
  function open(dir) {
    const handle = openLedger(dir);
    handles.push(handle);
    return handle;
  }
  return {root,open};
}

test('independent handles see committed events and a failed action rolls back',t=>{
  const {root,open}=isolatedLedgers(t);
  const a=open(root), b=open(root);
  const {runId}=a.start(spec);
  const second=a.start(spec);
  b.post({...submit,runId});
  assert.throws(()=>a.post({...submit,runId}));
  b.post({...approve,runId});
  assert.equal(a.read({runId}).events.length,4);
  assert.equal(a.read(second).events.length,2);
  assert.throws(()=>b.read({runId:'latest'}));
});

test('Codex opens only its own previous plugin ledger and writes old IDs in place',t=>{
  const {root,open}=isolatedLedgers(t);
  const parent=join(root,'plugins','data','agent-plugins');
  const current=join(parent,'b80e3e9a24b52c7e05ba883504805e358d2379a13b5e8eb438f2cc5d87a500b2');
  const previous=join(parent,'f88c7ae0e141ee2b44bec268438c48094f37ef0ffa98a340fc3d49ab2a68014d');
  const other=join(parent,'0'.repeat(64));
  const unrelated=open(other).start(spec);
  process.env.PLUGIN_DATA=current;
  const active=open();
  assert.throws(()=>active.read(unrelated),/Unknown runId/);
  assert.throws(()=>active.post({...submit,runId:unrelated.runId}),/Unknown runId/);
  assert.equal(existsSync(previous),false);
  mkdirSync(previous);
  assert.throws(()=>active.read(unrelated),/Unknown runId/);
  assert.equal(existsSync(join(previous,'runs.sqlite')),false);
  const old=open(previous);
  const {runId}=old.start(spec);
  const fresh=active.start(spec);
  assert.throws(()=>old.read(fresh),/Unknown runId/);
  const primaryOnly=open(current);
  assert.deepEqual(primaryOnly.read(fresh),fresh);
  assert.throws(()=>primaryOnly.read({runId}),/Unknown runId/);
  assert.deepEqual(active.read({runId}),old.read({runId}));
  active.post({...submit,runId});
  assert.equal(old.read({runId}).tasks.A.revision,1);
  assert.throws(()=>active.post({...approve,runId,revision:2}),/current pending/);
  old.post({...approve,runId});
  assert.equal(active.read({runId}).tasks.A.state,'accepted');
  assert.deepEqual(open().read({runId}),old.read({runId}));
  assert.throws(()=>primaryOnly.read({runId}),/Unknown runId/);
  process.env.PLUGIN_DATA=other;
  assert.throws(()=>open().read({runId}),/Unknown runId/);
});

test('standalone runs stay in their original home ledger across the rename',t=>{
  const {root,open}=isolatedLedgers(t);
  const old=open(join(root,'.codex-superswarm'));
  const {runId}=old.start(spec);
  const active=open();
  active.post({...submit,runId});
  assert.deepEqual(old.read({runId}),active.read({runId}));
  const fresh=active.start(spec);
  assert.deepEqual(open(join(root,'.codex-stellaris')).read(fresh),fresh);
  assert.throws(()=>old.read(fresh),/Unknown runId/);
});

test('the primary ledger wins a duplicate ID even after an earlier legacy read',t=>{
  const {root,open}=isolatedLedgers(t);
  const old=open(join(root,'.codex-superswarm'));
  const original=old.start(spec);
  const active=open();
  assert.deepEqual(active.read(original),original);
  const db=new DatabaseSync(join(root,'.codex-stellaris','runs.sqlite'));
  try {
    db.prepare('INSERT INTO runs (id,data) VALUES (?,?)')
      .run(original.runId,JSON.stringify({...original,title:'Current'}));
  } finally {
    db.close();
  }
  assert.equal(active.read(original).title,'Current');
  assert.equal(active.post({...submit,runId:original.runId}).title,'Current');
  assert.deepEqual(old.read(original),original);
});

test('explicit directory and both data environment variables isolate each ledger',t=>{
  const {root,open}=isolatedLedgers(t);
  const home=open(join(root,'.codex-superswarm')).start(spec);
  process.env.SUPERSWARM_DATA=join(root,'old-override');
  const old=open().start(spec);
  assert.deepEqual(open(process.env.SUPERSWARM_DATA).read(old),old);
  assert.throws(()=>open().read(home),/Unknown runId/);
  process.env.STELLARIS_DATA=join(root,'new-override');
  const current=open().start(spec);
  assert.deepEqual(open(process.env.STELLARIS_DATA).read(current),current);
  assert.throws(()=>open().read(old),/Unknown runId/);
  assert.throws(()=>open(join(root,'explicit')).read(current),/Unknown runId/);
});

test('HTML export quotes script termination sequences and never loads a CDN',()=>{
  const run=sample();
  run.title='</script><script>alert(1)</script>/*SCRIPT*/';
  const view=page({run,mode:'native'});
  assert.ok(!view.includes(run.title));
  const embedded=view.split('id="payload">')[1].split('</script>')[0];
  assert.equal(JSON.parse(embedded).run.title,run.title);
  assert.doesNotMatch(view,/<script[^>]*src=/);
  assert.ok(view.includes('\\u003c/script>'));
  assert.equal(run.tasks.A.revision,2);
  assert.equal(run.tasks.B.revision,1);
});
