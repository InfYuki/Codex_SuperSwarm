// Render only this project's own pages and a sandboxed MCP Apps host fixture.
import { chromium } from 'playwright-core';
import assert from 'node:assert/strict';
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

  // Two host instances, each only allowed to see its own run. The iframe has an opaque origin.
  const idA='a'.repeat(32), idB='b'.repeat(32);
  const runs=[idA,idB].map((runId,i)=>begin({title:'task '+i,taskA:'A',taskB:'B'},runId));
  const message='<img src=x onerror=alert(1)>';
  // Give the outer frame a site origin. A sandboxed srcdoc below about:blank
  // triggers a Chromium SiteInstance assertion on some Windows builds.
  await tab.route('https://host.test/**', route=>route.fulfill({contentType:'text/html',
    body:'<iframe sandbox="allow-scripts"></iframe><iframe sandbox="allow-scripts"></iframe>'}));
  await tab.goto('https://host.test/');
  await tab.evaluate(({source,runs})=>{
    window.runs=runs;
    const panels=[...document.querySelectorAll('iframe')];
    window.requests=[];
    window.addEventListener('message',e=>{
      const i=panels.findIndex(p=>e.source===p.contentWindow);
      if(i<0)return;
      const send=data=>e.source.postMessage({jsonrpc:'2.0',...data},'*');
      const {id,method,params}=e.data;
      if(method==='ui/initialize')send({id,result:{protocolVersion:'2026-01-26',hostCapabilities:{}}});
      if(method==='ui/notifications/initialized')
        send({method:'ui/notifications/tool-input',params:{arguments:i===1?{}:{runId:runs[i].runId}}});
      if(method==='tools/call'){
        window.requests.push([i,params.name,params.arguments.runId]);
        const ok=params.arguments.runId===runs[i].runId;
        send({id,result:ok?{structuredContent:runs[i]}:{isError:true}});
      }
    });
    for(const p of panels)p.srcdoc=source;
  },{source:html(),runs});
  const panel=i=>tab.frameLocator('iframe').nth(i);
  await panel(1).getByText('模拟回放').waitFor();
  await panel(1).locator('#bind').click();
  await panel(1).getByLabel('运行 ID').fill(idB);
  await panel(1).getByRole('button',{name:'连接',exact:true}).click();
  for(const i of [0,1])await panel(i).getByRole('heading',{name:'task '+i}).waitFor();
  post(runs[0],{runId:idA,task:'A',action:'submit',text:message,evidence:'kept as plain text'});
  await tab.evaluate(run=>{window.runs[0]=run},runs[0]);
  await panel(0).getByText(message).waitFor();
  assert.equal(await panel(0).locator('img').count(),0);
  assert.equal(await panel(1).locator('#count').textContent(),'2');
  const requests=await tab.evaluate(()=>window.requests);
  assert.ok(requests.length>=3&&requests.every(([i,name,id])=>name==='swarm_read'&&id===runs[i].runId));
  await tab.evaluate(()=>{const f=document.querySelector('iframe'); f.srcdoc=f.srcdoc});
  await panel(0).getByText(message).waitFor();
  assert.deepEqual(errors,[]);
  console.log('PASS simulated MCP host, handshake, two bindings, refresh, reopen, escaped text');
} finally { await browser.close(); }
