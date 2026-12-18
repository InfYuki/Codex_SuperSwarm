'use strict';
const $ = id => document.getElementById(id);
const payload = JSON.parse($('payload').textContent);
let run = payload.run;
const sample = () => run.runId === 'demo';
const classicRoles = ['C','A','B','V'];
let roles = classicRoles;
const dynamic = () => run.format===2;
const paths = {
  globe:'M22 12a10 10 0 1 1-20 0 10 10 0 1 1 20 0M2 12h20M12 2C6.6 7 6.6 17 12 22 17.4 17 17.4 7 12 2Z',
  overview:'M3 3h7v7H3zM14 3h7v7h-7zM3 14h7v7H3zM14 14h7v7h-7z',
  message:'M21 14a4 4 0 0 1-4 4H9l-5.5 3v-4A4 4 0 0 1 2 14V7a4 4 0 0 1 4-4h11a4 4 0 0 1 4 4zM7 9h9M7 13h6',
  people:'M2 20v-1a6 6 0 0 1 6-6h2a6 6 0 0 1 6 6v1M13 7a4 4 0 1 1-8 0 4 4 0 0 1 8 0M16 4a3.6 3.6 0 0 1 0 7m2 3q4 1 4 6',
  constellation:'M5.8 15.2 9 7m2.2-.4 5.4 3.8m2.6 3 1 4M7 17l11 2M7 17a2 2 0 1 1-4 0 2 2 0 1 1 4 0M12 5a2 2 0 1 1-4 0 2 2 0 1 1 4 0M20.5 11.5a2.1 2.1 0 1 1-4.2 0 2.1 2.1 0 1 1 4.2 0M22 19a1.9 1.9 0 1 1-3.8 0 1.9 1.9 0 1 1 3.8 0',
  link:'M10 13.5a4.4 4.4 0 0 0 6.3 0l4-4a4.4 4.4 0 0 0-6.3-6.2l-2.4 2.4M14 10.5a4.4 4.4 0 0 0-6.3 0l-4 4a4.4 4.4 0 1 0 6.3 6.2l2.4-2.4',
  search:'M18 10.5a7.5 7.5 0 1 1-15 0 7.5 7.5 0 1 1 15 0M16 16l5 5',
  tag:'M3 11V4a1 1 0 0 1 1-1h7l10 10-8 8zM8 8h.01',
  expand:'M4 9V4h5M15 4h5v5M20 15v5h-5M9 20H4v-5',
  shrink:'M9 4v5H4M20 9h-5V4M4 15h5v5M15 20v-5h5',
  right:'M9 5l7 7-7 7',down:'M5 9l7 7 7-7',arrow:'M4 12h16m-6-6 6 6-6 6',
  close:'M6 6l12 12M18 6 6 18',prev:'M5 5v14 M18 6 9 12l9 6z', next:'M19 5v14M6 6l9 6-9 6z',
  play:'M7 4l13 8-13 8z', pause:'M8 5v14M16 5v14', again:'M4 11a8 8 0 1 1 2 7M4 4v7h7',
  proof:'M5 3h10l4 4v14H5zM14 3v5h5M9 12h6M9 16h4',
  end:'M5 6l6 6-6 6m8-12 6 6-6 6'
};
function el(tag, cls, text) {
  const node = document.createElement(tag);
  if (cls) node.className = cls;
  if (text != null) node.textContent = text;
  return node;
}
function svg(tag, attrs) {
  const node = document.createElementNS('http://www.w3.org/2000/svg',tag);
  for (const [key,value] of Object.entries(attrs)) node.setAttribute(key,value);
  return node;
}
function icon(name) {
  const node=svg('svg',{viewBox:'0 0 24 24',width:16,height:16,fill:name==='play'?'currentColor':'none',
    stroke:'currentColor','stroke-width':name==='pause'?3:1.7,'stroke-linecap':'round','stroke-linejoin':'round','aria-hidden':true});
  node.append(svg('path',{d:paths[name]}));
  return node;
}
for (const i of document.querySelectorAll('[data-icon]')) i.replaceWith(icon(i.dataset.icon));
function elapsed(event) {
  const s=Math.max(0,Math.floor((event.at-run.events[0].at)/1000));
  return String(Math.floor(s/60)).padStart(2,'0')+':'+String(s%60).padStart(2,'0');
}
function badge(e) {
  const task=e.action==='accept' && !dynamic() ? e.task+' ' : '';
  const votes=e.action==='accept' && e.required>1?' '+e.votes+'/'+e.required:'';
  const action=e.action==='accept' && e.votes<e.required?'voted':e.action;
  return el('span','tag '+e.action,task+t(action)+votes+(e.revision?' · v'+e.revision:''));
}
function relates(e,id) {
  if (dynamic()) return !id || e.from===id || e.to===id || e.targets?.includes(id) ||
    e.previous===id || (e.to==='all' && e.seq>=(run.members[id]?.joinedAt??0) && e.seq<=(run.members[id]?.releasedAt??Infinity));
  return !id || e.task===id || e.to===id || e.from===id || e.to==='all';
}
function statusClass(state) {
  if (['approved','verified','done'].includes(state)) return 'ok';
  if (state==='released') return 'retired';
  return state==='revision'||state==='targeted'?'retry':'';
}
// Replay only the events seen so far. Never use translated text to determine state.
function snapshot(events) {
  if (dynamic()) return teamSnapshot(events);
  const stages={A:'unassigned',B:'unassigned'};
  const tag={assign:'working',submit:'pending',reject:'revision',accept:'approved'};
  for (const e of events) if (e.task && tag[e.action]) stages[e.task]=tag[e.action];
  const passed=Object.values(stages).filter(v=>v==='approved').length;
  const rejected=Object.keys(stages).filter(k=>stages[k]==='revision');
  const pending=rejected.length>0, checking=Object.values(stages).includes('pending');
  const done=events.at(-1).action==='done';
  return {
    passed,
    states:{...stages,C:done?'done':passed===2?'summary':pending?'rework':'coordinating',
      V:passed===2?'verified':checking?'verifying':pending?'waitingEdit':'waitingSubmit'},
    phase:done?'done':pending?'targeted':checking?'checking':passed===2?'reviewed':'parallel',
    watch:done?t('watchDone'):
      pending?t(rejected.length===2?'watchBoth':'watchOne',rejected[0])+(passed?t('keepApproved'):''):
      t(checking?'watchReview':passed===2?'watchSummary':'watchWork')
  };
}
