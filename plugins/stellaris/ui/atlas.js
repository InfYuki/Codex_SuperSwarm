// Every role uses the same star in the chart, roster and conversation.
// Straight flares, satellite orbits and star colours distinguish them at small sizes.
function avatar(id) {
  const a=el('span','avatar');
  a.dataset.id=id;
  const symbol=svg('svg',{viewBox:'-48 -48 96 96',fill:'none','aria-hidden':true});
  const tilt={C:-27,A:28,B:-44,V:8}[id];
  const ring=svg('g',{transform:'rotate('+tilt+')',stroke:'currentColor'});
  const orbit={C:17,A:24,B:15,V:28}[id];
  ring.append(svg('ellipse',{rx:39,ry:orbit,opacity:.62,'stroke-width':1.1}),
    svg('circle',{cx:39,cy:0,r:2.4,fill:'white'}),
    svg('circle',{cx:-39,cy:0,r:1,fill:'currentColor'}));
  if (id==='B'||id==='C') ring.append(svg('ellipse',{rx:39,ry:orbit,transform:'rotate(70)',opacity:.31}));
  const flare=svg('g',{fill:'currentColor',transform:'rotate('+({C:0,A:13,B:-12,V:0}[id])+')'});
  const petal='M0 -35 Q2 -5 6 -4 Q9 -2 33 0 Q7 2 5 5 Q2 9 0 35 Q-2 7 -5 5 Q-7 2 -33 0 Q-7 -2 -5 -5 Q-2 -8 0 -35Z';
  flare.append(svg('path',{d:petal,transform:'rotate(45) scale(.61)',opacity:.78}),
    svg('path',{d:petal}),svg('path',{d:petal,transform:'scale(.72)',fill:'#fff'}),
    svg('circle',{r:5,fill:'white'}));
  symbol.append(ring,flare);
  a.append(symbol);
  return a;
}

const graph=$('graph'), routes=graph.querySelector('.routes');
for (const id of roles) {
  const b=el('button','member');
  b.dataset.id=id;
  b.id='member'+id;
  const label=el('span','star-label'), state=el('small');
  label.append(el('b','',stars[id]),el('span','role',names[id]),state);
  b.append(avatar(id),label);
  b.onclick=()=>showMember(id);
  $('nodes').append(b);
}

// Draw only when resized. The static star field is decoration, independent of messages.
function sky(w,h,center,radius) {
  const canvas=$('sky'), ctx=canvas.getContext('2d');
  const dpr=Math.min(2,window.devicePixelRatio||1);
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

let lastSize='', lastEvent='', oneLink=false, drawnMode;
function draw() {
  const w=graph.clientWidth,h=graph.clientHeight;
  if (!w || !h) return;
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
  const size=w+':'+h+':'+devicePixelRatio;
  const eventKey=run.runId+'-'+cursor;
  // A resize notification may follow the initial synchronous layout. Preserve
  // the in-flight animation when geometry and visible data are unchanged.
  if (lastSize===size && lastEvent===eventKey && drawnMode===oneLink) return;
  drawnMode=oneLink;
  if (lastSize!==size) {
    lastSize=size;
    sky(w,h,{x,y},r);
    for (const [id,[left,top]] of Object.entries(nodes)) {
      const node=$('member'+id);
      node.style.left=left+'px'; node.style.top=top+'px';
    }
  }
  // Keep the two directions distinct. One route per ordered pair, with broadcasts
  // drawn as a pulse at their source instead of counting three separate messages.
  const last=run.events[cursor-1];
  const animate=lastEvent!==eventKey && !matchMedia('(prefers-reduced-motion: reduce)').matches;
  lastEvent=eventKey;
  graph.classList.toggle('broadcast',last.to==='all');
  routes.replaceChildren();
  const edges=new Map();
  for (const e of oneLink?[last]:run.events.slice(0,cursor)) {
    if (nodes[e.to]) edges.set(e.from+e.to,e);
  }
  function connect(e) {
    const {from,to}=e;
    const hot=e===last;
    const [sx,sy]=nodes[from], [ex,ey]=nodes[to];
    const dx=ex-sx,dy=ey-sy;
    // Bow outgoing and returning paths to opposite sides of their chord.
    const bends={CA:.18,CB:-.18,AV:-.15,BV:.15,VA:-.21,VB:.18,VC:.085};
    const k=bends[from+to]||0;
    const d='M'+sx+' '+sy+' Q'+(sx+dx/2-dy*k)+' '+(sy+dy/2+dx*k)+' '+(ex)+' '+ey;
    const group=svg('g',{'class':hot?'active '+e.action:'earlier'});
    const line=svg('path',{d,'data-from':from,'data-to':to,class:hot?'hot':'path'});
    group.append(line);routes.append(group);
    const length=line.getTotalLength();
    const a=line.getPointAtLength(length*.57), b=line.getPointAtLength(length*.57+1);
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
  for (const e of edges.values()) if (e!==last) connect(e);
  if (nodes[last.to]) connect(last);
}
function renderMap(last,states) {
  for (const id of roles) {
    const node=$('member'+id);
    const state=states[id];
    node.className='member '+statusClass(state)+(last.from===id||last.to===id?' lit':'');
    node.querySelector('b').textContent=stars[id];
    node.querySelector('.role').textContent=names[id];
    node.querySelector('small').textContent=t(state);
    node.title=[stars[id],names[id],t(state),t('related')].join(' · ');
    node.setAttribute('aria-label',node.title);
  }
  const label=el('span','line');
  label.append(el('b','',names[last.from]),icon('arrow'),el('b','',names[last.to]),badge(last),
    el('span','num time','#'+last.seq+' · '+elapsed(last)));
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
