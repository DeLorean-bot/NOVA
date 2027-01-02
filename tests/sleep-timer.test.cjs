const test=require('node:test')
const assert=require('node:assert/strict')
const timer=require('../electron/sleep-timer.cjs')

test('sleep deadline fires once and only for its own player', t=>{
  t.mock.timers.enable({apis:['Date','setTimeout'],now:5000})
  const tab={kind:'player'}, expired=[]
  timer.set(tab,15,item=>expired.push(item))
  assert.equal(tab.sleep.until,905000)
  t.mock.timers.tick(899999)
  assert.deepEqual(expired,[])
  t.mock.timers.tick(1)
  assert.equal(tab.sleep,undefined)
  t.mock.timers.tick(3600000)
  assert.deepEqual(expired,[tab])
})

test('changing duration, cancellation and leaving playback remove pending timers', t=>{
  t.mock.timers.enable({apis:['setTimeout']})
  const tab={kind:'player'}, fail=()=>assert.fail('stale timer fired')
  timer.set(tab,15,fail)
  timer.set(tab,30,fail)
  t.mock.timers.tick(900000)
  timer.set(tab,0,fail)
  timer.set(tab,60,fail)
  timer.cancel(tab)
  timer.cancel(tab)
  t.mock.timers.tick(7200000)
  assert.equal(tab.sleep,undefined)
})

test('reject invalid durations and non-player tabs', ()=>{
  for(const min of [-1,1,NaN,'15',1440]) assert.equal(timer.set({kind:'player'},min,()=>{}),false)
  for(const kind of ['site','trailer']) assert.equal(timer.set({kind},30,()=>{}),false)
})
