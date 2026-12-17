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
