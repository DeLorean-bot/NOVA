const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const { preferredTrack } = require('../electron/playback-choice.cjs');

test('M3U import keeps HTTPS channels, metadata and order without opening arbitrary URLs', () => {
  const ts = require('typescript');
  const mod = {};
  vm.runInNewContext(ts.transpile(fs.readFileSync('src/m3u.ts','utf8'), {
    module:ts.ModuleKind.CommonJS, target:ts.ScriptTarget.ES2022,
  }), { exports:mod, URL });
  const result = mod.parseM3U('\uFEFF#EXTM3U\r\n#EXTINF:-1 group-title="Спорт, HD",Канал 1\r\nhttps://example.org/a.m3u8\r\nhttps://example.org/a.m3u8\nfile:///bad\njavascript:bad\nhttps://name:password@example.org/a\n#EXTGRP:News\nhttps://example.org/b');
  assert.equal(result.length, 2);
  assert.equal(result[0].name, 'Канал 1');
  assert.equal(result[0].group, 'Спорт, HD');
  assert.equal(result[1].group, 'News');
  assert.throws(() => mod.parseM3U('#EXTM3U\n#EXT-X-TARGETDURATION:5\nhttps://example.org/1.ts'));
});

test('Vibix preserves real frame rates and selects matching original menu labels only', () => {
  const host = 'https://delorean-bot.github.io';
  let message, state, clicked;
  const labels = ['2160p60','1440p60','1080p60','720p60','480p','360p','240p','144p','Авто','4K UHD','1440p HD','Качество'];
  const nodes = labels.map(textContent => ({textContent, parentElement:{}, closest:()=>null, click:()=>{ clicked=textContent; }}));
  const parent = {postMessage: data=>{state=data.state}};
  const document = {querySelector:()=>null, querySelectorAll: s=>s.includes('settings') ? nodes : [],
    createElement:()=>({}), head:{append(){}}, addEventListener(){}};
  vm.runInNewContext(fs.readFileSync('electron/vibix-controls.js','utf8'), {window:{},parent,document,
    location:{ancestorOrigins:[host],origin:'https://example.kinescopecdn.net',pathname:'/680661398/embed/1'},
    clearTimeout(){},setTimeout:f=>f(),addEventListener:(name,fn)=>{message=fn}});
  const send = data => message({origin:host,source:parent,data:{type:'nova:control',...data}});
  send({action:'read'});
  assert.deepEqual(Array.from(state.quality, q=>q.label), labels.slice(0,-1));
  send({action:'quality',value:0,expected:'2160p60 4K'});
  assert.equal(clicked, undefined);
  send({action:'quality',value:0,expected:'2160p60'});
  assert.equal(clicked,'2160p60');
});

test('quality breaks ties only within the selected voice', () => {
  const translations = ['1080p','2K','4K'].map(quality=>({name:'Dub',quality}));
  assert.equal(preferredTrack({translations:translations.slice(0,2)}, {voice:'dub'}),1);
  assert.equal(preferredTrack({translations}, {voice:'dub'}),2);
  assert.equal(preferredTrack({translations}, {voice:'dub',quality:'1080p'}),0);
});

test('Bundled channels are unique, HTTPS and include sport on both platforms', () => {
  const ts = require('typescript');
  const mod = {};
  vm.runInNewContext(ts.transpile(fs.readFileSync('src/m3u.ts','utf8'), {
    module:ts.ModuleKind.CommonJS, target:ts.ScriptTarget.ES2022,
  }), { exports:mod, URL });
  const raw = fs.readFileSync('src/nova-ru.m3u','utf8');
  const all = mod.parseM3U(raw);
  assert.equal(all.length, raw.match(/^#EXTINF:/gm).length);
  assert.ok(all.every(c => c.group && c.name && !new URL(c.url).search));
  const desktop = mod.parseM3U(raw.replace(/^#NOVA-ANDROID\r?\n#EXTINF:.*\r?\nhttps:.*$/gm, ''));
  assert.equal(desktop.length, all.length - (raw.match(/^#NOVA-ANDROID/gm)||[]).length);
  assert.ok(desktop.some(c => c.group === 'Спорт'));
});
