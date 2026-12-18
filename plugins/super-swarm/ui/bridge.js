// Included only in the MCP resource. A hand-selected run always wins over
// late notifications from the original invocation. No "most recent" lookup.
{
  const embedded = window.parent !== window;
  const valid = id => typeof id === 'string' && /^[a-f0-9]{32}$/.test(id);
  const field = $('connection').querySelector('input');
  let channel = '', binding = '', manual = false, stopped = false;
  let sequence = 0, pending = 0, timeout, fallback, poll;
  const send = message => window.parent.postMessage({jsonrpc:'2.0', ...message}, '*');
  function badge(label) {
    $('bridge').hidden = false;
    $('bridge').textContent = label + ' · v' + payload.version;
    $('bridge').dataset.ready = String(!!channel);
  }
  function notice(text = '') {
    $('notice').hidden = !text;
    $('notice').textContent = text;
  }
  function toggleConnection(open) {
    $('connection').hidden = !open;
    $('bind').setAttribute('aria-expanded', open);
    if (open) field.focus();
  }
  function lost(text) {
    if (!sample() && !run.done) {
      disconnected = true;
      renderSource();
    }
    notice(text);
  }
  function cancelRead() {
    clearTimeout(timeout);
    pending = 0;
  }
  function display(data) {
    if (!binding || data?.runId !== binding || !Array.isArray(data.events) || data.events.length < 2) return false;
    const changed = data.runId !== run.runId;
    if (!changed && data.events.length < run.events.length) return false;
    notice();
    if (disconnected) {
      disconnected = false;
      renderSource();
    }
    if (!changed && data.events.length === run.events.length) return true;
    run = data;
    if (changed) {
      toggleConnection(false);
      filter = ''; reviewing = false; telemetry = false;
      boardOpened = activeTab==='board';
      $('boardSearch').value = ''; $('memberSearch').value = '';
      for (const d of document.querySelectorAll('details[open]')) d.open = false;
      for (const view of document.querySelectorAll('.page')) view.scrollTop = 0;
      go(data.events.length, true);
      if (boardOpened) board.scrollTop=board.scrollHeight;
    } else {
      if (following) cursor = data.events.length;
      render();
    }
    return true;
  }
  function receive(id, result) {
    if (stopped || id !== pending) return;
    cancelRead();
    const data = result?.structuredContent ?? result;
    if (!result?.isError && data?.runId === binding && Array.isArray(data.events) && data.events.length >= 2) {
      display(data);
      return;
    }
    binding = '';
    lost('无法读取该运行，请检查 ID 或工具授权。保留上一次显示的内容。');
  }
  async function refresh() {
    if (stopped || !channel || !binding || pending || (binding === run.runId && run.done)) return;
    const id = pending = ++sequence;
    const args = {runId:binding};
    timeout = setTimeout(() => {
      cancelRead();
      lost('读取超时，请检查连接。面板将自动重试。');
    }, 8000);
    if (channel === 'mcp') {
      send({id, method:'tools/call', params:{name:'swarm_read', arguments:args}});
    } else {
      try { receive(id, await window.openai.callTool('swarm_read', args)); }
      catch { receive(id, null); }
    }
  }
  function bind(id) {
    if (!valid(id)) return;
    cancelRead();
    binding = id;
    notice();
    if (run.runId === id) toggleConnection(false);
    refresh();
  }
  function toolResult(data) {
    if (manual || !valid(data?.runId)) return;
    if (!binding) binding = data.runId;
    if (display(data)) cancelRead();
  }
  function connected(kind) {
    channel = kind;
    clearTimeout(fallback);
    cancelRead();
    badge(kind === 'mcp' ? 'MCP 已连接' : '兼容模式已连接');
    notice();
    $('bind').hidden = false;
  }
  function connect() {
    field.value = field.value.trim();
    if (!field.reportValidity() || !valid(field.value)) return;
    manual = true;
    bind(field.value);
  }
  $('bind').onclick = () => toggleConnection($('connection').hidden);
  $('connection').querySelector('button').onclick = connect;
  field.onkeydown = e => { if (e.key === 'Enter') { e.preventDefault(); connect(); } };

  // Older hosts can provide structuredContent directly through window.openai.
  // Do not issue a second request when the standard MCP Apps handshake succeeds.
  function legacyState(globals) {
    if (manual || channel !== 'legacy' || stopped || !globals) return;
    const id = globals.toolInput?.runId;
    if (valid(id) && binding !== id) { cancelRead(); binding = id; }
    toolResult(globals.toolOutput);
    refresh();
  }
  function useFallback() {
    if (channel || stopped) return;
    if (window.openai && (window.openai.toolOutput || typeof window.openai.callTool === 'function')) {
      connected('legacy');
      legacyState(window.openai);
    } else {
      badge('宿主未连接');
      notice('尚未收到宿主响应。请在新建的本地会话中打开 SuperSwarm。');
    }
  }
  window.addEventListener('openai:set_globals', e => legacyState(e.detail?.globals));
  window.addEventListener('message', e => {
    const msg = e.data;
    if (stopped || !embedded || e.source !== window.parent || msg?.jsonrpc !== '2.0') return;
    if (msg.id === 'start' && channel !== 'mcp') {
      if (!msg.result) { useFallback(); return; }
      connected('mcp');
      send({method:'ui/notifications/initialized', params:{}});
      refresh();
    } else if (msg.method === 'ui/resource-teardown' && msg.id != null) {
      stopped = true; clearInterval(poll); clearTimeout(fallback); cancelRead(); pause();
      send({id:msg.id, result:{}});
    } else if (channel === 'mcp') {
      if (msg.method === 'ui/notifications/tool-input' && !manual) {
        const id = msg.params?.arguments?.runId;
        if (valid(id) && binding !== id) bind(id);
      } else if (msg.method === 'ui/notifications/tool-result') {
        toolResult(msg.params?.structuredContent);
      } else if (pending && msg.id === pending) {
        receive(msg.id, msg.result);
      }
    }
  });
  badge('正在连接宿主');
  poll = setInterval(() => { if (!document.hidden) refresh(); }, 3000);
  if (embedded) {
    fallback = setTimeout(useFallback, 4000);
    send({id:'start', method:'ui/initialize', params:{
      appInfo:{name:'SuperSwarm',version:payload.version},
      appCapabilities:{availableDisplayModes:payload.displayModes},protocolVersion:'2026-01-26'
    }});
  } else useFallback();
}
