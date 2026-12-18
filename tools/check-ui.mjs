// Render only this project's own pages and a sandboxed MCP Apps host fixture.
import { chromium } from 'playwright-core';
import assert from 'node:assert/strict';
import pkg from '../package.json' with {type:'json'};
import recorded from '../examples/native-run.json' with {type:'json'};
import { page as html } from '../plugins/stellaris/server/view.mjs';
import { sample } from '../plugins/stellaris/server/fixture.mjs';
import { begin,post } from '../plugins/stellaris/server/ledger.mjs';

const browser=await chromium.launch({channel:process.env.BROWSER_CHANNEL||
  (process.platform==='win32'?'msedge':'chrome'),headless:true});
try {
  const tab=await browser.newPage();
  const errors=[];
  tab.on('pageerror',e=>errors.push(e.message));
  tab.setDefaultTimeout(8000);
  const check=async (selector,text)=>assert.equal((await tab.locator(selector).textContent()).trim(),text,selector);
  const entries=tab.locator('#feed .entry:visible');
  const people=tab.locator('#roster .person:visible');
  async function open(payload) {
    // Give each standalone export a fresh global scope for its inline script.
    await tab.goto('about:blank');
    await tab.setContent(html(payload));
  }
  async function active(name) {
    assert.equal(await tab.locator('[id^="tab-"][aria-selected="true"]').getAttribute('id'),'tab-'+name);
    assert.equal(await tab.locator('[id^="panel-"]:visible').getAttribute('id'),'panel-'+name);
  }
  async function select(name) {
    await tab.locator('#tab-'+name).click();
    await active(name);
  }
  async function expectLanguage(locale,view=tab) {
    assert.equal(await view.locator('html').getAttribute('lang'),locale);
    assert.equal(await view.locator('select#language').inputValue(),locale);
  }
  async function changeLanguage(locale,view=tab) {
    await view.locator('select#language').selectOption(locale);
    await expectLanguage(locale,view);
  }
  async function fits() {
    const overflow=await tab.evaluate(()=>{
      const items=[document.documentElement,...document.querySelectorAll('.headline,nav,[id^="panel-"],#feed,#roster,#threads')];
      return items.filter(n=>n.scrollWidth>n.clientWidth+1).map(n=>n.id||n.tagName);
    });
    const width=tab.viewportSize().width;
    assert.deepEqual(overflow,[],'horizontal overflow at '+width+'px: '+overflow);
    const panel=await tab.locator('[id^="panel-"]:visible').boundingBox();
    const slider=await tab.locator('#slider').boundingBox();
    assert.ok(panel&&slider&&(panel.y+panel.height<=slider.y||slider.y+slider.height<=panel.y),
      'playback controls overlap the active panel at '+width+'px');
  }

  // Sample actual rendered SVG paths. Disjoint button boxes can still conceal a label.
  function chartIssues(){
    const graph=document.getElementById('graph').getBoundingClientRect();
    const labels=[...document.querySelectorAll('.star-label')].map(n=>n.getBoundingClientRect());
    const controls=[...document.querySelectorAll('.sky-tools>div')].map(n=>n.getBoundingClientRect());
    const nodes=[...document.querySelectorAll('.member')].map(n=>n.getBoundingClientRect());
    const overlap=(a,b)=>a.left<b.right&&a.right>b.left&&a.top<b.bottom&&a.bottom>b.top;
    const issues=[];
    const paths=[...document.querySelectorAll('svg.routes path[data-from]')];
    for(const [i,a] of labels.entries()){
      if(a.top<graph.top||a.bottom>graph.bottom||a.left<graph.left||a.right>graph.right)issues.push(i+' clipped label');
      if(controls.some(c=>overlap(c,a)||overlap(c,nodes[i])))issues.push(i+' controls');
      if(labels.slice(i+1).some(b=>overlap(a,b))||nodes.some(b=>overlap(a,b)))issues.push(i+' label overlaps');
    }
    for(const path of paths){
      const len=path.getTotalLength();
      for(let i=0;i<len;i+=3){
        const {x,y}=path.getPointAtLength(i);
        const label=labels.findIndex(b=>x+graph.x>b.left&&x+graph.x<b.right&&y+graph.y>b.top&&y+graph.y<b.bottom);
        if(label!==-1){issues.push(path.dataset.from+' → '+path.dataset.to+' crosses label '+label);break}
      }
    }
    if(document.documentElement.scrollWidth>innerWidth+1)issues.push('page overflows');
    return issues;
  }

  const demo=sample();
  await open({run:demo,mode:'sample'});
  assert.match(await tab.title(),/Stellaris/);
  await check('.brand','Stellaris');
  await expectLanguage('zh-CN');
  await active('graph');
  await check('#source','模拟回放');
  await check('#position','6 / 9');
  await check('#phase','定向返工');
  await check('#counter','1 / 2 已通过');
  await check('#memberA small','待修订');
  await check('#memberB small','已通过');
  assert.ok((await tab.locator('#summary').textContent()).includes(demo.events[5].text));
  const routes='#graph > svg.routes path[data-from][data-to]';
  async function checkLayout(width,height) {
    await tab.setViewportSize({width,height});
    assert.ok(await tab.locator('#language').isVisible(),'language picker at '+width+'px');
    for(const name of ['overview','board','members','graph']){
      await select(name);
      await fits();
    }
    await tab.locator(routes+'.hot').first().waitFor({state:'attached'});
    assert.deepEqual(await tab.evaluate(chartIssues),[],'star labels at '+width+'×'+height);
  }
  for (const [width,height] of [[300,560],[320,600],[400,810],[600,750],[760,720],[790,810],[1100,690],[1440,960]]) {
    await checkLayout(width,height);
    assert.ok(await tab.evaluate(()=>{
      const graph=document.querySelector('#graph').getBoundingClientRect();
      const nodes=[...'CABV'].map(id=>document.querySelector('#member'+id).getBoundingClientRect());
      return nodes.every((a,i)=>a.width>0&&a.height>0&&a.left>=graph.left&&a.right<=graph.right&&
        a.top>=graph.top&&a.bottom<=graph.bottom&&nodes.slice(i+1).every(b=>
          a.right<=b.left||b.right<=a.left||a.bottom<=b.top||b.bottom<=a.top));
    }),'clipped or overlapping stars at '+width);
    const links=await tab.locator(routes).evaluateAll(paths=>paths.filter(p=>p.getTotalLength()>0)
      .map(p=>({pair:[p.dataset.from,p.dataset.to].sort().join(''),hot:p.classList.contains('hot')})));
    for(const pair of ['AC','BC','AV','BV','CV'])assert.ok(links.some(l=>l.pair===pair),'missing link '+pair);
    assert.ok(links.some(l=>l.hot&&l.pair==='AV'),'return from V to A at '+width);
  }
  await changeLanguage('en');
  assert.deepEqual((await tab.locator('[role="tab"]').allTextContents()).map(t=>t.replace(/\d+\s*$/,'').trim()),
    ['Overview','Board','Members','Star map']);
  assert.deepEqual(await tab.locator('.star-label b').allTextContents(),['Polaris','Sirius','Vega','Arcturus']);
  assert.deepEqual(await tab.locator('.star-label .role').allTextContents(),['Coordinator','Worker A','Worker B','Verifier']);
  assert.doesNotMatch((await tab.locator('#title,#summary,#phase,#counter,.star-label small').allTextContents()).join(''),/\p{Script=Han}/u);
  for(const id of ['prev','play','slider','boardSearch','memberSearch']) {
    assert.match(await tab.locator('#'+id).getAttribute('aria-label'),/[A-Za-z]/,id+' accessible name');
  }
  for(const [width,height] of [[300,560],[320,600],[400,810],[515,560],[600,560],[760,720],[790,810],[1100,690]]) {
    await checkLayout(width,height);
  }
  await changeLanguage('zh-CN');
  await check('#memberA small','待修订');
  await tab.setViewportSize({width:1440,height:960});
  await tab.click('#oneLink');
  assert.deepEqual(await tab.locator(routes).evaluateAll(paths=>paths.map(p=>p.dataset.from+p.dataset.to)),['VA']);
  await tab.click('#allLinks');
  await tab.click('#toggleLabels');
  assert.equal(await tab.locator('#memberV small').isVisible(),false);
  await tab.click('#toggleLabels');
  await tab.click('#expand');
  assert.equal(await tab.locator('header').isVisible(),false);
  await tab.keyboard.press('Escape');await active('graph');
  // Measure the moving point after the document has been open for some time.
  // A default SVG begin time would leave it frozen at the destination.
  await tab.emulateMedia({reducedMotion:'no-preference'});
  const distance=await tab.evaluate(()=>{
    const svg=document.querySelector('svg.routes');
    svg.pauseAnimations();svg.setCurrentTime(60);
    document.querySelector('#prev').click();
    const dot=svg.querySelector('.active circle');
    const position=t=>{svg.setCurrentTime(t);return dot.getCTM()};
    const a=position(60.05),b=position(60.65);
    svg.unpauseAnimations();
    return Math.hypot(a.e-b.e,a.f-b.f);
  });
  assert.ok(distance>30,'the current message must move along its path');
  await tab.emulateMedia({reducedMotion:'reduce'});
  await tab.click('#next');
  assert.equal(await tab.locator('svg.routes animateMotion').count(),0);
  await tab.emulateMedia({reducedMotion:'no-preference'});
  await tab.click('#summary');await active('board');
  await entries.getByText(demo.events[5].evidence).waitFor();
  await select('overview');
  await tab.locator('#tab-overview').press('ArrowRight');await active('board');
  assert.ok(await tab.locator('#tab-board').evaluate(t=>t===document.activeElement));
  await tab.keyboard.press('ArrowLeft');await active('overview');
  const thread=tab.locator('#threads details').first();
  const wasOpen=await thread.evaluate(d=>d.open);
  await thread.locator('summary').first().click();
  assert.equal(await thread.evaluate(d=>d.open),!wasOpen);

  await select('graph');
  await tab.click('#prev');await check('#phase','独立验收');
  await check('#memberA small','待验收');
  await tab.click('#next');await tab.click('#memberB');await active('board');
  // B's approval is a V → C message. A sender/recipient-only filter would lose it.
  assert.equal(await entries.count(),3);
  await entries.getByText(demo.events[4].text).waitFor();
  await check('#count','6');
  await tab.click('#proof');assert.equal(await tab.locator('#feed .evidence:visible').count(),2);
  await tab.click('#resetFilter');await tab.click('#messages');
  assert.equal(await entries.count(),6);
  assert.equal(await tab.locator('#runtime').isVisible(),false);
  await tab.fill('#boardSearch','估算值');
  assert.equal(await entries.count(),1);
  await entries.getByText(demo.events[5].text).waitFor();
  await tab.fill('#boardSearch','');
  await select('members');
  assert.equal(await people.count(),4);
  await tab.fill('#memberSearch','执行者 A');
  assert.equal(await people.count(),1);
  await people.click();await active('board');
  assert.equal(await entries.count(),3);
  await entries.getByText(demo.events[5].text).waitFor();
  await tab.click('#resetFilter');
  await select('graph');
  await tab.click('#next');await check('#memberA small','待验收');
  await check('#memberB small','已通过');
  await tab.click('#latest');
  await check('#counter','2 / 2 已通过');
  await check('#count','9');
  const speed=tab.locator('#speed');
  const newIndex=await speed.evaluate(s=>s.selectedIndex===0?1:0);
  await speed.selectOption({index:newIndex});
  assert.equal(await speed.evaluate(s=>s.selectedIndex),newIndex);
  await tab.click('#play');await tab.click('#play');await check('#position','1 / 9');
  await check('#count','1');
  await check('#memberB small','待分派');
  await tab.locator('#slider').press('End');await check('#phase','已交付');
  console.log('PASS four responsive tabs, keyboard navigation, star links, history, search, filters and replay');

  await tab.setViewportSize({width:320,height:660});
  const long=begin({title:'T'.repeat(100),taskA:'X'.repeat(120),taskB:'Y'.repeat(120)},'demo');
  post(long,{runId:'demo',task:'A',action:'submit',text:'M'.repeat(400),evidence:'E'.repeat(800)});
  await open({run:long,mode:'sample'});
  for(const name of ['graph','overview','members','board']){await select(name);await fits()}
  await entries.getByText(long.events[2].text).waitFor();
  await entries.locator('details summary').click();
  await entries.getByText(long.events[2].evidence).waitFor();
  await fits();
  // A real export may also use runId "recorded". Only an explicitly marked demo
  // should translate its content. Give this page a local, storage-capable origin.
  await tab.route('https://export.test/**',route=>route.fulfill({
    contentType:'text/html; charset=utf-8',body:html({mode:'native',...recorded})
  }));
  await tab.goto('https://export.test/');
  await select('board');await tab.click('#runtime');
  const activity=await tab.locator('#feed').innerText();
  for(const agent of new Set(recorded.activity.map(a=>a.agent))){
    assert.ok(activity.includes(agent),'native activity for '+agent);
  }
  await fits();
  await tab.click('#messages');assert.equal(await entries.count(),6);
  console.log('PASS maximum text lengths, expanded evidence and native activity at 320px');
  await select('graph');
  await tab.click('#prev');await tab.click('#memberB');
  await tab.fill('#boardSearch','#5');
  await entries.locator('details summary').click();
  await changeLanguage('en');
  await active('board');
  await check('#position','5 / 9');
  assert.equal(await tab.locator('#boardSearch').inputValue(),'#5');
  await check('#resetFilter:visible','Worker B');
  assert.equal(await entries.count(),1);
  await check('#title',recorded.run.title);
  await check('#feed .current p',recorded.run.events[4].text);
  await check('#feed details[open] .evidence',recorded.run.events[4].evidence);
  await fits();
  await tab.reload();await expectLanguage('en');
  await check('#tab-graph','Star map');
  await changeLanguage('zh-CN');
  await tab.reload();await expectLanguage('zh-CN');

  await open({mode:'native',...recorded,example:'recording'});
  await changeLanguage('en');
  await select('board');await tab.click('#proof');
  assert.equal(await entries.count(),4);
  assert.doesNotMatch(await tab.locator('#title').innerText(),/\p{Script=Han}/u);
  assert.doesNotMatch(await tab.locator('#feed').innerText(),/\p{Script=Han}/u);
  await fits();
  console.log('PASS English layout, localized demos, original report content, playback and filter state, saved language');
  await tab.setViewportSize({width:1440,height:810});

  // A live run, a manual connection, and a finished run delivered by the host.
  const idA='a'.repeat(32), idB='b'.repeat(32);
  const runs=[idA,idB].map((runId,i)=>begin({title:'task '+i,taskA:'A',taskB:'B'},runId));
  runs.push({...sample(),title:'task 2',runId:'c'.repeat(32)});
  const delayed=begin({title:'older task',taskA:'A',taskB:'B'},'d'.repeat(32));
  const missing='e'.repeat(32);
  const message='<img src=x onerror=alert(1)>';
  // A legacy bridge is available everywhere. Only the unresponsive host may use it.
  const legacy={...sample(),title:'legacy task',runId:'f'.repeat(32)};
  await tab.addInitScript(run=>{
    if(window.parent===window)return;
    window.openai={toolInput:{runId:run.runId},async callTool(name,args){
      window.parent.postMessage({legacyCall:[name,args.runId]},'*');
      return run;
    }};
  },legacy);
  // Give the outer frame a site origin. A sandboxed srcdoc below about:blank
  // triggers a Chromium SiteInstance assertion on some Windows builds.
  await tab.route('https://host.test/**', route=>route.fulfill({contentType:'text/html',
    body:'<iframe sandbox="allow-scripts"></iframe>'.repeat(runs.length+1)}));
  await tab.goto('https://host.test/');
  await tab.evaluate(({source,runs,delayed})=>{
    window.runs=runs;
    const panels=[...document.querySelectorAll('iframe')];
    window.requests=[];window.handshakes=[];window.legacyCalls=[];
    window.send=(i,data)=>panels[i].contentWindow.postMessage({jsonrpc:'2.0',...data},'*');
    window.addEventListener('message',e=>{
      const i=panels.findIndex(p=>e.source===p.contentWindow);
      if(i<0)return;
      if(e.data?.legacyCall)window.legacyCalls.push([i,...e.data.legacyCall]);
      if(e.data?.jsonrpc!=='2.0')return;
      const {id,method,params}=e.data;
      if(method==='ui/initialize'){
        window.handshakes.push([i,params]);
        if(i===runs.length)return;
        window.send(i,{id,result:{protocolVersion:'2026-01-26',hostCapabilities:{serverTools:{}},
          hostInfo:{name:'test-host',version:'1'},hostContext:{displayMode:'fullscreen'}}});
      }
      if(method==='ui/notifications/initialized'){
        if(i===2)window.send(i,{method:'ui/notifications/tool-result',params:{structuredContent:runs[i]}});
        window.send(i,{method:'ui/notifications/tool-input',params:{arguments:i===1?{}:{runId:runs[i].runId}}});
      }
      if(method==='tools/call'){
        const runId=params.arguments.runId;
        window.requests.push([i,params.name,runId]);
        if(i===1&&runId===delayed.runId){
          window.delayed={id,result:{structuredContent:delayed}};
          return;
        }
        window.send(i,{id,result:runId===runs[i].runId?{structuredContent:runs[i]}:
          {isError:true,content:[{type:'text',text:'Unknown runId.'}]}});
      }
    });
    for(const p of panels)p.srcdoc=source;
  },{source:html(),runs,delayed});
  const panel=i=>tab.frameLocator('iframe').nth(i);
  async function connect(runId){
    const manual=panel(1);
    await manual.locator('#bind').waitFor();
    if(!await manual.locator('#connection').isVisible())await manual.locator('#bind').click();
    await manual.getByLabel('运行 ID').fill(runId);
    await manual.getByRole('button',{name:'连接',exact:true}).click();
  }
  await panel(1).locator('#source').filter({hasText:'模拟回放'}).waitFor();
  await panel(1).locator('#memberB').click();
  await panel(1).locator('#boardSearch').fill('demo only');
  await panel(1).locator('#tab-members').click();
  await panel(1).locator('#memberSearch').fill('demo only');
  await connect(idB);
  await panel(1).getByRole('heading',{name:runs[1].title}).waitFor();
  assert.equal(await panel(1).locator('#memberSearch').inputValue(),'');
  assert.equal(await panel(1).locator('#boardSearch').inputValue(),'');
  assert.equal(await panel(1).locator('#resetFilter').getAttribute('hidden'),'');
  for(const i of [0,1,2]){
    await panel(i).getByRole('heading',{name:runs[i].title}).waitFor();
    await panel(i).locator('#bind').waitFor();
    assert.equal(await panel(i).locator('#bridge').textContent(),'MCP 已连接 · v'+pkg.version);
  }
  for(const i of [0,1])await panel(i).locator('#tab-board').click();
  const feed=i=>panel(i).locator('#feed');
  post(runs[0],{runId:idA,task:'A',action:'submit',text:message,evidence:'kept as plain text'});
  await tab.evaluate(run=>{window.runs[0]=run},runs[0]);
  await feed(0).getByText(message).waitFor();
  assert.equal(await panel(0).locator('img').count(),0);
  assert.equal(await panel(1).locator('#count').textContent(),'2');
  await connect(missing);
  await panel(1).locator('#notice').waitFor();
  assert.equal(await panel(1).locator('#source').textContent(),'已断开');
  assert.equal(await panel(1).locator('#title').textContent(),runs[1].title);
  assert.equal(await panel(1).locator('#feed .entry').count(),2);
  await changeLanguage('en',panel(1));
  assert.match(await panel(1).locator('#notice').innerText(),/Cannot read/);
  assert.equal(await panel(1).locator('#source').innerText(),'Offline');
  assert.equal(await panel(1).getByLabel('Run ID').inputValue(),missing);
  await changeLanguage('zh-CN',panel(1));
  assert.match(await panel(1).locator('#notice').innerText(),/无法读取/);

  // Switch back while the previous read is pending. Its late reply must have no effect.
  await connect(delayed.runId);
  await tab.waitForFunction(()=>window.delayed);
  post(runs[1],{runId:idB,task:'B',action:'note',text:'reconnected to task 1'});
  await tab.evaluate(run=>{window.runs[1]=run},runs[1]);
  await connect(idB);
  await feed(1).getByText('reconnected to task 1').waitFor();
  assert.equal(await panel(1).locator('#source').textContent(),'实时');
  await panel(1).locator('#notice').waitFor({state:'hidden'});
  await tab.evaluate(()=>{
    window.send(1,window.delayed);
    const first=document.querySelector('iframe');
    first.srcdoc=first.srcdoc;
  });
  // Require a new handshake before inspecting the reloaded iframe's contents.
  await tab.waitForFunction(()=>window.handshakes.filter(([i])=>i===0).length>=2);
  await panel(0).getByRole('heading',{name:runs[0].title}).waitFor();
  await panel(0).locator('#tab-board').click();
  await feed(0).getByText(message).waitFor();
  assert.equal(await panel(1).locator('#title').textContent(),runs[1].title);
  assert.equal(await feed(1).getByText('reconnected to task 1').count(),1);
  assert.equal(await panel(1).locator('#notice').isVisible(),false);
  // The sandbox denies localStorage. Switching must still work for this frame.
  await changeLanguage('en',panel(2));
  assert.equal((await panel(2).locator('#tab-graph').textContent()).trim(),'Star map');
  assert.doesNotMatch(await panel(2).locator('#bridge').textContent(),/\p{Script=Han}/u);
  await changeLanguage('zh-CN',panel(2));
  assert.equal(await panel(2).locator('#phase').textContent(),'已交付');
  await panel(3).getByRole('heading',{name:legacy.title}).waitFor();
  await panel(3).locator('#bind').waitFor();
  const {handshakes,requests,legacyCalls}=await tab.evaluate(()=>({
    handshakes:window.handshakes,requests:window.requests,legacyCalls:window.legacyCalls
  }));
  assert.deepEqual(handshakes.map(([i])=>i).sort(),[0,0,1,2,3]);
  for(const [,init] of handshakes){
    assert.equal(init.protocolVersion,'2026-01-26');
    assert.equal(init.appInfo.name,'Stellaris');
    assert.equal(init.appInfo.version,pkg.version);
    assert.deepEqual(init.appCapabilities.availableDisplayModes,['inline','fullscreen']);
  }
  assert.deepEqual(legacyCalls,[[3,'stellaris_read',legacy.runId]]);
  assert.ok(requests.some(([i,,id])=>i===1&&id===missing));
  assert.ok(requests.every(([i,name,id])=>name==='stellaris_read'&&
    (i===0&&id===idA||i===1&&[idB,missing,delayed.runId].includes(id))),
    'only read explicitly bound runs, never reread a completed tool-result');
  assert.deepEqual(errors,[]);
  console.log('PASS MCP handshake, out-of-order result, refresh, reconnect, stale reply, reopen, escaped text, legacy fallback');
} finally { await browser.close(); }
