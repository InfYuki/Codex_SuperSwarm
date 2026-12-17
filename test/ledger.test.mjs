import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync,rmSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { begin, post, openLedger } from '../plugins/super-swarm/server/ledger.mjs';
import { sample } from '../plugins/super-swarm/server/fixture.mjs';
import { page } from '../plugins/super-swarm/server/view.mjs';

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

test('independent handles see committed events and a failed action rolls back',t=>{
  const dir=mkdtempSync(join(tmpdir(),'superswarm-db-'));
  const a=openLedger(dir), b=openLedger(dir);
  t.after(()=>{a.close();b.close();rmSync(dir,{recursive:true,force:true,maxRetries:4})});
  const {runId}=a.start(spec);
  const second=a.start(spec);
  b.post({...submit,runId});
  assert.throws(()=>a.post({...submit,runId}));
  b.post({...approve,runId});
  assert.equal(a.read({runId}).events.length,4);
  assert.equal(a.read(second).events.length,2);
  assert.throws(()=>b.read({runId:'latest'}));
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
