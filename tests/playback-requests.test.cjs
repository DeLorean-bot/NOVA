const test = require('node:test');
const assert = require('node:assert/strict');
const {createPlayerLookup} = require('../electron/playback-requests.cjs');

test('details and play share one lookup and refresh after five minutes', async () => {
  let now = 0, calls = 0;
  const get = createPlayerLookup(async id => [id, ++calls], () => now);
  const first = get(7);
  assert.equal(get(7), first);
  assert.deepEqual(await first, [7, 1]);
  assert.deepEqual(await get(8), [8, 2]);
  assert.deepEqual(await get(7), [7, 1]);
  now = 300000;
  assert.deepEqual(await get(7), [7, 3]);
  assert.deepEqual(await get(7, true), [7, 4]);
});

test('failed prefetch does not poison playback', async () => {
  let calls = 0;
  const get = createPlayerLookup(() => {
    if (!calls++) throw Error('offline');
    return ['player'];
  });
  await assert.rejects(get(9), /offline/);
  assert.deepEqual(await get(9), ['player']);
});

test('episode click reports new coordinates before trailing sync even in an event burst', () => {
  const host = 'https://delorean-bot.github.io';
  const timers = new Map(), handlers = {}, win = {};
  let id = 0, message;
  const episodes = [1,2].map(n => ({
    textContent:'Episode '+n, className:n===1?'x-active-pl':'', closest:()=>null,
    click(){ episodes[0].className=''; this.className='x-active-pl'; },
  }));
  const parent = {postMessage(){}};
  const document = { querySelector:()=>null, querySelectorAll:s=>s.includes('playlist1 ') ? episodes : [],
    createElement:()=>({}),head:{append(){}},addEventListener:(event,fn)=>{handlers[event]=fn} };
  require('node:vm').runInNewContext(require('node:fs').readFileSync('electron/vibix-controls.js','utf8'), {
    window:win,parent,document,location:{ancestorOrigins:[host],origin:'https://example.kinescopecdn.net',pathname:'/680661398/embed/1'},
    addEventListener:(_,fn)=>{message=fn},clearTimeout:key=>timers.delete(key),
    setTimeout:(fn,ms)=>{timers.set(++id,{fn,ms});return id}
  });
  const send = action => message({origin:host,source:parent,data:{type:'nova:control',action,value:1,expected:'Episode 2'}});
  function flushImmediate(){
    for(const [key,timer] of timers) if(!timer.ms){ timers.delete(key);timer.fn(); }
  }
  send('read'); flushImmediate();
  assert.equal(win.__novaVibixPlayback.episode.episode,1);
  send('episodes'); flushImmediate();
  assert.equal(win.__novaVibixPlayback.episode.episode,2);
  const before = id;
  for(let i=0;i<100;i++) handlers.volumechange();
  assert.equal(id,before);
  assert.equal(timers.size,1);
});
