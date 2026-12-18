// Render the same resource Codex receives, including live growth, history and retirement.
import assert from 'node:assert/strict';
import { chromium } from 'playwright-core';
import { begin,post } from '../plugins/stellaris/server/ledger.mjs';
import { teamExample } from '../plugins/stellaris/server/team-example.mjs';
import { page } from '../plugins/stellaris/server/view.mjs';

const browser=await chromium.launch({channel:process.env.BROWSER_CHANNEL||'msedge',headless:true});
try {
  const tab=await browser.newPage({viewport:{width:396,height:772},reducedMotion:'reduce'});
  tab.setDefaultTimeout(8500);
  const errors=[];
  tab.on('pageerror',error=>errors.push(error.message));
  tab.on('dialog',async dialog=>{errors.push(dialog.type());await dialog.dismiss()});
  const demo=teamExample();
  await tab.setContent(page({mode:'sample',run:demo}));
  const seek=async (surface,n)=>surface.locator('#slider').evaluate((s,i)=>{
    s.value=i;
    s.dispatchEvent(new Event('input'));
  },n);
  const text=(s,selector)=>s.locator(selector).textContent();
  const count=(s,selector)=>s.locator(selector).count();
  const stars=s=>count(s,'#nodes .member');
  const change=(s,language)=>s.locator('#language').selectOption(language);
  const show=(s,tab)=>s.locator('#tab-'+tab).click();
  const step=action=>demo.events.find(e=>e.action===action).seq;
  await seek(tab,1);
  assert.equal(await stars(tab),1);
  assert.equal(await count(tab,'#threads details'),0);
  for(const e of demo.events){
    await seek(tab,e.seq);
    const members=Object.values(demo.members).filter(m=>m.joinedAt<=e.seq);
    assert.equal(await stars(tab),members.length);
    assert.equal(await count(tab,'.person'),members.length);
    assert.equal(await count(tab,'.member.released'),members.filter(m=>m.releasedAt<=e.seq).length);
    assert.equal(await text(tab,'#memberCount'),String(members.length));
    const expected=e.targets?.length??(e.to==='all'?0:1);
    assert.equal(await count(tab,'.routes .hot'),expected, 'current routes at #'+e.seq);
  }
  assert.equal(await text(tab,'#counter'),'2 / 2 已通过');
  await tab.click('#replayTeam');
  await tab.click('#play');
  assert.equal(await stars(tab),1);
  assert.equal(await count(tab,'.routes [data-to]'),0);
  const dual=demo.events.find(e=>e.action==='submit' && e.targets?.length===2).seq;
  await seek(tab,dual);
  await tab.click('#oneLink');
  const links=await tab.locator('.routes [data-to]').evaluateAll(paths=>paths.map(p=>[p.dataset.from,p.dataset.to]));
  assert.deepEqual(links,[['A','V'],['A','R2']]);
  await tab.click('#allLinks');
  await show(tab,'overview');
  await tab.locator('#threads details[data-id="A"] summary').click();
  const detail=tab.locator('#threads details[data-id="A"] .review-info');
  assert.match(await detail.innerText(),/0\/2/);
  await seek(tab,dual+1);
  assert.match(await detail.innerText(),/1\/2/);
  assert.equal(await text(tab,'#counter'),'1 / 2 已通过');
  await change(tab,'en');
  assert.match(await detail.innerText(),/1\/2 votes/);
  assert.equal(await text(tab,'#counter'),'1 / 2 approved');
  await seek(tab,dual+2);
  assert.equal(await text(tab,'#counter'),'2 / 2 approved');
  await show(tab,'members');
  await tab.fill('#memberSearch','engineer');
  assert.equal(await count(tab,'.person'),1);
  await tab.click('.person.retired');
  assert.ok(await count(tab,'.entry.release')===1);
  assert.equal(await count(tab,'.entry.reject'),0);
  await seek(tab,step('add_worker')-1);
  assert.ok(!await tab.locator('#resetFilter').isVisible());
  await seek(tab,demo.events.length);
  await tab.click('#proof');
  assert.equal(await count(tab,'#feed .evidence'),demo.events.filter(e=>e.evidence).length);
  await tab.click('#messages');
  // The language picker deliberately retains both languages' own names.
  assert.doesNotMatch((await tab.locator('body').innerText()).replace(/^中文$/m,''),/\p{Script=Han}/u);
  for (const [width,height] of [[300,570],[320,652],[396,780],[720,670],[1260,860]]) {
    await tab.setViewportSize({width,height});
    for (const lang of ['en','zh-CN']) {
      await change(tab,lang);
      for(const view of ['overview','board','members','graph']){
        await show(tab,view);
        const spills=await tab.evaluate(()=>[document.documentElement,...document.querySelectorAll('main section:not([hidden]),header,footer')].filter(n=>n.scrollWidth>n.clientWidth+1).map(n=>n.id||n.tagName));
        assert.deepEqual(spills,[],[lang,width,view,spills].join(' '));
      }
    }
  }
  console.log('PASS growing roster, replay without future members, multi-review links and votes, retirement, narrow bilingual views');

  // A direct handoff writes two events atomically. Both intermediate frames
  // must still make sense to someone scrubbing the playback timeline.
  const transfer=begin({title:'Handoff',workers:[{id:'W1',role:'Editor',task:'Fix help'}]},'demo');
  post(transfer,{runId:'demo',action:'handoff',task:'W1',member:'W2',role:'Copy editor',text:'Change owner'});
  await tab.goto('about:blank');
  await tab.setContent(page({mode:'sample',run:transfer}));
  await change(tab,'en');
  await seek(tab,1);
  assert.equal(await stars(tab),2);
  await seek(tab,2);
  assert.equal(await text(tab,'#memberW1 small'),'Handed off');
  assert.equal(await text(tab,'#memberW2 small'),'Working');
  await seek(tab,3);
  assert.equal(await text(tab,'#memberW1 small'),'Released');
  await seek(tab,2);
  await change(tab,'zh-CN');
  assert.equal(await text(tab,'#memberW1 small'),'已交接');
  assert.deepEqual(errors,[]);
  console.log('PASS direct handoff and both sides of automatic release');

  // One-worker run with a single event must be bindable. The host supplies the
  // next versions by the real read-only polling path, including while reviewing history.
  const runId='d'.repeat(32);
  const run=begin({title:'Migration <check>',workers:[{id:'DB',task:'迁移 A 表',role:'Database specialist'}]},runId);
  const send=(action,fields)=>post(run,{runId,action,text:action,...fields});
  const reads=[];
  await tab.exposeFunction('readTeam',(name,args)=>{
    reads.push([name,args.runId]);
    return structuredClone(run);
  });
  await tab.route('https://team.test/**',r=>r.fulfill({contentType:'text/html',body:
    '<body style="margin:0"><iframe style="width:100%;height:100%;border:none" sandbox="allow-scripts"></iframe></body>'}));
  await tab.goto('https://team.test/');
  await tab.setViewportSize({width:382,height:745});
  await tab.evaluate(({source,runId})=>{
    const f=document.querySelector('iframe');
    const reply=body=>f.contentWindow.postMessage({jsonrpc:'2.0',...body},'*');
    window.addEventListener('message',async e=>{
      if(e.source!==f.contentWindow||e.data?.jsonrpc!=='2.0')return;
      const {id,method,params}=e.data;
      if(method==='ui/initialize')reply({id,result:{protocolVersion:'2026-01-26',hostCapabilities:{serverTools:{}},hostInfo:{name:'test',version:'1'},hostContext:{displayMode:'fullscreen'}}});
      if(method==='ui/notifications/initialized') reply({method:'ui/notifications/tool-input',params:{arguments:{runId}}});
      if(method==='tools/call') reply({id,result:{structuredContent:await window.readTeam(params.name,params.arguments)}});
    });
    f.srcdoc=source;
  },{source:page(),runId});
  const frame=tab.frameLocator('iframe');
  const wait=async selector=>frame.locator(selector).waitFor({state:'attached'});
  await wait('#memberDB');
  assert.equal(await text(frame,'#position'),'1 / 1');
  assert.equal(await stars(frame),2);
  const malicious='<img src=x onerror=alert(1)>';
  send('add_worker',{member:'UX',role:malicious,text:'验证界面'});
  await wait('#memberUX');
  assert.equal(await stars(frame),3);
  assert.equal(await text(frame,'#memberUX .role'),malicious);
  assert.equal(await count(frame,'img'),0);
  await seek(frame,1);
  send('add_verifier',{member:'AUDIT',role:'Audit'});
  send('set_reviewers',{task:'DB',reviewers:['AUDIT']});
  await frame.locator('#position').filter({hasText:'1 / 4'}).waitFor();
  assert.equal(await stars(frame),2);
  await frame.locator('#latest').click();
  await wait('#memberAUDIT');
  assert.equal(await stars(frame),4);
  send('submit',{task:'DB',member:'DB',evidence:'Integrity verified'});
  send('release',{member:'DB',resource:'idle'});
  send('reject',{task:'DB',member:'AUDIT',revision:1,round:1,evidence:'Redo'});
  send('handoff',{task:'DB',member:'DB2',role:'Recovery engineer'});
  await wait('#memberDB2');
  await wait('#memberDB.released');
  await change(frame,'en');
  assert.equal(await text(frame,'#title'),run.title);
  assert.equal(await text(frame,'#memberDB2 small'),'Rework');
  await show(frame,'overview');
  assert.equal(await text(frame,'#threads details[data-id="DB"] summary b'),'迁移 A 表');
  await frame.locator('#threads details[data-id="DB"] summary').click();
  assert.match(await text(frame,'#threads details[data-id="DB"] .review-info'),/Recovery engineer/);
  assert.ok(reads.length>=4 && reads.every(([name,id])=>name==='stellaris_read' && id===runId));
  assert.deepEqual(errors,[]);
  console.log('PASS live MCP polling from a single event, add members, pause, catch up, released author, handoff and escaped role');
} finally {
  await browser.close();
}
