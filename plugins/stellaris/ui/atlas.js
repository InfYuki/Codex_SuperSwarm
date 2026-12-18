// Every role uses the same star in the chart, roster and conversation.
// Straight flares, satellite orbits and star colours distinguish them at small sizes.
function starStyle(id) {
  if (id==='C') return {tilt:-27,orbit:17,flare:0,double:true};
  if (run.format!==2) return {
    A:{tilt:28,orbit:24,flare:13}, B:{tilt:-44,orbit:15,flare:-12,double:true}, V:{tilt:8,orbit:28,flare:0}
  }[id];
  // Identity follows the member, even when replaying a different-sized roster.
  let seed=0;
  for (const c of id) seed=(Math.imul(seed,31)+c.charCodeAt(0))>>>0;
  const verifier=run.members[id].kind==='verifier';
  const palette=verifier ? ['#ffb671','#ff9a9f','#f5d583','#ffafd8'] :
    ['#68baff','#5ce4c1','#87dfff','#9bdf9e','#a1acff','#60d1dd'];
  const color=palette[(seed+(verifier?2:1))%palette.length];
  return {color,tilt:seed*23%103-51,orbit:14+seed*7%15,
    flare:seed*13%37-18,double:verifier};
}
function avatar(id) {
  const a=el('span','avatar');
  a.dataset.id=id;
  const style=starStyle(id);
  if (style.color) a.style.setProperty('--star',style.color);
  const symbol=svg('svg',{viewBox:'-48 -48 96 96',fill:'none','aria-hidden':true});
  const {tilt,orbit}=style;
  const ring=svg('g',{transform:'rotate('+tilt+')',stroke:'currentColor'});
  ring.append(svg('ellipse',{rx:39,ry:orbit,opacity:.62,'stroke-width':1.1}),
    svg('circle',{cx:39,cy:0,r:2.4,fill:'white'}),
    svg('circle',{cx:-39,cy:0,r:1,fill:'currentColor'}));
  if (style.double) ring.append(svg('ellipse',{rx:39,ry:orbit,transform:'rotate(70)',opacity:.31}));
  const flare=svg('g',{fill:'currentColor',transform:'rotate('+style.flare+')'});
  const petal='M0 -35 Q2 -5 6 -4 Q9 -2 33 0 Q7 2 5 5 Q2 9 0 35 Q-2 7 -5 5 Q-7 2 -33 0 Q-7 -2 -5 -5 Q-2 -8 0 -35Z';
  flare.append(svg('path',{d:petal,transform:'rotate(45) scale(.61)',opacity:.78}),
    svg('path',{d:petal}),svg('path',{d:petal,transform:'scale(.72)',fill:'#fff'}),
    svg('circle',{r:5,fill:'white'}));
  symbol.append(ring,flare);
  a.append(symbol);
  return a;
}

const graph=$('graph'), routes=graph.querySelector('.routes');
function makeStar(id) {
  const b=el('button','member');
  b.dataset.id=id;
  b.id='member'+id;
  const label=el('span','star-label'), state=el('small');
  label.append(el('b','',stars[id]),el('span','role',names[id]),state);
  b.append(avatar(id),label);
  b.onclick=()=>showMember(id);
  return b;
}

// Draw only when resized. The static star field is decoration, independent of messages.
function sky(w,h,center,radius) {
  const canvas=$('sky'), ctx=canvas.getContext('2d');
  // Long, scrollable charts don't need an unbounded HiDPI backing store.
  const dpr=Math.min(2,window.devicePixelRatio||1,Math.sqrt(8e6/(w*h)),16384/h);
  canvas.width=w*dpr; canvas.height=h*dpr;
  ctx.scale(dpr,dpr);
  let seed=8753;
  const random=()=>(seed=Math.imul(48271,seed)>>>0)/4294967296;
  const {x,y}=center;
  function cloud(x,y,rx,ry,color,tilt=-.35) {
    ctx.save();
    ctx.translate(x,y);ctx.rotate(tilt);ctx.scale(rx,ry);
    const g=ctx.createRadialGradient(0,0,0,0,0,1);
    g.addColorStop(0,color);g.addColorStop(1,'transparent');
    ctx.fillStyle=g;ctx.fillRect(-1,-1,2,2);
    ctx.restore();
  }
  ctx.globalCompositeOperation='lighter';
  cloud(x,y,w*.56,h*.6,'#1625446b');
  cloud(x-w*.19,y+h*.07,w*.47,h*.25,'#0c427145');
  cloud(x+w*.22,y-h*.06,w*.48,h*.29,'#3c206354');
  // Fine wisps follow the same diagonal across different panel sizes.
  for (let i=0;i<260;i++) {
    const v=random()-.5;
    const tx=x+w*v, ty=y-h*(v*.64+(random()+random()+random()-1.5)*.21);
    const r=8+random()*Math.min(104,w*.13);
    cloud(tx,ty,r*1.6,r*.5,v<0?'#285d9310':'#6645a410');
  }
  for (let i=0;i<w*h/430;i++) {
    const tx=random()*w, ty=random()*h;
    const size=random()**6, r=.36+size*.8;
    ctx.globalAlpha=.18+random()*.55;
    ctx.fillStyle=['#adc4ff','#889ac7','#e7ebff','#a2b3dd'][i%4];
    ctx.beginPath();ctx.arc(tx,ty,r,0,Math.PI*2);ctx.fill();
    if (size>.92 && i%2===0) {
      cloud(tx,ty,7,7,'#6f9eff69');
      ctx.fillStyle='#caddff88';ctx.fillRect(tx-3,ty-.3,6,.6);ctx.fillRect(tx-.3,ty-3,.6,6);
    }
  }
  ctx.globalAlpha=1;
  ctx.globalCompositeOperation='source-over';
  // A celestial dial with minute divisions. No invented coordinates or extra actors.
  ctx.translate(x,y);
  const circle=(rx,ry,rotation,stroke)=>{
    ctx.strokeStyle=stroke;
    ctx.beginPath();ctx.ellipse(0,0,rx,ry,rotation,0,Math.PI*2);ctx.stroke();
  };
  ctx.lineWidth=.8;
  const r=radius;
  circle(r,r,0,'#a4bcf53d');
  circle(r*.958,r*.958,0,'#a4bcf527');
  ctx.setLineDash([2,5]);
  circle(r*.68,r*.68,0,'#b3c8f845');
  circle(r*1.35,r*1.35,0,'#b3c8f829');
  ctx.setLineDash([]);
  circle(r*1.87,r*.76,-.31,'#acc2ff24');
  circle(r*1.52,r*.54,.43,'#98bdff1f');
  for (let i=0;i<240;i++) {
    const t=i*Math.PI/120, dx=Math.cos(t),dy=Math.sin(t), major=i%20===0;
    const end=r+(major?7:i%5===0?4:2);
    ctx.strokeStyle=major?'#a8c7fc85':'#a8c7fc43';
    ctx.beginPath();ctx.moveTo(r*dx,r*dy);ctx.lineTo(end*dx,end*dy);ctx.stroke();
  }
  ctx.strokeStyle='#b1c9ff38';
  for (const sign of [-1,1]) {
    ctx.beginPath();
    ctx.moveTo(sign*(r-16),0);ctx.lineTo(sign*(r+30),0);
    ctx.moveTo(0,sign*(r-16));ctx.lineTo(0,sign*(r+30));ctx.stroke();
    ctx.fillStyle='#a4beec8a';
    ctx.fillRect(sign*r-1.5,-1.5,3,3);
    ctx.fillRect(-1.5,sign*r-1.5,3,3);
  }
}

function classicChart(w,h) {
  // Leave room above C for the controls, and below V for a two-line label.
  const compact=w<=760;
  const x=w/2, y=h/2+(compact?17:7);
  const rx=Math.min(w*(compact ? .303 : .272),380,h*.72);
  const ry=Math.min(h*.312,rx*1.35,276,h/2-(compact?82:60));
  const r=Math.min(w*.44,ry*1.25);
  const nodes={
    C:[x-rx*.075,y-ry], A:[x-rx,y-ry*.09],
    B:[x+rx,y+ry*.09], V:[x+rx*.075,y+ry]
  };
  return {x,y,r,nodes};
}

// The coordinator sits at the north pole. Members join in pairs down the
// west/east limbs, with a final unpaired star at the south pole.
function teamChart(w,h) {
  const count=roles.length, steps=Math.max(1,Math.floor(count/2));
  const tools=graph.querySelector('.sky-tools');
  const head=tools.offsetTop+tools.offsetHeight;
  const x=w/2, y=(head+h)/2;
  const span=Math.min(h-head-140,Math.max(steps*100,Math.min(600,w*.91)));
  const top=y-span/2, bottom=y+span/2;
  const diameter=Math.round(Math.max(44,Math.min(88,w*.137,span/steps*.79)));
  const gap=w<480?6:11, gutter=Math.min(26,w*.022);
  const rx=Math.max(diameter/2+6,Math.min(x-Math.min(w*.25,165)-gutter-gap-diameter/2,420,h*.79));
  const nodes={};
  graph.style.setProperty('--label-gap',gap+'px');
  function place(id,side,px,py,d=diameter) {
    nodes[id]=[px,py];
    const node=$('member'+id);
    node.dataset.side=side;
    const room=(side==='west'||side==='south'?px:w-px)-d/2-gap-gutter;
    node.style.setProperty('--label-width',Math.min(226,room)+'px');
    node.style.setProperty('--diameter',d+'px');
  }
  const tilt=count===2?rx*.64:0;
  place('C','north',x-tilt,count===1?y:top,diameter+8);
  const rows=Math.floor((count-1)/2);
  for (let i=1;i<=rows;i++) {
    const t=(2*i-rows-1)/Math.max(1,rows-1);
    // Even the innermost label stays outside the rectangle used for routing.
    const dx=rx-Math.min(diameter/2-3,rx*.15)*t*t;
    const py=top+i*span/steps;
    place(roles[i*2-1],'west',x-dx,py);
    place(roles[i*2],'east',x+dx,py);
  }
  if (count%2===0) place(roles.at(-1),'south',x+tilt,bottom);
  return {x,y,r:Math.min(w*.44,span*.64,h*.44),nodes,rx,top,bottom,step:span/steps};
}

function routeBend(from,to,[sx,sy],[ex,ey],{x,rx,top,bottom,step}) {
  const dx=ex-sx,dy=ey-sy;
  if (run.format!==2) {
    const bends={CA:.18,CB:-.18,AV:-.15,BV:.15,VA:-.21,VB:.18,VC:.085};
    const k=bends[from+to]||0;
    return 'Q'+(sx+dx/2-dy*k)+' '+(sy+dy/2+dx*k);
  }
  // Keep every control point inside the chart. When a route spans several
  // rows, approach each outer star horizontally to clear its neighbours.
  if (Math.abs(dy)>step*1.5 && (sx!==x||ex!==x)) {
    const side=Math.sign(sx+ex-2*x);
    const shift=Math.min(rx*step*.24/Math.abs(dy),24);
    const cx=x+side*Math.max(shift*2,Math.min(rx*.34-20,90))-Math.sign(dy)*shift;
    const row=Math.sign(dy)*step;
    return 'C'+cx+' '+(sx===x?ey-row:sy)+' '+cx+' '+(ex===x?sy+row:ey);
  }
  const k=Math.min(.19,65/Math.hypot(dx,dy));
  const sameSide=(sx-x)*(ex-x)>0;
  const bend=sameSide ? Math.sign(x-sx)*Math.min(Math.abs(dy)*.82,rx*.68)*(dy>0?1:.45) : -dy*k;
  return 'Q'+Math.max(x-rx,Math.min(x+rx,sx+dx/2+bend))+' '+Math.max(top,Math.min(bottom,sy+dy/2+dx*k));
}

const starTargets=e=>e.targets?.length?e.targets:[e.to];
let starRoster='', lastSize='', lastEvent='', oneLink=false, drawnMode, chart;
function draw() {
  const w=graph.clientWidth,h=graph.clientHeight;
  if (!w || !h || !starRoster) return;
  const size=w+':'+h+':'+devicePixelRatio+':'+starRoster;
  const eventKey=run.runId+'-'+cursor;
  // A resize notification may follow the initial synchronous layout. Preserve
  // the in-flight animation when geometry and visible data are unchanged.
  if (lastSize===size && lastEvent===eventKey && drawnMode===oneLink) return;
  drawnMode=oneLink;
  if (lastSize!==size) {
    lastSize=size;
    chart=run.format===2?teamChart(w,h):classicChart(w,h);
    const {x,y,r,nodes}=chart;
    sky(w,h,{x,y},r);
    for (const [id,[left,top]] of Object.entries(nodes)) {
      const node=$('member'+id);
      node.style.left=left+'px'; node.style.top=top+'px';
    }
  }
  const {nodes}=chart;
  // One route per ordered pair. An explicit review panel has a separate
  // destination per reviewer, while a broadcast has no directed links.
  const last=run.events[cursor-1];
  const animate=lastEvent!==eventKey && !matchMedia('(prefers-reduced-motion: reduce)').matches;
  lastEvent=eventKey;
  graph.classList.toggle('broadcast',last.to==='all'&&!last.targets?.length);
  routes.replaceChildren();
  const edges=new Map();
  for (const e of oneLink?[last]:run.events.slice(0,cursor)) {
    for (const to of starTargets(e)) {
      if (nodes[e.from] && nodes[to] && e.from!==to) edges.set(e.from+':'+to,{e,to});
    }
  }
  function connect(e,to) {
    const {from}=e;
    const hot=e===last;
    const bend=routeBend(from,to,nodes[from],nodes[to],chart);
    const d='M'+nodes[from].join(' ')+' '+bend+' '+nodes[to].join(' ');
    const group=svg('g',{'class':hot?'active '+e.action:'earlier'});
    const line=svg('path',{d,'data-from':from,'data-to':to,class:hot?'hot':'path'});
    group.append(line);routes.append(group);
    const length=line.getTotalLength();
    // Move the arrows past the fork of long, simultaneous review requests.
    const mark=length*(hot && e.targets?.length>1 && length>112 ? .7 : .57);
    const a=line.getPointAtLength(mark), b=line.getPointAtLength(mark+1);
    const angle=Math.atan2(b.y-a.y,b.x-a.x)*180/Math.PI;
    group.append(svg('path',{d:hot?'M-6 -5L6 0 -6 5 -3 0Z':'M-4 -3.3L4 0 -4 3.3Z',
      transform:'translate('+a.x+' '+a.y+') rotate('+angle+')',fill:'currentColor'}));
    if (hot && animate) {
      const dot=svg('circle',{r:2.8,fill:'white'});
      // The SVG document clock starts at page load. Each new message needs
      // its own start time, including after a long pause or a manual seek.
      const motion=svg('animateMotion',{path:d,begin:'indefinite',dur:'0.8s',fill:'freeze',calcMode:'paced'});
      if (typeof motion.beginElement==='function') {
        dot.append(motion);group.append(dot);
        motion.beginElement();
      }
    }
  }
  for (const {e,to} of edges.values()) if (e!==last) connect(e,to);
  for (const {e,to} of edges.values()) if (e===last) connect(e,to);
}
function renderMap(last,states) {
  const roster=[run.runId,run.format,...roles].join(':');
  if (starRoster!==roster) {
    const focused=document.activeElement?.closest('.member')?.dataset.id;
    if (graph.dataset.run!==run.runId) $('panel-graph').scrollTop=0;
    graph.dataset.run=run.runId;
    graph.classList.toggle('dynamic',run.format===2);
    const minHeight=roles.length<=4?292:196+70*Math.floor(roles.length/2);
    graph.style.setProperty('--atlas-height',minHeight+'px');
    $('nodes').replaceChildren(...roles.map(makeStar));
    if (focused) ($('member'+focused)||$('memberC')).focus({preventScroll:true});
    starRoster=roster;
    lastSize='';
  }
  const targets=starTargets(last);
  for (const id of roles) {
    const node=$('member'+id);
    const state=states[id];
    node.className='member '+statusClass(state)+(last.from===id||targets.includes(id)?' lit':'')+
      (state==='released'?' released':'');
    node.querySelector('b').textContent=stars[id];
    node.querySelector('.role').textContent=names[id];
    node.querySelector('small').textContent=t(state);
    node.title=[stars[id],names[id],run.format===2?id:'',t(state),t('related')].filter(Boolean).join(' · ');
    node.setAttribute('aria-label',node.title);
  }
  const label=el('span',targets.length>1?'line multiple':'line');
  const to=targets.map(id=>names[id]).join(language==='en'?', ':'、');
  label.append(el('b','',names[last.from]),icon('arrow'),el('b','',to),badge(last),
    el('span','num time','#'+last.seq+' · '+elapsed(last)));
  for (const name of label.querySelectorAll('b')) name.title=name.textContent;
  const message=el('span','detail');
  message.append(label,el('span','excerpt',displayText(last.text)));
  $('summary').replaceChildren(avatar(last.from),message,icon('right'));
  mapTooltips();
  draw();
}
function mapTooltips() {
  $('toggleLabels').title=t(graph.classList.contains('no-status')?'showStatus':'hideStatus');
  $('expand').title=t(document.body.classList.contains('immersive')?'exitFocus':'focus');
}
for (const id of ['oneLink','allLinks']) $(id).onclick=()=>{
  oneLink=id==='oneLink';
  $('oneLink').setAttribute('aria-pressed',oneLink);
  $('allLinks').setAttribute('aria-pressed',!oneLink);
  draw();
};
$('toggleLabels').onclick=()=>{
  const hidden=graph.classList.toggle('no-status');
  $('toggleLabels').setAttribute('aria-pressed',!hidden);
  mapTooltips();
};
function focusChart(on) {
  document.body.classList.toggle('immersive',on);
  $('expand').setAttribute('aria-pressed',on);
  mapTooltips();
  $('expand').replaceChildren(icon(on?'shrink':'expand'));
}
$('expand').onclick=()=>focusChart(!document.body.classList.contains('immersive'));
document.addEventListener('keydown',e=>{
  if (e.key==='Escape' && document.body.classList.contains('immersive')) focusChart(false);
});
new ResizeObserver(draw).observe(graph);
