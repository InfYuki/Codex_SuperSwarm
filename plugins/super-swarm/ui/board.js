'use strict';
const $ = id => document.getElementById(id);
const payload = JSON.parse($('payload').textContent);
let run = payload.run;
const sample = () => run.runId === 'demo';
// Open a replay on its first return, where the difference between A and B is visible.
let cursor = payload.mode==='live' ? run.events.length :
  run.events.find(e=>e.action==='reject')?.seq ?? run.events.length;
let filter = '', reviewing = false, telemetry=false, timer, following = true;
const isLive=()=>!sample()&&(payload.mode==='mcp'&&!run.done||payload.mode==='live'&&!payload.ended);
const names = {C:'协调者', A:'执行者 A', B:'执行者 B', V:'验收者', all:'全体'};
const actions = {assign:'派工',note:'备注',submit:'提交',accept:'通过',reject:'退回',done:'已交付'};
const icons = {
  C:'M12 3l9 5-9 5-9-5z M3 12l9 5 9-5 M3 16l9 5 9-5',
  A:'M4 19V9 M10 19V4 M16 19v-6 M22 19V7',
  B:'M3 6h7m4 0h7M3 12h2m4 0h12M3 18h10m4 0h4 M10 4h4v4h-4zM5 10h4v4H5zM13 16h4v4h-4z',
  V:'M12 2l8 3v6q0 7-8 11-8-4-8-11V5z M8 12l3 3 5-6',
  prev:'M6 5v14 M18 6l-8 6 8 6z', next:'M18 5v14M6 6l8 6-8 6z',
  play:'M7 4l13 8-13 8z', pause:'M8 5v14M16 5v14', again:'M4 11a8 8 0 1 1 2 7M4 4v7h7'
};
function el(tag, cls, text) {
  const n=document.createElement(tag);
  if(cls)n.className=cls;
  if(text!=null)n.textContent=text;
  return n;
}
function svg(tag, attrs) {
  const node=document.createElementNS('http://www.w3.org/2000/svg',tag);
  for(const [key,value] of Object.entries(attrs))node.setAttribute(key,value);
  return node;
}
function icon(name) {
  const node=svg('svg',{viewBox:'0 0 24 24',width:18,height:18,fill:name==='play'?'currentColor':'none',
    stroke:'currentColor','stroke-width':name==='pause'?3:1.8,'stroke-linecap':'round','stroke-linejoin':'round','aria-hidden':true});
  node.append(svg('path',{d:icons[name]}));
  return node;
}
function avatar(id) {
  const a=el('span','avatar');a.append(icon(id));return a;
}
for (const id of ['C','A','B','V']) {
  const b=el('button','member'); b.dataset.id=id;b.id='member'+id;
  const info=el('div');
  info.append(el('strong','',names[id]),el('small'));
  b.append(avatar(id),info);
  b.onclick=()=>{telemetry=false;filter=filter===id?'':id;render()};
  $('nodes').append(b);
}
const visibleEvents=()=>run.events.slice(0,cursor);
function draw() {
  const routes=document.querySelector('.routes'), box=$('graph').getBoundingClientRect();
  if(!box.width)return;
  const edges=visibleEvents(), last=edges.at(-1);
  routes.replaceChildren();
  const center=id=>{
    const r=$('member'+id).getBoundingClientRect();
    return {x:r.x-box.x+r.width/2,y:r.y-box.y+r.height/2,w:r.width,h:r.height};
  };
  const c=center('C'), v=center('V');
  function line(d, from, to, pair=false) {
    const touches=e=>e.from===from&&e.to===to || pair&&e.to===from&&e.from===to;
    const hot=touches(last);
    const route=svg('path',{d,class:hot ? 'hot '+(last.action==='reject'?'back':'') : edges.some(touches)?'path':''});
    routes.append(route);
    if(hot) {
      const len=route.getTotalLength(), a=route.getPointAtLength(len*.5), b=route.getPointAtLength(len*.5+1);
      const angle=Math.atan2(b.y-a.y,b.x-a.x)*180/Math.PI+(last.from===to?180:0);
      routes.append(svg('polygon',{points:'-5,-5 5,0 -5,5',transform:'translate('+a.x+' '+a.y+') rotate('+angle+')',
        fill:last.action==='reject'?'#ffaf78':'#87f2ce'}));
    }
  }
  for(const id of ['A','B']) {
    const p=center(id);
    line('M'+c.x+' '+c.y+' C'+p.x+' '+c.y+' '+p.x+' '+c.y+' '+p.x+' '+p.y,'C',id);
    line('M'+p.x+' '+p.y+' C'+p.x+' '+v.y+' '+p.x+' '+v.y+' '+v.x+' '+v.y,id,'V',true);
  }
  line('M'+v.x+' '+(v.y-v.h/2)+' V'+(c.y+c.h/2),'V','C');
}
function elapsed(event) {
  const s=Math.max(0,Math.floor((event.at-run.events[0].at)/1000));
  return String(Math.floor(s/60)).padStart(2,'0')+':'+String(s%60).padStart(2,'0');
}
function renderFeed(events) {
  const feed=$('feed');
  const open=new Set([...feed.querySelectorAll('details[open]')].map(d=>d.dataset.seq));
  feed.replaceChildren();
  $('count').textContent=events.length;
  $('messages').setAttribute('aria-pressed',!reviewing&&!telemetry);
  $('proof').setAttribute('aria-pressed',reviewing);
  $('runtime').hidden=!payload.activity;
  $('runtime').setAttribute('aria-pressed',telemetry);
  if(telemetry){
    const states={started:'已启动',interacted:'收到跟进',completed:'本轮完成',active:'活跃',idle:'空闲',running:'运行中',interrupted:'已中断',errored:'异常'};
    feed.append(el('div','stream-head','App Server · 全程事件 · 按首次出现顺序编号'));
    for (const a of payload.activity){
      const row=el('div','telemetry');
      row.append(el('span','role',a.agent),el('span','',states[a.kind]||a.kind),el('span','time',elapsed(a)));
      feed.append(row);
    }
    if(!payload.activity.length)feed.append(el('p','empty','等待子代理事件…'));
    feed.scrollTop=feed.scrollHeight;
    return;
  }
  const list=events.filter(e=>(!filter||e.task===filter||e.to===filter||e.from===filter||e.to==='all')&&(!reviewing||e.evidence));
  if(!list.length)feed.append(el('p','empty',reviewing?'当前进度下还没有相关验收证据。':'当前成员还没有消息。'));
  for (const e of list) {
    const item=el('article','entry '+e.action+(e.seq===cursor?' current':''));
    item.dataset.id=e.from;
    const msg=el('div','msg'),by=el('div','by'),from=el('span','author',names[e.from]);
    from.append(el('span','to','→ '+names[e.to]));
    const badge=(e.action==='accept'?e.task+' ':'')+actions[e.action]+(e.revision?' · v'+e.revision:'');
    by.append(from,el('span','tag '+e.action,badge),
      el('span','time','#'+String(e.seq).padStart(2,'0')+' · '+elapsed(e)));
    msg.append(by,el('p','',e.text));
    if(e.evidence) {
      const proof=el('div','evidence',e.evidence);
      if(reviewing)msg.append(proof);
      else {
        const d=el('details');d.dataset.seq=String(e.seq);
        d.append(el('summary','','查看依据'),proof);d.open=open.has(d.dataset.seq);
        msg.append(d);
      }
    }
    item.append(avatar(e.from),msg);feed.append(item);
  }
  feed.scrollTop=feed.scrollHeight;
}
function render() {
  const events=visibleEvents(), last=events.at(-1), done=last.action==='done';
  const stages={A:'待分派',B:'待分派'};
  const tag={assign:'执行中',submit:'待验收',reject:'待修订',accept:'已通过'};
  for (const event of events)if(event.task&&tag[event.action])stages[event.task]=tag[event.action];
  const passed=Object.values(stages).filter(v=>v==='已通过').length;
  const rejected=Object.keys(stages).filter(k=>stages[k]==='待修订');
  const checking=Object.values(stages).includes('待验收');
  const pending=rejected.length>0;
  const states={...stages,C:done?'已交付':passed===2?'汇总中':pending?'跟进返工':'协调中',
    V:passed===2?'复核通过':checking?'验收中':pending?'等待修订':'等待提交'};
  $('source').textContent=sample()?'模拟回放':payload.mode==='mcp'?'MCP · 任务记录':isLive()?'Codex · 实时':'Codex · 实测回放';
  $('source').className=sample()?'':'online';
  $('title').textContent=run.title;
  $('reference').textContent='SWARM  /  '+(sample()?'DEMO 01':run.runId==='recorded'?'NATIVE':run.runId.slice(0,8).toUpperCase());
  $('phase').textContent=done?'已交付':pending?'定向返工':checking?'独立验收':passed===2?'验收完成':'并行执行';
  $('phase').className=done?'accept':pending?'reject':'';
  $('counter').textContent=passed+' / 2 已通过';
  $('watch').textContent=done?'无待处理任务':pending?'等待 '+rejected.join('、')+' 修订'+(passed?' · 保留已通过项':''):
    checking?'存在待核验的提交':passed===2?'两项验收通过':'跟踪任务提交';
  $('summary').textContent='当前消息  ·  '+names[last.from]+' → '+names[last.to];
  $('caption').textContent=sample()?'固定样本 · 不调用模型 · 节点显示任务状态':
    payload.mode==='mcp'?'协调者登记的任务状态 · 不代表进程是否在线':
      '真实子代理 · 固定测试样本 · 节点显示任务状态';
  for (const [id,state] of Object.entries(states)) {
    const node=$('member'+id);
    node.setAttribute('aria-pressed',filter===id);
    node.className='member'+(state.includes('通过')||done?' ok':state==='待修订'?' retry':'');
    node.querySelector('small').textContent=state;
    node.title=run.tasks[id]?.name || (id==='V'?'核验提交与证据':'派工与汇总');
  }
  $('hint').hidden=!!filter;$('resetFilter').hidden=!filter;
  renderFeed(events);draw();
  const total=run.events.length;
  $('prev').disabled=cursor===1;$('next').disabled=cursor===total;
  $('latest').textContent=isLive()?'跟随':'到结尾';
  $('slider').max=total;$('slider').value=cursor;
  $('slider').style.setProperty('--pct',100*(cursor-1)/(total-1)+'%');
  $('position').textContent=cursor+' / '+total;
  $('ticks').replaceChildren(...run.events.map((e,i)=>{
    const tick=el('span',e.action);tick.style.left=(i/(total-1)*100)+'%';return tick;
  }));
  updatePlay();
}
function updatePlay() {
  const end=cursor===run.events.length;
  $('play').setAttribute('aria-label',timer?'暂停':end?'重新播放':'播放');
  $('play').replaceChildren(icon(timer?'pause':end?'again':'play'));
}
function pause(){clearInterval(timer);timer=null;updatePlay()}
function go(n,follow=false) {
  pause();following=follow;cursor=Math.max(1,Math.min(run.events.length,n));render();
}
$('prev').append(icon('prev'));$('next').append(icon('next'));
$('prev').onclick=()=>go(cursor-1);$('next').onclick=()=>go(cursor+1);
$('slider').oninput=e=>go(e.target.valueAsNumber);
$('latest').onclick=()=>go(run.events.length,true);
$('resetFilter').onclick=()=>{filter='';render()};
$('messages').onclick=()=>{telemetry=false;reviewing=false;render()};
$('proof').onclick=()=>{telemetry=false;reviewing=true;render()};
$('runtime').onclick=()=>{telemetry=true;reviewing=false;filter='';render()};
$('play').onclick=()=>{
  if(timer){pause();return}
  following=false;
  if(cursor===run.events.length)cursor=1;
  timer=setInterval(()=>{
    if(cursor<run.events.length)cursor++;
    if(cursor===run.events.length)pause();
    render();
  },1550);
  render();
};
new ResizeObserver(draw).observe($('graph'));
render();

if(payload.mode==='live') {
  let misses=0;
  async function pull(){
    try{
      const response=await fetch('state',{cache:'no-store'});
      if(!response.ok)throw new Error('offline');
      const state=await response.json();
      misses=0;
      const updated=state.run.events.length!==run.events.length || state.activity.length!==payload.activity.length;
      payload.ended=state.ended;payload.activity=state.activity;run=state.run;
      if(following)cursor=run.events.length;
      if(updated||payload.ended)render();
    } catch {
      if(++misses>=3){
        $('notice').textContent='本地运行已断开，显示最后一次记录。完整回放请打开导出的 HTML。';
        $('notice').hidden=false;
        $('source').textContent='Codex · 已断开';
        return;
      }
    }
    if(!payload.ended)setTimeout(pull,850);
  }
  if(!payload.ended)pull();
}

// Only talk to the embedding host. Never select a different run based on recency.
if(payload.mode==='mcp' && window.parent!==window) {
  let ready=false, request=0, binding='', inflight=0, timeout;
  const tell=message=>window.parent.postMessage({jsonrpc:'2.0',...message},'*');
  function notice(text=''){$('notice').hidden=!text;$('notice').textContent=text}
  function refresh() {
    if(!ready||!binding||inflight)return;
    inflight=++request;
    tell({id:inflight,method:'tools/call',params:{name:'swarm_read',arguments:{runId:binding}}});
    timeout=setTimeout(()=>{inflight=0;notice('读取超时，请检查连接后重试。')},8000);
  }
  function bind(id){
    if(!/^[a-f0-9]{32}$/.test(id))return;
    binding=id;clearTimeout(timeout);inflight=0;refresh();
  }
  function display(data) {
    if(!data||data.runId!==binding||!Array.isArray(data.events)||data.events.length<2)return;
    notice();
    if (data.runId===run.runId && data.events.length<=run.events.length)return;
    const changed=data.runId!==run.runId;
    run=data;
    if(changed){filter='';$('connection').hidden=true;go(data.events.length,true)}
    else{if(following)cursor=data.events.length;render()}
  }
  $('bind').hidden=false;
  $('bind').onclick=()=>{$('connection').hidden=!$('connection').hidden;if(!$('connection').hidden)$('connection').querySelector('input').focus()};
  const field=$('connection').querySelector('input');
  function connect(){
    field.value=field.value.trim();
    if(field.reportValidity())bind(field.value);
  }
  $('connection').querySelector('button').onclick=connect;
  field.onkeydown=e=>{if(e.key==='Enter'){e.preventDefault();connect()}};
  window.addEventListener('message',e=>{
    const msg=e.data;
    if(e.source!==window.parent||msg?.jsonrpc!=='2.0')return;
    if(msg.id==='start' && msg.result&&!ready){
      ready=true;tell({method:'ui/notifications/initialized',params:{}});refresh();
    } else if(msg.id==='start'&&msg.error) {
      notice('宿主未能初始化面板，当前仅显示示例。');
    } else if(msg.method==='ui/notifications/tool-input') {
      const id=msg.params?.arguments?.runId;if(id)bind(id);
    } else if(msg.method==='ui/notifications/tool-result') {
      const data=msg.params?.structuredContent;
      if(!binding&&/^[a-f0-9]{32}$/.test(data?.runId))binding=data.runId;
      display(data);
    } else if(inflight&&msg.id===inflight){
      clearTimeout(timeout);inflight=0;
      if(msg.error||msg.result?.isError||!msg.result?.structuredContent) {
        binding='';notice('无法读取该运行，请检查 ID 或工具授权。仍展示上一次成功加载的内容。');
      } else display(msg.result.structuredContent);
    } else if(msg.method==='ui/resource-teardown'&&msg.id!=null){
      clearInterval(poll);clearTimeout(timeout);pause();tell({id:msg.id,result:{}});
    }
  });
  tell({id:'start',method:'ui/initialize',params:{
    appInfo:{name:'SuperSwarm',version:'0.1.0'},appCapabilities:{},protocolVersion:'2026-01-26'}});
  const poll=setInterval(()=>{if(!document.hidden&&(!run.done||binding!==run.runId))refresh()},3000);
}
