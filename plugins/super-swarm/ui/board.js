// Standalone exports, the loopback server and the MCP App share the same views.
let cursor=payload.mode==='live'?run.events.length:
  run.events.find(e=>e.action==='reject')?.seq ?? run.events.length;
let filter='', reviewing=false, telemetry=false, timer, following=true, disconnected=false;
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
function showMember(id) {
  pause();
  filter=id;telemetry=false;reviewing=false;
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

function renderOverview(events,{passed,states,watch,phase}) {
  $('goal').textContent=run.title;
  $('watch').textContent=watch;
  $('phase').textContent=phase;
  $('phase').className=phase==='已交付'?'ok':phase==='定向返工'?'retry':'';
  $('counter').textContent=passed+' / 2 已通过';
  const open=new Set([...$('threads').querySelectorAll('details[open]')].map(d=>d.dataset.id));
  const meters=document.querySelectorAll('.meter span');
  $('threads').replaceChildren();
  for (const [i,id] of ['A','B'].entries()) {
    const state=states[id];
    meters[i].className=i<passed?'ok':'';
    const thread=el('details'), head=el('summary');
    thread.dataset.id=id;thread.open=open.has(id);
    head.append(avatar(id),el('b','',run.tasks[id].name),el('span','state '+statusClass(state),state),icon('right'));
    thread.append(head);
    const history=events.filter(e=>e.task===id);
    for (const e of history) {
      const row=el('div','step');
      row.append(el('span','num time','#'+e.seq),badge(e),el('span','',e.text));
      thread.append(row);
    }
    const jump=el('button','jump',history.length?'查看相关消息 ('+history.length+')':'尚未派工');
    jump.disabled=!history.length;
    if (history.length) jump.append(icon('right'));
    jump.onclick=()=>showMember(id);
    thread.append(jump);
    $('threads').append(thread);
  }
  $('team').replaceChildren();
  for (const id of roles) {
    const b=el('button');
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
  const groups=[['协调',['C']],['执行',['A','B']],['验收',['V']]];
  for (const [name,ids] of groups) {
    const group=el('div','people');
    for (const id of ids) {
      const task=run.tasks[id]?.name || (id==='V'?'独立复核提交和验收依据':'分派任务并汇总交付');
      const related=events.filter(e=>relates(e,id));
      const last=related.at(-1);
      if (!matches('memberSearch',[stars[id],names[id],states[id],task])) continue;
      const b=el('button','person');
      const info=el('span','detail'), title=el('span','line');
      title.append(el('b','',stars[id]),el('span','role',names[id]),el('span','state '+statusClass(states[id]),states[id]));
      info.append(title,el('span','assignment',task));
      if (last) info.append(el('span','excerpt','#'+last.seq+'  '+last.text));
      b.append(avatar(id),info,icon('right'));
      b.onclick=()=>showMember(id);
      b.title='查看'+stars[id]+'的相关消息';
      group.append(b);
    }
    if (group.childElementCount) roster.append(el('h2','',name),group);
  }
  if (!roster.childElementCount) roster.append(el('p','empty','没有匹配的成员'));
}
function renderActivity(feed) {
  const states={started:'已启动',interacted:'收到跟进',completed:'本轮完成',active:'活跃',idle:'空闲',running:'运行中',interrupted:'已中断',errored:'异常'};
  feed.append(el('p','explain','App Server 全程记录，按子代理首次出现顺序编号。'));
  for (const a of payload.activity) {
    const state=states[a.kind]||a.kind;
    if (!matches('boardSearch',[a.agent,state,a.kind])) continue;
    const row=el('div','telemetry');
    row.append(el('span','num',a.agent),el('span','',state),el('span','num time',elapsed(a)));
    feed.append(row);
  }
  if (feed.childElementCount===1) feed.append(el('p','empty',payload.activity.length?'没有匹配的事件':'等待子代理事件…'));
}
function renderFeed(events) {
  const feed=$('feed');
  const opened=new Set([...feed.querySelectorAll('details[open]')].map(d=>d.dataset.seq));
  feed.replaceChildren();
  $('messages').setAttribute('aria-pressed',!reviewing&&!telemetry);
  $('proof').setAttribute('aria-pressed',reviewing);
  $('runtime').hidden=!payload.activity;
  $('runtime').setAttribute('aria-pressed',telemetry);
  $('boardSearch').placeholder=telemetry?'搜索运行事件':'搜索消息、成员或依据';
  $('boardSearch').setAttribute('aria-label',$('boardSearch').placeholder);
  $('resetFilter').hidden=!filter;
  if (filter) {
    $('resetFilter').replaceChildren(names[filter],icon('close'));
    $('resetFilter').setAttribute('aria-label','清除筛选 · '+names[filter]);
  }
  if (telemetry) return renderActivity(feed);
  for (const e of events) {
    if (!relates(e,filter) || reviewing && !e.evidence) continue;
    if (!matches('boardSearch',[e.text,e.evidence,'#'+e.seq,actions[e.action],names[e.from],
      names[e.to],stars[e.from],stars[e.to],names[e.task],e.revision?'v'+e.revision:''])) continue;
    const item=el('article','entry '+e.action+(e.seq===cursor?' current':''));
    const msg=el('div','detail'), by=el('div','line');
    const from=el('button','author',stars[e.from]);
    from.onclick=()=>showMember(e.from);
    from.title=names[e.from]+' · 查看相关消息';
    const to=el('span','to',stars[e.to]||names[e.to]);
    to.title=names[e.to];
    by.append(from,el('span','role',names[e.from]),icon('arrow'),to,badge(e),
      el('span','num time','#'+e.seq+' · '+elapsed(e)));
    msg.append(by,el('p','',e.text));
    if (e.evidence) {
      const proof=el('div','evidence',e.evidence);
      if (reviewing) msg.append(proof);
      else {
        const d=el('details'),summary=el('summary');
        summary.append(icon('proof'),'查看依据',icon('down'));
        d.dataset.seq=String(e.seq);
        const matchEvidence=$('boardSearch').value.trim() && matches('boardSearch',[e.evidence]);
        d.append(summary,proof);d.open=!!matchEvidence || opened.has(d.dataset.seq);
        msg.append(d);
      }
    }
    item.append(avatar(e.from),msg);feed.append(item);
  }
  if (!feed.childElementCount) feed.append(el('p','empty',$('boardSearch').value?'没有匹配的消息':
    reviewing?'当前进度下还没有相关验收证据。':'当前成员还没有消息。'));
}
$('memberSearch').oninput=()=>{
  const events=visibleEvents();
  renderMembers(events,snapshot(events).states);
};
$('boardSearch').oninput=()=>{renderFeed(visibleEvents());board.scrollTop=0};
$('resetFilter').onclick=()=>{filter='';renderFeed(visibleEvents())};
for (const mode of ['messages','proof','runtime']) $(mode).onclick=()=>{
  if (telemetry!==(mode==='runtime')) $('boardSearch').value='';
  telemetry=mode==='runtime'; reviewing=mode==='proof';
  if (telemetry) filter='';
  renderFeed(visibleEvents());
  board.scrollTop=0;
};

// Keep the connection state separate from the playback position.
function renderSource() {
  const live=isLive();
  $('source').textContent=sample()?'模拟回放':disconnected?'已断开':live?(following?'实时':'回看'):
    payload.mode==='mcp'?'任务记录':'协作回放';
  $('source').className=disconnected?'offline':live&&following?'online':'';
  $('latest').replaceChildren(live?'跟随':'到结尾',icon('end'));
  $('latest').disabled=live?following:cursor===run.events.length;
  $('reference').textContent=sample()?'内置示例':run.runId==='recorded'?'Codex · '+(live?'实时记录':'实测记录'):
    'ID '+run.runId.slice(0,8).toUpperCase();
}
function render() {
  const events=visibleEvents(), last=events.at(-1), total=run.events.length;
  const info=snapshot(events);
  const offset=board.scrollTop;
  const tail=activeTab==='board' && board.scrollHeight-offset-board.clientHeight<30;
  $('title').textContent=run.title;
  $('title').title=run.title;
  $('count').textContent=cursor;
  renderSource();
  renderOverview(events,info);
  renderMembers(events,info.states);
  renderFeed(events);
  if (activeTab==='board') board.scrollTop=tail ? board.scrollHeight : offset;
  renderMap(last,info.states);
  $('prev').disabled=cursor===1; $('next').disabled=cursor===total;
  $('slider').max=total; $('slider').value=cursor;
  $('slider').style.setProperty('--pct',100*(cursor-1)/(total-1)+'%');
  $('slider').setAttribute('aria-valuetext','第 '+cursor+' 条，共 '+total+' 条');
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
  $('play').title=timer?'暂停':end?'重新播放':'播放';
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
        $('notice').textContent='本地运行已断开，显示最后一次记录。完整回放请打开导出的 HTML。';
        $('notice').hidden=false;
        renderSource();
        return;
      }
    }
    if (!payload.ended) setTimeout(pull,850);
  }
  if (!payload.ended) pull();
}
