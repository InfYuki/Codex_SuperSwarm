// A stable star belongs to a member for their entire history. Replaying an
// earlier turn can only remove a suffix of the roster, never renumber a star.
const constellations={
  worker:[['天狼星','Sirius'],['织女星','Vega'],['牛郎星','Altair'],['北河三','Pollux'],
    ['天津四','Deneb'],['参宿七','Rigel'],['轩辕十四','Regulus'],['南河三','Procyon'],
    ['角宿一','Spica'],['毕宿五','Aldebaran'],['老人星','Canopus'],['水委一','Achernar']],
  verifier:[['大角星','Arcturus'],['心宿二','Antares'],['北河二','Castor'],['五车二','Capella'],
    ['北落师门','Fomalhaut'],['参宿四','Betelgeuse'],['天枢','Dubhe'],['开阳','Mizar']]
};
let currentTeam;
function teamAliases(id) {
  const m=currentTeam?.members[id];
  if (!m) return '';
  const kinds={coordinator:'roleC',verifier:'reviewRole',worker:'workerRole'};
  return [id,both(kinds[m.kind]),...currentTeam.labels[id],m.role,exampleText(m.role)].join(' ');
}
function teamSnapshot(events) {
  const team=events.reduce(applyTeamEvent,{members:{},tasks:{},done:false});
  const {members,tasks,done}=team;
  const items=Object.values(tasks);
  const passed=items.filter(t=>t.state==='accepted').length;
  const review=items.filter(t=>t.state==='review');
  const rework=items.filter(t=>t.state==='revision');
  const unstaffed=review.filter(t=>!t.reviewers.length);
  const missingOwner=rework.some(t=>members[t.owner].status==='released');
  const ready=passed>0 && passed===items.length;
  const states={C:done?'done':ready?'summary':rework.length?'rework':'coordinating'};
  const taskStates={};
  const watch=done?t('teamDone',passed):ready?t('teamReady'):!items.length?t('initial'):
    missingOwner?t('teamTransfer'):rework.length?t('teamRework',rework.length):
    unstaffed.length?t('teamUnstaffed',unstaffed.length):review.length?t('teamReview',review.length):t('watchWork');
  const phase=done?'done':ready?'reviewed':!items.length?'assembling':rework.length?'targeted':
    review.length?'checking':items.length>1?'parallel':'inProgress';
  for (const [key,item] of Object.entries(tasks)) {
    const state=item.state==='accepted'?'approved':item.state==='review'?
      (item.reviewers.length?'pending':'needsReviewers'):
      item.state==='revision' && members[item.owner].status==='released'?'needsOwner':item.state;
    taskStates[key]=state;
    states[item.owner]=state;
  }
  const count={worker:0,verifier:0};
  const labels={C:strings.starC};
  for (const [id,m] of Object.entries(members)) {
    if (id==='C') continue;
    labels[id]=constellations[m.kind][count[m.kind]++]||strings.starFallback.map(s=>s+id);
    if (m.status==='released') states[id]='released';
    else if (m.kind==='worker' && !states[id]) states[id]='handedOff';
    else if (m.kind==='verifier') {
      const assigned=items.filter(t=>t.reviewers.includes(id));
      const pending=assigned.filter(t=>t.state==='review');
      states[id]=pending.some(t=>!t.approvals.includes(id))?'verifying':
        pending.length?'held':assigned.some(t=>t.state==='revision')?'waitingEdit':
        assigned.some(t=>t.state==='working')?'waitingSubmit':assigned.length?'verified':'waitingReview';
    }
  }
  return {...team,states,passed,taskStates,watch,phase,labels};
}

function prepareRoster(info) {
  const isTeam=dynamic();
  document.body.classList.toggle('dynamic',isTeam);
  currentTeam=isTeam?info:null;
  roles=isTeam?Object.keys(info.members):classicRoles;
  for (const id of roles) {
    stars[id]=isTeam?info.labels[id][language==='en'?1:0]:t('star'+id);
    names[id]=isTeam && id!=='C'?displayText(info.members[id].role):t('role'+id);
  }
  if (!roles.includes(filter)) filter='';
  if (!isTeam || !Object.hasOwn(info.tasks,taskFilter)) taskFilter='';
  $('memberCount').textContent=roles.length;
  $('peopleHint').textContent=t(isTeam?'peopleHint':'taskHint');
  $('teamStats').hidden=!isTeam;
  $('rationale').hidden=!info.rationale;
  $('rationale').textContent=info.rationale?displayText(info.rationale):'';
  $('replayTeam').hidden=!(isTeam && (sample()||run.done));
  if (isTeam) {
    const out=roles.filter(id=>info.states[id]==='released').length;
    const count=t('activeTeam',roles.length-out,out);
    $('teamStats').textContent=count;
    $('memberCount').title=count;
  } else $('memberCount').removeAttribute('title');
}

function explainTask(item) {
  const info=el('div','review-info');
  function line(label,value) {
    const row=el('div');
    row.append(el('span','',t(label)),el('span','',value));
    info.append(row);
  }
  line('assignedBy',names[item.owner]+' · '+stars[item.owner]);
  const panel=item.reviewers.map(id=>names[id]+(item.approvals.includes(id)?' ✓':''));
  line('panelBy',panel.length?panel.join(' / '):t('noPanel'));
  if (item.round && panel.length)
    info.append(el('small','',t('panelVote',item.round,item.approvals.length,panel.length)));
  return info;
}

function teamGroups() {
  const active=kind=>roles.filter(id=>currentTeam.members[id].kind===kind && currentTeam.states[id]!=='released');
  return [['coordination',['C']],['execution',active('worker')],['verification',active('verifier')],
    ['retiredGroup',roles.filter(id=>currentTeam.states[id]==='released')]];
}

function memberDetail(id,events) {
  if (!dynamic()) {
    const task=run.tasks[id]?.name;
    return {text:task?displayText(task):t(id==='V'?'verifyTask':'coordinateTask'),
      keywords:task?[task,exampleText(task)]:[both(id==='V'?'verifyTask':'coordinateTask')]};
  }
  const member=currentTeam.members[id];
  const tasks=Object.values(currentTeam.tasks);
  const work=member.kind==='verifier'?tasks.filter(t=>t.reviewers.includes(id)).map(t=>t.name):
    tasks.filter(t=>t.owner===id).map(t=>t.name);
  if (member.kind==='worker' && !work.length) {
    const original=events.find(e=>e.to===id && ['assign','add_worker','handoff'].includes(e.action));
    if (original) work.push(currentTeam.tasks[original.task].name);
  }
  const description=id==='C'?'coordinateTask':'checkScope';
  const resource=member.resource==='idle'?'idleThread':member.resource;
  const text=work.length?work.map(displayText).join(' · '):t(description);
  return {text,keywords:[...work,...work.map(exampleText),...(!work.length?[both(description)]:[]),resource?both(resource):''],
    resource:resource?t(resource):''};
}

function targetLabel(e,titles=false) {
  const recipients=e.targets?.length?e.targets:[e.to];
  return recipients.map(id=>titles?names[id]:stars[id]||names[id]).join(' + ');
}
