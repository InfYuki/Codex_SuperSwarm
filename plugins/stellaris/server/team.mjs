// The server and the panel use this same projection. It has no external dependencies:
// a timeline position must be reconstructible without reading the current roster.
export function applyTeamEvent(state,e) {
  const {members,tasks} = state;
  members.C ??= {kind:'coordinator',role:'Coordinator',status:'active',joinedAt:0};
  const task = tasks[e.task];
  function join(kind) {
    members[e.to] = {kind,role:e.role,status:'active',joinedAt:e.seq};
  }
  switch (e.action) {
    case 'plan':
      state.rationale = e.text;
      break;
    case 'add_verifier':
      join('verifier');
      break;
    case 'assign':
    case 'add_worker':
      join('worker');
      tasks[e.task] = {name:e.text,owner:e.to,revision:0,state:'working',round:0,
        reviewers:[...e.reviewers],approvals:[]};
      break;
    case 'handoff':
      join('worker');
      task.owner = e.to;
      break;
    case 'set_reviewers':
      task.reviewers = [...e.reviewers];
      task.approvals = [];
      task.round = e.round;
      break;
    case 'submit':
      task.revision = e.revision;
      task.round = e.round;
      task.approvals = [];
      task.state = 'review';
      break;
    case 'accept':
      task.approvals.push(e.from);
      if (task.approvals.length === task.reviewers.length) task.state = 'accepted';
      break;
    case 'reject':
      task.state = 'revision';
      task.approvals = [];
      break;
    case 'release':
      Object.assign(members[e.to],{status:'released',releasedAt:e.seq,resource:e.resource});
      break;
    case 'done':
      state.done = true;
      break;
  }
  return state;
}

export const memberPattern = '^[A-Z][A-Z0-9_]{0,15}$';
const identifier = new RegExp(memberPattern);

function check(ok,message) {
  if (!ok) throw new Error(message);
}

function description(text,key,limit=400) {
  check(typeof text==='string' && text.trim() && text.length<=limit,
    key+' must contain 1–'+limit+' characters.');
  return text.trim();
}

function fields(value,keys) {
  check(value && typeof value==='object' && !Array.isArray(value) &&
    Object.keys(value).every(key=>keys.includes(key)), 'Unexpected fields for this action.');
}

function key(id) {
  check(typeof id==='string' && identifier.test(id),'Use a 1–16 character ID starting with A–Z and containing A–Z, 0–9 or _.');
  return id;
}

function fresh(run,id) {
  check(!Object.hasOwn(run.members,key(id)) && id!=='C','Member ID is reserved or already used.');
  return id;
}

function active(run,id,kind) {
  const member=run.members[key(id)];
  check(member?.status==='active' && (!kind || member.kind===kind),'Expected an active '+(kind||'member')+'.');
  return id;
}

function panel(run,ids,empty=false) {
  check(Array.isArray(ids) && (empty || ids.length>0) && new Set(ids).size===ids.length,
    'Select distinct independent reviewers.');
  return ids.map(id=>active(run,id,'verifier'));
}

function append(run,at,data) {
  const event={seq:run.events.length+1,at,from:'C',...data};
  run.events.push(event);
  applyTeamEvent(run,event);
}

function addWorker(run,{id,role,task,reviewers},action,at) {
  const team = reviewers===undefined ? Object.keys(run.members).filter(k=>
    run.members[k].kind==='verifier' && run.members[k].status==='active') : reviewers;
  append(run,at,{action,to:fresh(run,id),task:id,role:description(role,'role',64),
    text:description(task,'task',160),reviewers:panel(run,team,true)});
}

function addVerifier(run,{id,role},text,at) {
  const job=description(role,'role',64);
  append(run,at,{action:'add_verifier',to:fresh(run,id),role:job,text:text??job});
}

export function beginTeam(input,runId,at) {
  fields(input,['title','workers','verifiers','rationale']);
  const {workers,verifiers=[]}=input;
  check(Array.isArray(workers) && workers.length && Array.isArray(verifiers),
    'Specify at least one worker and an optional array of verifiers.');
  const run={format:2,runId,title:description(input.title,'title',100),members:{},tasks:{},events:[],done:false};
  if (input.rationale!==undefined)
    append(run,at,{action:'plan',to:'all',text:description(input.rationale,'rationale')});
  for (const verifier of verifiers) {
    fields(verifier,['id','role']);
    addVerifier(run,verifier,undefined,at);
  }
  for (const worker of workers) {
    fields(worker,['id','role','task','reviewers']);
    addWorker(run,worker,'assign',at);
  }
  return run;
}

// A team slot and an underlying Codex thread have different lifetimes.
// Only the coordinator can attest to a host response. Do not infer closure.
function release(run,id,text,resource='unconfirmed',at) {
  check(active(run,id)!=='C','The coordinator must stay until delivery.');
  check(['idle','closed','unconfirmed'].includes(resource),'Unknown resource state.');
  for (const t of Object.values(run.tasks)) {
    if (t.state==='accepted') continue;
    check(t.owner!==id || t.state==='review','Submit the work or hand it off before release.');
    check(!t.reviewers.includes(id) || t.approvals.includes(id),'Reassign the pending reviews first.');
  }
  append(run,at,{action:'release',to:id,text,resource});
}

export function postTeam(run,input,at) {
  const {action,member,task,revision,round}=input;
  const text=description(input.text,'text');
  const only=(...names)=>fields(input,['runId','action','text','expectedSeq',...names]);
  function item() {
    const t=run.tasks[key(task)];
    check(t,'Unknown task.');
    return t;
  }
  function evidence() {
    return description(input.evidence,'evidence',800);
  }
  if (input.expectedSeq!==undefined)
    check(input.expectedSeq===run.events.length,'Stale sequence. Read the run before retrying.');
  switch (action) {
    case 'add_worker':
      only('member','role','reviewers');
      addWorker(run,{id:member,role:input.role,task:text,reviewers:input.reviewers},action,at);
      break;
    case 'add_verifier':
      only('member','role');
      addVerifier(run,{id:member,role:input.role},text,at);
      break;
    case 'set_reviewers': {
      only('task','reviewers');
      const t=item();
      check(t.state!=='accepted','Accepted tasks are locked.');
      const reviewers=panel(run,input.reviewers);
      check(reviewers.length!==t.reviewers.length || reviewers.some(id=>!t.reviewers.includes(id)),
        'The same review panel is already assigned.');
      // Changing an in-flight panel cannot drop a dissenting vote or silently
      // complete a task. The same submission goes through a new review round.
      append(run,at,{action,task,to:reviewers[0],targets:reviewers,reviewers,text,
        revision:t.revision,round:t.round+(t.state==='review'?1:0)});
      break;
    }
    case 'submit': {
      only('task','member','evidence');
      const t=item();
      check(t.state==='working'||t.state==='revision','Expected an open task.');
      check(active(run,member,'worker')===t.owner,'Only the current owner may submit.');
      const reviewers=panel(run,t.reviewers,true);
      append(run,at,{action,task,from:member,to:reviewers[0]||'C',...(reviewers.length?{targets:reviewers}:{}),
        text,evidence:evidence(),revision:t.revision+1,round:t.round+1});
      break;
    }
    case 'accept':
    case 'reject': {
      only('task','member','revision','round','evidence');
      const t=item();
      check(t.state==='review' && t.revision===revision && t.round===round,
        'Review the pending revision and current round.');
      check(t.reviewers.includes(active(run,member,'verifier')),'Reviewer is not on this task.');
      check(!t.approvals.includes(member),'This reviewer already voted.');
      const to=action==='reject' && run.members[t.owner].status==='active' ? t.owner : 'C';
      append(run,at,{action,task,from:member,to,text,evidence:evidence(),revision,round,
        votes:action==='accept'?t.approvals.length+1:0,required:t.reviewers.length});
      break;
    }
    case 'handoff': {
      only('task','member','role','resource');
      const t=item();
      check(t.state==='revision'||t.state==='working','Only unfinished work can be handed off.');
      const to=fresh(run,member), role=description(input.role,'role',64), previous=t.owner;
      check(input.resource===undefined || ['idle','closed','unconfirmed'].includes(input.resource),
        'Unknown resource state.');
      append(run,at,{action,task,to,role,previous,text,revision:t.revision});
      if (run.members[previous].status==='active') release(run,previous,text,input.resource,at);
      break;
    }
    case 'note': {
      only('task','member','to');
      const from=member===undefined?'C':active(run,member);
      const t=task===undefined?null:item();
      const to=input.to??(from==='C' && t && run.members[t.owner].status==='active'?t.owner:from==='C'?'all':'C');
      if (to!=='all') active(run,to);
      check(from!==to,'Select another recipient.');
      append(run,at,{action,from,to,text,...(t?{task,revision:t.revision}:{})});
      break;
    }
    case 'release':
      only('member','resource');
      release(run,member,text,input.resource,at);
      break;
    case 'finish':
      only();
      check(Object.values(run.tasks).every(t=>t.state==='accepted'),'Every task requires independent approval.');
      for (const [id,m] of Object.entries(run.members)) {
        if (id!=='C' && m.status==='active') release(run,id,'Team assignment complete.','unconfirmed',at);
      }
      append(run,at,{action:'done',to:'all',text});
      break;
    default:
      throw new Error('Unknown team action.');
  }
  return run;
}
