import { begin, post } from './ledger.mjs';

// A scripted, deliberately flawed first draft exercises exactly the same validation as MCP.
export function sample() {
  const t = Date.UTC(2000,0,1);
  const run = begin({
    title:'压测报告复核', taskA:'核对吞吐统计与样本来源', taskB:'核对启动参数与测试清单'
  }, 'demo', t);
  run.events[1].at += 1000;
  const send = (secs, action, task, text, evidence, revision) =>
    post(run,{runId:'demo',action,task,text,evidence,revision}, t + secs*1000);
  send(4,'submit','B','启动脚本的并发数与测试清单一致。','launch.sh  --concurrency 8   ·   manifest.json  concurrency = 8');
  send(6,'submit','A','初稿记录了 12% 的吞吐提升，数据来源待核。','baseline = 100 tokens/s   ·   progress = 112 tokens/s   ·   estimated');
  send(8,'accept','B','清单与脚本均为并发 8，参数核对通过。','--concurrency 8  =  manifest.concurrency (8)',1);
  send(10,'reject','A','112 是运行中的估算值。请用完整实测记录重算。','progress.json  ·  complete = false   /   仅限进度跟踪',1);
  send(13,'submit','A','已改用完整记录。吞吐由 100 增至 105，提升 5%。','final.json  ·  complete = true   /   (105 − 100) ÷ 100 = 5%');
  send(16,'accept','A','两轮测试口径一致，复算结果为 +5%，统计通过。','100 → 105 tokens/s   ·   2/2 runs complete   ·   concurrency 8',2);
  run.events.at(-1).at += 1000;
  return run;
}
