// This contract is specific to the included benchmark exercise, not general user work.
export function verifyRun({run,activity}) {
  const requireCheck=(ok,reason)=>{if(!ok)throw new Error('Native demo missing '+reason+'.')};
  requireCheck(run?.done && run.tasks.A.revision===2 && run.tasks.B.revision===1 &&
    Object.values(run.tasks).every(t=>t.state==='accepted'),'two accepted results at A2 and B1');
  const get=(task,action,revision)=>run.events.find(e=>e.task===task&&e.action===action&&e.revision===revision);
  const tasks=[get('B','accept',1),get('A','reject',1),get('A','submit',2),get('A','accept',2)];
  requireCheck(tasks.every((e,i)=>e?.evidence?.trim() && e.text?.trim() && (!i||e.seq>tasks[i-1].seq)),
    'B acceptance, A rejection, correction and recheck in order');
  const [,rejection,revision,acceptance]=tasks;
  const correction = revision.text + ' ' + revision.evidence;
  requireCheck(/(?<![\d.])105(?:\.0+)?(?![\d.])/.test(correction) &&
    /(?<![\d.\-−])5(?:\.0+)?\s*[%％]/.test(correction),
    'corrected final measurement');
  const agents=new Set(activity.filter(a=>a.kind==='started').map(a=>a.agent));
  requireCheck(agents.size===3,'exactly three started agents');
  for (const agent of agents) {
    const events=activity.filter(a=>a.agent===agent);
    requireCheck(events.some(a=>a.kind==='active')&&events.some(a=>a.kind==='completed'),
      'active and completed events for each agent');
  }
  function interaction(start,end) {
    const touches=activity.filter(a=>a.kind==='interacted'&&agents.has(a.agent)&&a.at>=start.at&&a.at<=end.at);
    return touches.find(t=>activity.some(e=>e.agent===t.agent && e.kind==='completed' &&
      e.at>=t.at && e.at<=end.at))?.agent;
  }
  const author=interaction(rejection,revision), verifier=interaction(revision,acceptance);
  requireCheck(author&&verifier&&author!==verifier,'separate follow-ups for correction and verification');
}

// Assertions below belong only to the explicit dynamic benchmark. Production
// teams are not constrained by the names, counts or order used in this exercise.
export function verifyTeamRun({run,activity}) {
  const requireCheck=(ok,why)=>{if(!ok)throw new Error('Dynamic exercise missing '+why+'.')};
  requireCheck(run?.format===2 && run.done && run.events.at(-1)?.action==='done','final delivery');
  const {A,B}=run.tasks;
  requireCheck(A?.revision===2 && B?.revision===1 && A.state==='accepted' && B.state==='accepted',
    'two accepted results at A2 and B1');
  const team=Object.keys(run.members).filter(id=>id!=='C');
  requireCheck(team.length>=4 && team.every(id=>run.members[id].status==='released' &&
    run.events.some(e=>e.action==='release' && e.to===id)), 'retirement history for each member');
  const event=(action,task,revision)=>run.events.find(e=>e.action===action&&e.task===task&&e.revision===revision);
  const returned=event('reject','A',1), revised=event('submit','A',2), verified=event('accept','B',1);
  const growth=run.events.find(e=>e.action==='add_worker' && e.to==='B');
  const newVerifier=run.events.find(e=>e.action==='add_verifier' && e.to==='R2');
  const reassigned=run.events.find(e=>e.action==='set_reviewers' && e.task==='A' && e.reviewers.length>1);
  requireCheck(growth && newVerifier && reassigned && newVerifier.seq<reassigned.seq &&
    verified && verified.seq<newVerifier.seq && run.members.B.releasedAt<newVerifier.seq,
    'mid-run worker, early release and added reviewer');
  requireCheck(returned && revised && returned.seq<revised.seq && A.reviewers.includes('V') &&
    A.reviewers.includes('R2') && A.reviewers.every(id=>run.events.some(e=>
      e.task==='A' && e.action==='accept' && e.from===id && e.revision===2 && e.round===A.round &&
      e.seq>revised.seq && e.seq>reassigned.seq && e.evidence?.trim())), 'two independent votes on the correction');
  const correction=revised.text+' '+revised.evidence;
  requireCheck(/(?<![\d.])105(?:\.0+)?(?![\d.])/.test(correction) &&
    /(?<![\d.\-−])5(?:\.0+)?\s*[%％]/.test(correction),'corrected final measurement');
  // The exercise dispatches A, B, V, R2 in this order. Match each receipt to
  // the native turn, not just an arbitrary completed peer in the same window.
  const order=['A','B','V','R2'];
  const started=activity.filter(a=>a.kind==='started');
  requireCheck(team.length===order.length && started.length===order.length &&
    new Set(started.map(a=>a.agent)).size===order.length,'four distinct native agents');
  const logs={};
  for (const [i,id] of order.entries()) {
    const member=run.members[id];
    const join=run.events.find(e=>e.seq===member?.joinedAt && e.to===id);
    requireCheck(join && started[i].at<=join.at,'native dispatch before joining '+id);
    logs[id]=activity.filter(a=>a.agent===started[i].agent);
  }
  function turn(id,kind,from,until) {
    const entries=logs[id].filter(a=>a.at>=from && a.at<=until);
    const open=entries.findIndex(a=>a.kind===kind);
    const active=entries.findIndex((a,i)=>i>open && a.kind==='active');
    const completed=entries.find((a,i)=>i>active && a.kind==='completed');
    requireCheck(open>=0 && active>=0 && completed,'native '+kind+' turn for '+id+' before its result');
    return completed.at;
  }
  const firstA=turn('A','started',0,event('submit','A',1)?.at);
  const firstB=turn('B','started',0,event('submit','B',1)?.at);
  turn('V','started',Math.max(firstA,firstB),Math.min(verified.at,returned.at));
  const corrected=turn('A','interacted',returned.at,revised.at);
  for (const id of ['R2','V']) {
    const accepted=run.events.find(e=>e.action==='accept' && e.task==='A' && e.revision===2 &&
      e.round===A.round && e.from===id);
    turn(id,id==='V'?'interacted':'started',Math.max(corrected,verified.at),accepted.at);
  }
}
