import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { verifyRun,verifyTeamRun } from '../tools/verify-run.mjs';
import { serveBoard } from '../tools/live.mjs';

const saved=JSON.parse(readFileSync(new URL('../examples/native-run.json',import.meta.url),'utf8'));
const dynamic=JSON.parse(readFileSync(new URL('../examples/native-team.json',import.meta.url),'utf8'));
test('native team grew during execution and the host unloaded a completed thread before expansion',()=>{
  verifyTeamRun(dynamic);
  const {run,activity}=dynamic;
  assert.equal(run.runId,'recorded');
  assert.doesNotMatch(JSON.stringify(dynamic),/[a-f0-9]{32}|[\da-f]{8}-[\da-f]{4}-|:\\\\|https?:\/\//i);
  const off=activity.find(a=>a.kind==='notLoaded');
  assert.ok(activity.some(a=>a.agent===off.agent && a.kind==='completed' && a.at<off.at));
  assert.ok(activity.some(a=>a.agent!==off.agent && a.kind==='started' && a.at>=off.at));
  assert.ok(run.events.some(e=>e.action==='release' && e.at<=off.at));
  for(const kind of ['started','interacted','completed','active'])
    assert.throws(()=>verifyTeamRun({run,activity:activity.filter(a=>a.kind!==kind)}));
  const late=activity.map(a=>a.agent==='agent-4'?{...a,at:a.at+50000}:a).sort((a,b)=>a.at-b.at);
  assert.throws(()=>verifyTeamRun({run,activity:late}),/before joining R2/);
  const replaced=activity.map(a=>a.agent==='agent-3' && a.at>run.events[14].at?{...a,agent:'agent-2'}:a);
  assert.throws(()=>verifyTeamRun({run,activity:replaced}),/interacted turn for V/);
  for(const bad of [
    e=>e.action==='add_worker',e=>e.action==='release',e=>e.action==='accept' && e.from==='R2',
    e=>e.action==='set_reviewers' && e.reviewers.length>1
  ]) assert.throws(()=>verifyTeamRun({run:{...run,events:run.events.filter(e=>!bad(e))},activity}));
});
test('real exercise reached the expected outcome with follow-ups from distinct agents',()=>{
  verifyRun(saved);
  const report=JSON.stringify(saved);
  assert.doesNotMatch(report,/[a-f0-9]{32}|[\da-f]{8}-[\da-f]{4}-|:\\\\|https?:\/\//i);
  for(const kind of ['started','active','completed','interacted']){
    assert.throws(()=>verifyRun({...saved,activity:saved.activity.filter(a=>a.kind!==kind)}));
  }
  const wrong=structuredClone(saved);
  for(const a of wrong.activity)if(a.kind==='interacted')a.agent='agent-1';
  assert.throws(()=>verifyRun(wrong),/separate follow-ups/);
});

test('a superficially similar measurement cannot pass the exercise',()=>{
  for(const correction of ['105 (+15%)','1105 (+5%)','105 (−5%)','105 (0.5%)']) {
    const wrong=structuredClone(saved);
    const revision=wrong.run.events.find(e=>e.task==='A' && e.action==='submit' && e.revision===2);
    Object.assign(revision,{text:correction,evidence:'final.json'});
    assert.throws(()=>verifyRun(wrong),/corrected final measurement/);
  }
});

test('live viewer binds to loopback only and exposes one read-only run',async t=>{
  let ended=false;
  const viewer=await serveBoard(()=>({...saved,ended}));
  t.after(viewer.close);
  const url=new URL(viewer.url);
  assert.equal(url.hostname,'127.0.0.1');
  assert.equal((await fetch(url.origin)).status,404);
  assert.equal((await fetch(url,{method:'POST'})).status,404);
  const html=await fetch(url);
  assert.equal(html.headers.get('cache-control'),'no-store');
  assert.match(await html.text(),/Stellaris/);
  assert.equal((await (await fetch(url+'state')).json()).ended,false);
  ended=true;
  assert.equal((await (await fetch(url+'state')).json()).ended,true);
});
