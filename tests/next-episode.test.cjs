const test=require('node:test')
const assert=require('node:assert/strict')
const {eligible,valid,offer}=require('../electron/next-episode.cjs')
const facts={episode:{season:2,episode:4},duration:2600,time:2500}
test('autoplay requires an active episode and stops at both kinds of finales',()=>{
  assert.ok(eligible(facts))
  for(const patch of [{episode:null},{seasonFinale:true},{finalEpisode:true},{seeking:true},{paused:true},{duration:180},{time:100}]){
    assert.ok(!eligible({...facts,...patch}))
  }
})
test('pause, seeking, manual episode changes and jumps invalidate a countdown',()=>{
  const p={key:'2:4',at:Date.now()-5000,time:2495,duration:2600}
  assert.ok(valid(p,facts))
  for(const patch of [{episode:{season:2,episode:5}},{paused:true},{seeking:true},{time:2380},{time:2550},{duration:2700}]){
    assert.ok(!valid(p,{...facts,...patch}))
  }
})
test('Collaps only offers a verified episode in the current season, and respects cancellation',async()=>{
  let calls=0
  const wc={isDestroyed:()=>false,executeJavaScriptInIsolatedWorld:async()=>{calls++;return false}}
  const tab={view:{webContents:wc},seasonInfo:{available:new Set(['3:1'])},targetUrl:'https://api.embf.net/embed/kp/123?season=2&episode=4'}
  const run=()=>offer(tab,facts,()=>true,false,false,()=>assert.fail('cancelled'))
  await run()
  assert.equal(calls,0)
  tab.seasonInfo.available.add('2:5')
  await run();await run()
  assert.equal(calls,1)
})
