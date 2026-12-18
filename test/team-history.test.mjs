import { test } from 'node:test';
import assert from 'node:assert/strict';
import { begin,post } from '../plugins/stellaris/server/ledger.mjs';
import { applyTeamEvent } from '../plugins/stellaris/server/team.mjs';
import { teamExample } from '../plugins/stellaris/server/team-example.mjs';
import { page } from '../plugins/stellaris/server/view.mjs';
import recorded from '../examples/native-team.json' with {type:'json'};

const replay=events=>events.reduce(applyTeamEvent,{members:{},tasks:{},done:false});

test('the same event projection restores the demo and the recorded native team without future state',()=>{
  for (const run of [teamExample(),recorded.run]) {
    for(const {seq} of run.events) {
      const {members,tasks,done}=replay(run.events.slice(0,seq));
      assert.equal(done,seq===run.events.length);
      for (const [id,m] of Object.entries(run.members)){
        assert.equal(!!members[id],m.joinedAt<=seq);
        assert.equal(members[id]?.status==='released',m.releasedAt<=seq);
      }
      for (const [key,t] of Object.entries(tasks)){
        assert.ok(members[t.owner]);
        assert.equal(t.revision,run.events.slice(0,seq).filter(e=>e.task===key && e.action==='submit').length);
        if (t.state==='accepted') assert.deepEqual(t.approvals.toSorted(),t.reviewers.toSorted());
      }
    }
    const restored=replay(run.events);
    assert.deepEqual(restored.members,run.members);
    assert.deepEqual(restored.tasks,run.tasks);
    assert.equal(restored.rationale,run.rationale);
  }
});

test('a larger team can exceed the classic event limit and use explicit peer messages',()=>{
  const workers=Array.from({length:24},(_,i)=>({id:'W'+i,role:'Editor '+i,task:'Section '+i}));
  const verifiers=['UX','QA','LEGAL'].map(id=>({id,role:'Reviewer '+id}));
  const r=begin({title:'Manual',workers,verifiers},'demo');
  const send=(action,fields={})=>post(r,{runId:r.runId,text:action,action,...fields});
  send('note',{member:'W4',to:'W22',task:'W22',expectedSeq:r.events.length});
  assert.equal(r.events.at(-1).to,'W22');
  assert.throws(()=>send('note',{member:'UX',to:'UX'}));
  assert.throws(()=>send('note',{expectedSeq:r.events.length-1}));
  for (const {id} of workers){
    send('submit',{task:id,member:id,evidence:'Written'});
    for (const {id:member} of verifiers) send('accept',{task:id,member,revision:1,round:1,evidence:'Reviewed'});
    send('release',{member:id,resource:'closed'});
  }
  assert.ok(r.events.length>100);
  assert.throws(()=>send('note',{member:'W4',to:'W22'}));
  send('finish');
  assert.equal(r.members.W4.resource,'closed');
  assert.equal(r.members.UX.resource,'unconfirmed');
  assert.deepEqual(replay(r.events).tasks,r.tasks);
});

test('direct handoff keeps task identity and evidence even when a verifier has already left',()=>{
  const r=begin({title:'Handoff',workers:[{id:'W1',role:'Editor',task:'Guide'}],
    verifiers:[{id:'V1',role:'Terminology'},{id:'V2',role:'Reviewer'}]},'demo');
  const send=(action,fields)=>post(r,{runId:r.runId,action,text:action,...fields});
  const task='W1';
  send('submit',{task,member:'W1',evidence:'Draft'});
  send('accept',{task,member:'V1',revision:1,round:1,evidence:'Terminology checked'});
  send('release',{member:'V1',resource:'idle'});
  send('reject',{task,member:'V2',revision:1,round:1,evidence:'Missing step'});
  assert.throws(()=>send('handoff',{member:'W2',task,role:'Writer',resource:'bad'}));
  assert.equal(r.tasks.W1.owner,'W1');
  send('handoff',{member:'W2',task,role:'Writer',resource:'idle'});
  assert.equal(r.members.W1.status,'released');
  assert.equal(r.members.W1.resource,'idle');
  assert.throws(()=>send('submit',{task,member:'W2',evidence:'Revision'}));
  send('add_verifier',{member:'V3',role:'Terminology'});
  send('set_reviewers',{task,reviewers:['V2','V3']});
  send('submit',{task,member:'W2',evidence:'Revision'});
  assert.equal(r.tasks.W1.revision,2);
  assert.equal(r.events.find(e=>e.action==='accept').evidence,'Terminology checked');
  assert.deepEqual(replay(r.events).members,r.members);
});

test('the dynamic UI escapes custom labels, contains no network assets and never translates a real record',()=>{
  const r=begin({title:'压测报告复核',workers:[{id:'P1',role:'</script><img onerror="fail">',task:'Original'}]},'a'.repeat(32));
  const html=page({mode:'native',run:r});
  assert.doesNotMatch(html,/<script[^>]*src=|<img onerror=|ui\/initialize/i);
  const data=JSON.parse(html.split('id="payload">')[1].split('</script>')[0]);
  assert.equal(data.exampleEnglish,undefined);
  assert.deepEqual(data.run,r);
});
