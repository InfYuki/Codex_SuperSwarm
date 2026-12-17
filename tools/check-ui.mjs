// Render only this project's own pages and a sandboxed MCP Apps host fixture.
import { chromium } from 'playwright-core';
import assert from 'node:assert/strict';
import pkg from '../package.json' with {type:'json'};
import { page as html } from '../plugins/super-swarm/server/view.mjs';
import { sample } from '../plugins/super-swarm/server/fixture.mjs';
import { begin,post } from '../plugins/super-swarm/server/ledger.mjs';

const browser=await chromium.launch({channel:process.env.BROWSER_CHANNEL||
  (process.platform==='win32'?'msedge':'chrome'),headless:true});
try {
  const tab=await browser.newPage();
  const errors=[];
  tab.on('pageerror',e=>errors.push(e.message));
  tab.setDefaultTimeout(8000);
  await tab.setContent(html({run:sample(),mode:'sample'}));
  for (const width of [320,400,600,790,1100,1440]) {
    await tab.setViewportSize({width,height:810});
    assert.ok(await tab.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),'overflow at '+width);
    assert.ok(await tab.evaluate(()=>{
      const rect=id=>document.querySelector(id).getBoundingClientRect();
      return rect('#memberA').right < rect('#memberB').left &&
        rect('#memberC').bottom < rect('#memberA').top &&
        rect('#memberA').bottom < rect('#memberV').top &&
        rect('#feed').bottom < rect('.transport').top;
    }),'overlap at '+width);
  }
  const check=async (selector,text)=>assert.equal(await tab.locator(selector).textContent(),text);
  await check('#phase','定向返工');
  await tab.click('#prev');await check('#phase','独立验收');
  await tab.click('#next');await tab.click('#memberB');
  assert.equal(await tab.locator('#feed .entry').count(),3);
  await tab.click('#proof');assert.equal(await tab.locator('#feed .evidence').count(),2);
  await tab.click('#resetFilter');await tab.click('#latest');
  await check('#counter','2 / 2 已通过');
  await tab.click('#play');await tab.click('#play');await check('#position','1 / 9');
  await tab.locator('#slider').press('End');await check('#phase','已交付');
  console.log('PASS responsive layout, filtering, evidence, pause, seek, replay');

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
  await panel(1).getByText('模拟回放').waitFor();
  await connect(idB);
  for(const i of [0,1,2]){
    await panel(i).getByRole('heading',{name:runs[i].title}).waitFor();
    await panel(i).locator('#bind').waitFor();
    assert.equal(await panel(i).locator('#bridge').textContent(),'MCP 已连接 · v'+pkg.version);
  }
  post(runs[0],{runId:idA,task:'A',action:'submit',text:message,evidence:'kept as plain text'});
  await tab.evaluate(run=>{window.runs[0]=run},runs[0]);
  await panel(0).getByText(message).waitFor();
  assert.equal(await panel(0).locator('img').count(),0);
  assert.equal(await panel(1).locator('#count').textContent(),'2');
  await connect(missing);
  await panel(1).locator('#notice').waitFor();
  assert.equal(await panel(1).locator('#title').textContent(),runs[1].title);
  assert.equal(await panel(1).locator('#feed .entry').count(),2);

  // Switch back while the previous read is pending. Its late reply must have no effect.
  await connect(delayed.runId);
  await tab.waitForFunction(()=>window.delayed);
  post(runs[1],{runId:idB,task:'B',action:'note',text:'reconnected to task 1'});
  await tab.evaluate(run=>{window.runs[1]=run},runs[1]);
  await connect(idB);
  await panel(1).getByText('reconnected to task 1').waitFor();
  await panel(1).locator('#notice').waitFor({state:'hidden'});
  await tab.evaluate(()=>{
    window.send(1,window.delayed);
    const first=document.querySelector('iframe');
    first.srcdoc=first.srcdoc;
  });
  // Require a new handshake before inspecting the reloaded iframe's contents.
  await tab.waitForFunction(()=>window.handshakes.filter(([i])=>i===0).length>=2);
  await panel(0).getByText(message).waitFor();
  assert.equal(await panel(1).locator('#title').textContent(),runs[1].title);
  assert.equal(await panel(1).getByText('reconnected to task 1').count(),1);
  assert.equal(await panel(1).locator('#notice').isVisible(),false);
  assert.equal(await panel(2).locator('#phase').textContent(),'已交付');
  await panel(3).getByRole('heading',{name:legacy.title}).waitFor();
  await panel(3).locator('#bind').waitFor();
  const {handshakes,requests,legacyCalls}=await tab.evaluate(()=>({
    handshakes:window.handshakes,requests:window.requests,legacyCalls:window.legacyCalls
  }));
  assert.deepEqual(handshakes.map(([i])=>i).sort(),[0,0,1,2,3]);
  for(const [,init] of handshakes){
    assert.equal(init.protocolVersion,'2026-01-26');
    assert.equal(init.appInfo.version,pkg.version);
    assert.deepEqual(init.appCapabilities.availableDisplayModes,['inline','fullscreen']);
  }
  assert.deepEqual(legacyCalls,[[3,'swarm_read',legacy.runId]]);
  assert.ok(requests.some(([i,,id])=>i===1&&id===missing));
  assert.ok(requests.every(([i,name,id])=>name==='swarm_read'&&
    (i===0&&id===idA||i===1&&[idB,missing,delayed.runId].includes(id))),
    'only read explicitly bound runs, never reread a completed tool-result');
  assert.deepEqual(errors,[]);
  console.log('PASS MCP handshake, out-of-order result, refresh, reconnect, stale reply, reopen, escaped text, legacy fallback');
} finally { await browser.close(); }
