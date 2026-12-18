// Standalone exports, the loopback server and the MCP App share the same views.
let cursor=payload.mode==='live'?run.events.length:
  run.events.find(e=>e.action==='reject')?.seq ?? run.events.length;
let filter='', taskFilter='', reviewing=false, telemetry=false, timer, following=true, disconnected=false;
let activeTab='graph';
let boardOpened=false;
const isLive=()=>!disconnected && !sample() &&
  (payload.mode==='mcp'&&!run.done || payload.mode==='live'&&!payload.ended);
const visibleEvents=()=>run.events.slice(0,cursor);
const tabs=Array.from(document.querySelectorAll('[role="tab"]'));
const board=$('panel-board');
$('version').textContent='v'+payload.version;
$('version').hidden=payload.mode==='mcp';

function showTab(name,focus=false) {
  if (name!=='graph' && document.body.classList.contains('immersive')) focusChart(false);
  activeTab=name;
  for (const tab of tabs) {
    const selected=tab.id==='tab-'+name;
    tab.setAttribute('aria-selected',selected);
    tab.tabIndex=selected?0:-1;
    $(tab.getAttribute('aria-controls')).hidden=!selected;
    if (selected && focus) tab.focus();
  }
  if (name==='graph') draw();
  if (name==='board' && !boardOpened) {
    boardOpened=true;
    board.scrollTop=board.scrollHeight;
  }
}
tabs.forEach((tab,i)=>{
  const select=index=>showTab(tabs[index].id.slice(4),true);
  tab.onclick=()=>select(i);
  tab.onkeydown=e=>{
    const index={Home:0, End:tabs.length-1, ArrowLeft:(i+tabs.length-1)%tabs.length, ArrowRight:(i+1)%tabs.length}[e.key];
    if (index!=null) {e.preventDefault();select(index)}
  };
});
function showMember(id,task='') {
  pause();
  filter=id;taskFilter=task;telemetry=false;reviewing=false;
  $('boardSearch').value='';
  showTab('board',true);
  renderFeed(visibleEvents());
  board.scrollTop=board.scrollHeight;
}
$('allMembers').onclick=()=>showTab('members',true);
$('summary').onclick=()=>{
  showMember('');
  const current=$('feed').querySelector('.current');
  if (current) {
    const detail=current.querySelector('details');
    if (detail) detail.open=true;
    board.scrollTop=board.scrollHeight;
  }
};

function renderOverview(events,{passed,states,watch,phase,taskStates}) {
  $('goal').textContent=displayText(run.title);
  $('watch').textContent=watch;
  $('phase').textContent=t(phase);
  $('phase').className=statusClass(phase);
  const tasks=dynamic()?currentTeam.tasks:run.tasks;
  const entries=Object.entries(tasks);
  $('counter').textContent=t('taskCount',passed,entries.length);
  const open=new Set([...$('threads').querySelectorAll('details[open]')].map(d=>d.dataset.id));
  const meter=$('meter');
  meter.replaceChildren();
  $('threads').replaceChildren();
  for (const [id,task] of entries) {
    const state=taskStates?.[id]||states[id];
    const owner=task.owner||id;
    meter.append(el('span',state==='approved'?'ok':''));
    const thread=el('details'), head=el('summary');
    thread.dataset.id=id;thread.open=open.has(id);
    head.append(avatar(owner),el('b','',displayText(task.name)),el('span','state '+statusClass(state),t(state)),icon('right'));
    thread.append(head);
    if (dynamic()) thread.append(explainTask(task));
    const history=events.filter(e=>e.task===id);
    for (const e of history) {
      const row=el('div','step');
      row.append(el('span','num time','#'+e.seq),badge(e),el('span','',displayText(e.text)));
      thread.append(row);
    }
    const jump=el('button','jump',history.length?t('related')+' ('+history.length+')':t('noAssignment'));
    jump.disabled=!history.length;
    if (history.length) jump.append(icon('right'));
    jump.onclick=()=>dynamic()?showMember('',id):showMember(id);
    thread.append(jump);
    $('threads').append(thread);
  }
  $('team').replaceChildren();
  for (const id of roles) {
    const b=el('button');
    if (dynamic()) {
      b.className=statusClass(states[id]);
      b.title=[stars[id],names[id],t(states[id])].join(' · ');
    }
    b.append(avatar(id),el('span','',stars[id]),el('small','',names[id]));
    b.onclick=()=>showMember(id);
    $('team').append(b);
  }
}

function matches(input,fields) {
  const query=$(input).value.toLowerCase().trim();
  return !query || fields.join(' ').toLowerCase().includes(query);
}
function renderMembers(events,states) {
  const roster=$('roster');
  roster.replaceChildren();
  const groups=dynamic()?teamGroups():[['coordination',['C']],['execution',['A','B']],['verification',['V']]];
  for (const [name,ids] of groups) {
    const group=el('div','people');
    for (const id of ids) {
      const detail=memberDetail(id,events);
      const related=events.filter(e=>relates(e,id));
      const last=related.at(-1);
      if (!matches('memberSearch',[aliases(id),both(states[id]),...detail.keywords])) continue;
      const b=el('button','person');
      const info=el('span','detail'), title=el('span','line');
      title.append(el('b','',stars[id]),el('span','role',names[id]),el('span','state '+statusClass(states[id]),t(states[id])));
      info.append(title,el('span','assignment',detail.text));
      if (detail.resource) info.append(el('small','resource',detail.resource));
      if (last) info.append(el('span','excerpt','#'+last.seq+'  '+displayText(last.text)));
      b.append(avatar(id),info,icon('right'));
      b.onclick=()=>showMember(id);
      b.title=t('memberTip',stars[id]);
      b.dataset.member=id;
      if (states[id]==='released') b.classList.add('retired');
      group.append(b);
    }
    if (group.childElementCount) roster.append(el('h2','',t(name)),group);
  }
  if (!roster.childElementCount) roster.append(el('p','empty',t('noMembers')));
}
function renderActivity(feed) {
  feed.append(el('p','explain',t('activityHint')));
  for (const a of payload.activity) {
    const known=Object.hasOwn(strings,a.kind);
    const state=known?t(a.kind):a.kind;
    if (!matches('boardSearch',[a.agent,known?both(a.kind):'',a.kind])) continue;
    const row=el('div','telemetry');
    row.append(el('span','num',a.agent),el('span','',state),el('span','num time',elapsed(a)));
    feed.append(row);
  }
  if (feed.childElementCount===1) feed.append(el('p','empty',t(payload.activity.length?'noActivity':'waitingActivity')));
}
function renderFeed(events) {
  const feed=$('feed');
  const opened=new Set([...feed.querySelectorAll('details[open]')].map(d=>d.dataset.seq));
  feed.replaceChildren();
  $('messages').setAttribute('aria-pressed',!reviewing&&!telemetry);
  $('proof').setAttribute('aria-pressed',reviewing);
  $('runtime').hidden=!payload.activity;
  $('runtime').setAttribute('aria-pressed',telemetry);
  $('boardSearch').placeholder=t(telemetry?'searchActivity':'searchBoard');
  $('boardSearch').setAttribute('aria-label',$('boardSearch').placeholder);
  $('resetFilter').hidden=!filter && !taskFilter;
  if (filter || taskFilter) {
    const title=filter?names[filter]:taskFilter;
    $('resetFilter').replaceChildren(el('span','excerpt',title),icon('close'));
    $('resetFilter').setAttribute('aria-label',t('clearFilter')+' · '+title);
  }
  if (telemetry) return renderActivity(feed);
  for (const e of events) {
    if (!relates(e,filter) || taskFilter && e.task!==taskFilter || reviewing && !e.evidence) continue;
    if (!matches('boardSearch',[e.text,e.evidence,exampleText(e.text),exampleText(e.evidence),'#'+e.seq,
      both(e.action),aliases(e.from),aliases(e.to),aliases(e.task),...(e.targets||[]).map(aliases),e.revision?'v'+e.revision:''])) continue;
    const item=el('article','entry '+e.action+(e.seq===cursor?' current':''));
    const msg=el('div','detail'), by=el('div','line');
    const from=el('button','author',stars[e.from]);
    from.onclick=()=>showMember(e.from);
    from.title=names[e.from]+' · '+t('related');
    const to=el('span','to',targetLabel(e));
    to.title=targetLabel(e,true);
    by.append(from,el('span','role',names[e.from]),icon('arrow'),to,badge(e),
      el('span','num time','#'+e.seq+' · '+elapsed(e)));
    msg.append(by,el('p','',displayText(e.text)));
    if (dynamic() && (e.round || e.resource || e.role || e.previous)) {
      const meta=[e.task,e.role?displayText(e.role):'',e.previous?t('previousOwner')+' · '+stars[e.previous]:'',
        e.round?t('roundLabel',e.round):'',e.resource?t(e.resource==='idle'?'idleThread':e.resource):''];
      msg.append(el('small','entry-meta',meta.filter(Boolean).join('  ·  ')));
    }
    if (e.evidence) {
      const proof=el('div','evidence',displayText(e.evidence));
      if (reviewing) msg.append(proof);
      else {
        const d=el('details'),summary=el('summary');
        summary.append(icon('proof'),t('viewProof'),icon('down'));
        d.dataset.seq=String(e.seq);
        const matchEvidence=$('boardSearch').value.trim() && matches('boardSearch',[e.evidence,exampleText(e.evidence)]);
        d.append(summary,proof);d.open=!!matchEvidence || opened.has(d.dataset.seq);
        msg.append(d);
      }
    }
    item.append(avatar(e.from),msg);feed.append(item);
  }
  if (!feed.childElementCount) feed.append(el('p','empty',t($('boardSearch').value?'noMessages':
    reviewing?'noProof':'noRelated')));
}
$('memberSearch').oninput=()=>{
  const events=visibleEvents();
  renderMembers(events,snapshot(events).states);
};
$('boardSearch').oninput=()=>{renderFeed(visibleEvents());board.scrollTop=0};
$('resetFilter').onclick=()=>{filter='';taskFilter='';renderFeed(visibleEvents())};
for (const mode of ['messages','proof','runtime']) $(mode).onclick=()=>{
  if (telemetry!==(mode==='runtime')) $('boardSearch').value='';
  telemetry=mode==='runtime'; reviewing=mode==='proof';
  if (telemetry) filter=taskFilter='';
  renderFeed(visibleEvents());
  board.scrollTop=0;
};

// Keep the connection state separate from the playback position.
function renderSource() {
  const live=isLive();
  $('source').textContent=t(sample()?'demo':disconnected?'offline':live?(following?'live':'history'):
    payload.mode==='mcp'?'runLog':'replay');
  $('source').className=disconnected?'offline':live&&following?'online':'';
  $('latest').replaceChildren(t(live?'follow':'end'),icon('end'));
  $('latest').disabled=live?following:cursor===run.events.length;
  $('reference').textContent=sample()?t('builtIn'):run.runId==='recorded'?'Codex · '+t(live?'liveLog':'recorded'):
    'ID '+run.runId.slice(0,8).toUpperCase();
}
function render() {
  const events=visibleEvents(), last=events.at(-1), total=run.events.length;
  const info=snapshot(events);
  prepareRoster(info);
  const offset=board.scrollTop;
  const tail=activeTab==='board' && board.scrollHeight-offset-board.clientHeight<30;
  $('title').textContent=displayText(run.title);
  $('title').title=$('title').textContent;
  $('count').textContent=cursor;
  renderSource();
  renderOverview(events,info);
  renderMembers(events,info.states);
  renderFeed(events);
  if (activeTab==='board') board.scrollTop=tail ? board.scrollHeight : offset;
  renderMap(last,info.states);
  $('prev').disabled=cursor===1; $('next').disabled=cursor===total;
  $('slider').max=total; $('slider').value=cursor;
  $('slider').style.setProperty('--pct',100*(cursor-1)/Math.max(1,total-1)+'%');
  $('slider').setAttribute('aria-valuetext',t('position',cursor,total));
  $('position').textContent=cursor+' / '+total;
  const ticks=$('ticks');
  if (ticks.dataset.total!==String(total)) {
    ticks.dataset.total=total;
    // Keep the rail legible even on runs with many notes and revisions.
    ticks.replaceChildren();
    if (total<=40) for (let i=1;i<total-1;i++) {
      const tick=el('span');
      tick.style.left=(i/(total-1)*100)+'%';ticks.append(tick);
    }
  }
  updatePlay();
}
function updatePlay() {
  const end=cursor===run.events.length;
  $('play').title=t(timer?'pause':end?'again':'play');
  $('play').setAttribute('aria-label',$('play').title);
  $('play').replaceChildren(icon(timer?'pause':end?'again':'play'));
}
function pause() {clearInterval(timer);timer=null;updatePlay()}
function go(n,follow=false) {
  pause();following=follow;cursor=Math.max(1,Math.min(run.events.length,n));render();
}
function play() {
  clearInterval(timer);
  following=false;
  if (cursor===run.events.length) cursor=1;
  timer=setInterval(()=>{
    if (cursor<run.events.length) cursor++;
    render();
    if (cursor===run.events.length) pause();
  },2000/Number($('speed').value));
  render();
}
$('prev').onclick=()=>go(cursor-1);
$('replayTeam').onclick=()=>{go(1);play()};
$('next').onclick=()=>go(cursor+1);
$('slider').oninput=e=>go(e.target.valueAsNumber);
$('latest').onclick=()=>go(run.events.length,true);
$('play').onclick=()=>timer?pause():play();
$('speed').onchange=()=>{if (timer) play()};
showTab('graph');
render();

if (payload.mode==='live') {
  let misses=0;
  async function pull() {
    try {
      const response=await fetch('state',{cache:'no-store'});
      if (!response.ok) throw new Error('offline');
      const state=await response.json();
      misses=0;
      const updated=state.run.events.length!==run.events.length || state.activity.length!==payload.activity.length;
      payload.ended=state.ended;payload.activity=state.activity;run=state.run;
      if (following) cursor=run.events.length;
      if (updated||payload.ended) render();
    } catch {
      if (++misses>=3) {
        disconnected=true;
        setNotice('localOffline');
        renderSource();
        return;
      }
    }
    if (!payload.ended) setTimeout(pull,850);
  }
  if (!payload.ended) pull();
}
