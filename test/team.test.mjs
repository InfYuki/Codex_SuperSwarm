import assert from 'node:assert/strict';
import { mkdtempSync, realpathSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { test } from 'node:test';
import { begin, openLedger, post } from '../plugins/stellaris/server/ledger.mjs';

const worker = {id:'W1', role:'研发', task:'开发'};
const quality = {id:'R1', role:'质量'};
const security = {id:'R2', role:'安全'};
const plan = {title:'交付', workers:[worker], verifiers:[quality, security]};
const start = (overrides = {}) => begin(structuredClone({...plan, ...overrides}), 'demo');
const message = (action, fields = {}) => ({runId:'demo', action, text:action, ...fields});
const submit = (task = 'W1') => message('submit', {task, member:task, evidence:'build.log'});
function vote(run, member, action = 'accept', task = 'W1') {
  const {revision, round} = run.tasks[task];
  return message(action, {runId:run.runId, task, member, revision, round, evidence:member + '.log'});
}

// Failed in-memory writes must leave the same state and history as a rolled-back transaction.
function deny(run, input) {
  const before = JSON.stringify(run);
  assert.throws(() => post(run, input), JSON.stringify(input));
  assert.equal(JSON.stringify(run), before);
}

test('a custom team has one task per worker and independent review assignments', () => {
  const run = start({
    rationale:'接口与文档可并行',
    workers:[worker, {id:'W7', role:'技术写作', task:'文档', reviewers:['R2']}]
  });
  assert.equal(run.format, 2);
  assert.match(JSON.stringify(run), /接口与文档可并行/);
  assert.deepEqual(Object.keys(run.members).sort(), ['C','R1','R2','W1','W7']);
  assert.equal(run.members.C.kind, 'coordinator');
  for (const member of Object.values(run.members)) assert.equal(member.status, 'active');
  assert.equal(run.members.W7.kind, 'worker');
  assert.equal(run.members.W7.role, '技术写作');
  assert.equal(run.members.R2.kind, 'verifier');
  assert.equal(run.members.R2.role, '安全');
  assert.deepEqual(Object.keys(run.tasks).sort(), ['W1','W7']);
  assert.deepEqual(run.tasks.W1.reviewers, ['R1','R2']);
  assert.deepEqual(run.tasks.W7.reviewers, ['R2']);
  for (const [id, name] of [['W1','开发'], ['W7','文档']]) {
    const item = run.tasks[id];
    assert.equal(item.owner, id);
    assert.equal(item.name, name);
    assert.equal(item.state, 'working');
    assert.equal(item.revision, 0);
    assert.ok(Number.isInteger(item.round));
    assert.deepEqual(item.approvals, []);
  }
  post(run, submit('W7'));
  deny(run, vote(run, 'R1', 'accept', 'W7'));
  post(run, vote(run, 'R2', 'accept', 'W7'));
  assert.equal(run.tasks.W7.state, 'accepted');
  assert.equal(run.tasks.W1.state, 'working');
});

test('invalid plans, duplicate members, reserved IDs and unsafe lookups fail atomically', () => {
  for (const invalid of [
    {title:' '}, {workers:[]}, {workers:'W1'}, {workers:[worker, worker]},
    {workers:[{...worker, role:''}]}, {workers:[{...worker, task:' '}]},
    {verifiers:[quality, quality]}, {verifiers:[{...quality, id:worker.id}]},
    {verifiers:[{...quality, role:' '}]}
  ]) assert.throws(() => start(invalid), JSON.stringify(invalid));
  const run = start();
  for (const id of ['C', '__proto__', 'constructor', 'toString', '../W1', '']) {
    assert.throws(() => start({workers:[{...worker, id}]}), id);
    assert.throws(() => start({verifiers:[{...quality, id}]}), id);
    deny(run, message('add_worker', {member:id, role:'复查'}));
    deny(run, message('add_verifier', {member:id, role:'复查'}));
    deny(run, {...submit(), task:id});
    deny(run, message('release', {member:id}));
  }
  for (const reviewers of [['R1','R1'], ['W1'], ['C'], ['R9'], ['constructor'], 'R1']) {
    assert.throws(() => start({workers:[{...worker, reviewers}]}), JSON.stringify(reviewers));
    deny(run, message('set_reviewers', {task:'W1', reviewers}));
    deny(run, message('add_worker', {member:'W2', role:'协作', reviewers}));
  }
  deny(run, message('set_reviewers', {task:'W1', reviewers:[]}));
  deny(run, message('add_verifier', {member:'W1', role:'复查'}));
  deny(run, message('add_worker', {member:'R1', role:'协作'}));
});

test('submit and review require the right actor, evidence, revision and round', () => {
  const run = start();
  post(run, message('add_worker', {member:'W2', role:'文档'}));
  for (const invalid of [
    {runId:'other'}, {text:' '}, {evidence:' '}, {member:undefined}, {member:'C'},
    {member:'W2'}, {member:'R1'}, {action:'done'}
  ]) deny(run, {...submit(), ...invalid});
  deny(run, vote(run, 'R1'));
  post(run, submit());
  deny(run, submit());
  for (const action of ['accept','reject']) {
    const current = vote(run, 'R1', action);
    for (const invalid of [
      {member:'W1'}, {member:'C'}, {member:'R9'}, {member:undefined}, {evidence:' '},
      {revision:undefined}, {round:undefined}, {revision:current.revision + 1}, {round:current.round + 1}
    ]) deny(run, {...current, ...invalid});
  }
  post(run, vote(run, 'R1'));
  deny(run, vote(run, 'R1'));
  assert.deepEqual(run.tasks.W1.approvals, ['R1']);
  assert.equal(run.tasks.W1.state, 'review');
  deny(run, message('finish'));
});

test('an unstaffed review waits until an independent verifier is assigned', () => {
  const run = begin({title:plan.title, workers:[{...worker}]}, 'demo');
  post(run, submit());
  assert.equal(run.tasks.W1.state, 'review');
  assert.deepEqual(run.tasks.W1.reviewers, []);
  deny(run, message('finish'));
  deny(run, vote(run, 'W1'));
  post(run, message('add_verifier', {member:'R1', role:'质量'}));
  deny(run, vote(run, 'R1'));
  post(run, message('set_reviewers', {task:'W1', reviewers:['R1']}));
  assert.equal(run.tasks.W1.revision, 1);
  post(run, vote(run, 'R1'));
  assert.equal(run.tasks.W1.state, 'accepted');
  assert.ok(!run.done);
});

test('expanding and shrinking a pending review invalidate votes even for retained reviewers', () => {
  const run = start();
  post(run, submit());
  post(run, vote(run, 'R1'));
  post(run, message('add_verifier', {member:'R3', role:'性能'}));
  assert.deepEqual(run.tasks.W1.approvals, ['R1']);
  for (const reviewers of [['R1','R2','R3'], ['R1']]) {
    const previous = vote(run, 'R1');
    post(run, message('set_reviewers', {task:'W1', reviewers}));
    const item = run.tasks.W1;
    assert.equal(item.revision, previous.revision);
    assert.equal(item.round, previous.round + 1);
    assert.equal(item.state, 'review');
    assert.deepEqual(item.reviewers, reviewers);
    assert.deepEqual(item.approvals, []);
    deny(run, previous);
    deny(run, {...previous, action:'reject'});
    deny(run, message('finish'));
    post(run, vote(run, 'R1'));
  }
  assert.equal(run.tasks.W1.state, 'accepted');
  assert.equal(run.events.filter(e => e.action === 'accept').length, 3);
});

test('one rejection cancels partial approval and preserves the old evidence after resubmission', () => {
  const run = start();
  post(run, submit());
  const first = vote(run, 'R1');
  post(run, first);
  post(run, vote(run, 'R2', 'reject'));
  assert.equal(run.tasks.W1.state, 'revision');
  deny(run, vote(run, 'R2'));
  deny(run, message('release', {member:'W1'}));
  const history = structuredClone(run.events);
  post(run, {...submit(), evidence:'fixed.log'});
  assert.equal(run.tasks.W1.revision, first.revision + 1);
  assert.deepEqual(run.tasks.W1.approvals, []);
  for (const action of ['accept','reject'])
    deny(run, {...vote(run, 'R1', action), revision:first.revision});
  post(run, vote(run, 'R2'));
  assert.equal(run.tasks.W1.state, 'review');
  post(run, vote(run, 'R1'));
  assert.equal(run.tasks.W1.state, 'accepted');
  assert.deepEqual(run.events.slice(0, history.length), history);
  assert.deepEqual(run.events.filter(e => e.evidence).map(e => [e.from,e.revision,e.evidence]), [
    ['W1',1,'build.log'], ['R1',1,'R1.log'], ['R2',1,'R2.log'],
    ['W1',2,'fixed.log'], ['R2',2,'R2.log'], ['R1',2,'R1.log']
  ]);
});

test('members with outstanding work stay active and released IDs cannot be reused', () => {
  const run = start();
  for (const member of ['W1','R1','C']) deny(run, message('release', {member}));
  post(run, submit());
  deny(run, message('release', {member:'R1'}));
  post(run, message('set_reviewers', {task:'W1', reviewers:['R2']}));
  post(run, message('release', {member:'R1'}));
  assert.equal(run.members.R1.status, 'released');
  deny(run, message('release', {member:'R1'}));
  deny(run, message('add_verifier', {member:'R1', role:'质量'}));
  deny(run, message('set_reviewers', {task:'W1', reviewers:['R1']}));
  deny(run, vote(run, 'R1'));
  post(run, vote(run, 'R2'));
  post(run, message('release', {member:'W1'}));
  assert.equal(run.members.W1.status, 'released');
  deny(run, message('add_worker', {member:'W1', role:'研发'}));
  post(run, message('add_worker', {member:'W2', role:'文档', text:'写说明'}));
  assert.deepEqual(run.tasks.W2.reviewers, ['R2']);
  deny(run, message('release', {member:'R2'}));
});

test('a replacement can revise a departed author’s work without changing the task ID', () => {
  const run = start({verifiers:[quality]});
  post(run, submit());
  post(run, message('release', {member:'W1'}));
  assert.equal(run.members.W1.status, 'released');
  post(run, vote(run, 'R1', 'reject'));
  assert.equal(run.tasks.W1.state, 'revision');
  deny(run, submit());
  const history = structuredClone(run.events);
  const handoff = message('handoff', {task:'W1', member:'W2', role:'修订人', text:'原作者已退场'});
  for (const member of ['C','R1','W1','__proto__']) deny(run, {...handoff, member});
  post(run, handoff);
  assert.deepEqual(Object.keys(run.tasks), ['W1']);
  assert.equal(run.tasks.W1.owner, 'W2');
  assert.equal(run.members.W2.kind, 'worker');
  assert.equal(run.members.W2.role, '修订人');
  assert.equal(run.members.W2.status, 'active');
  deny(run, submit());
  deny(run, message('release', {member:'W2'}));
  post(run, {...submit(), member:'W2', evidence:'fix.log'});
  assert.equal(run.tasks.W1.revision, 2);
  assert.equal(run.events.at(-1).from, 'W2');
  post(run, vote(run, 'R1'));
  assert.equal(run.tasks.W1.state, 'accepted');
  assert.deepEqual(run.events.slice(0, history.length), history);
});

test('accepted work survives team growth and explicit finish releases the remaining team once', () => {
  const run = start({verifiers:[quality]});
  post(run, submit());
  post(run, vote(run, 'R1'));
  assert.ok(!run.done);
  const accepted = structuredClone(run.tasks.W1);
  post(run, message('release', {member:'W1'}));
  post(run, message('add_verifier', {member:'R2', role:'文档验收'}));
  post(run, message('add_worker', {member:'W2', role:'技术写作', text:'写说明', reviewers:['R2']}));
  assert.equal(run.tasks.W2.name, '写说明');
  assert.deepEqual(run.tasks.W2.reviewers, ['R2']);
  deny(run, message('set_reviewers', {task:'W1', reviewers:['R2']}));
  deny(run, message('finish'));
  post(run, submit('W2'));
  post(run, vote(run, 'R2', 'accept', 'W2'));
  assert.deepEqual(run.tasks.W1, accepted);
  assert.ok(!run.done);
  post(run, message('finish', {text:'确认交付'}));
  assert.equal(run.done, true);
  assert.equal(run.events.at(-1).action, 'done');
  assert.deepEqual(run.events.map(e => e.seq), run.events.map((_, i) => i + 1));
  for (const id of ['W1','W2','R1','R2']) {
    assert.equal(run.members[id].status, 'released');
    assert.equal(run.events.filter(e => e.action === 'release' && e.to === id).length, 1);
  }
  deny(run, message('finish'));
  deny(run, message('add_worker', {member:'W3', role:'研发'}));
  deny(run, message('add_verifier', {member:'R3', role:'审校'}));
});

test('independent ledger handles reject stale votes, roll back and preserve the complete history', t => {
  const parent = realpathSync(tmpdir());
  const root = mkdtempSync(join(parent, 'stellaris-team-'));
  const handles = [];
  t.after(() => {
    for (const handle of handles) handle.close();
    assert.equal(dirname(root), parent);
    assert.equal(realpathSync(root), root);
    rmSync(root, {recursive:true, force:true, maxRetries:4});
  });
  const open = () => {
    const handle = openLedger(root);
    handles.push(handle);
    return handle;
  };
  const a = open(), b = open();
  const {runId} = a.start(structuredClone(plan));
  const other = b.start(structuredClone(plan));
  const pending = b.post({...submit(), runId});
  const stale = vote(pending, 'R2');
  a.post(vote(pending, 'R1'));
  const reassigned = b.post(message('set_reviewers', {runId, task:'W1', reviewers:['R2']}));
  assert.throws(() => a.post(stale));
  assert.deepEqual(b.read({runId}), reassigned);
  a.post(vote(reassigned, 'R2'));
  const finished = b.post(message('finish', {runId}));
  assert.equal(finished.done, true);
  assert.throws(() => a.post(message('add_worker', {runId, member:'W2', role:'写作'})));
  assert.deepEqual(open().read({runId}), finished);
  assert.deepEqual(a.read(other), other);
});
