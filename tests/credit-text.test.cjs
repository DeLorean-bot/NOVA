const test=require('node:test')
const assert=require('node:assert/strict')
const {hasCredits}=require('../electron/credit-text.cjs')
const {reachedFinale}=require('../electron/playback.cjs')
test('credit cards and graphical titles are recognized by role',()=>{
  for(const card of ['PRODUCTION DESIGNER\nBRUCE ALAN MILLER','DIRECTED BY\nAlan Miller','Режиссёр-постановщик\nИван Иванов','CAMERA OPERATOR\nDAVID TUCKER'])
    assert.equal(hasCredits(card),true,card)
})
test('ordinary text, time and isolated role words are insufficient',()=>{
  for(const text of ['1:50:53 / 1:56:36','I work as a camera operator\nDo you?','Directed by','Chapter 5\nTwo days later','На следующий день\nМосква'])
    assert.equal(hasCredits(text),false,text)
})
test('early confirmed credits complete the film, not paused playback or an intermediate episode',()=>{
  const frames={duration:6996,time:5750,credits:true}
  assert.ok(reachedFinale({type:'film'},frames,2))
  assert.ok(!reachedFinale({type:'film'},frames,0))
  assert.ok(!reachedFinale({type:'film'},{...frames,seeking:true},2))
  assert.ok(!reachedFinale({type:'series'},frames,2))
  assert.ok(!reachedFinale({type:'film',watchedSeconds:5800},{...frames,credits:false},2))
})
const {detectText}=require('../electron/credit-signals.cjs')
test('graphic credits can separate role and name by several cards',()=>{
  for(const [role,name] of [['FIRST ASSISTANT EDITOR','JULIA DAWSON'],['РЕЖИССЁР МОНТАЖА','Анна Иванова'],['SOUND\nDESIGNER','Mark Williams']]){
    const history=[]
    assert.equal(detectText(role,history,1),false)
    assert.equal(detectText(role.replaceAll('I','l'),history,3),false)
    assert.equal(detectText(name,history,6),true)
    assert.equal(detectText(name,history,16),false)
  }
})
test('name sequences use distinct people and frames or known cast',()=>{
  const history=[]
  for(const [i,name] of ['DAVID BELL','DAVID BELL','JULIA LEE','MARK HILL'].entries()){
    assert.equal(detectText(name,history,i*2),i===3)
  }
  assert.equal(detectText('Анна Иванова',[],0,{actors:'Максим Иванов, Анна Иванова'}),true)
  assert.equal(detectText('Иван Петров — Монтаж'),true)
  assert.equal(detectText('EDITED BY: JULIA DAWSON'),true)
  assert.equal(detectText('Мы только закончили монтаж.\nДобро пожаловать!'),false)
})

test('a repeated credits frame reuses readings but still advances the signal window', {skip:process.platform!=='win32'}, async()=>{
  const {recognize}=require('../electron/credit-text.cjs')
  const cache={fingerprint:'same',text:['PRODUCTION DESIGNER','']}
  const history=[[],[]]
  const image={resize(){throw Error('unexpected OCR pass')}}
  assert.equal(await recognize(image,()=>true,{cache,history,time:1,fingerprint:'same'}),false)
  cache.text=['BRUCE ALAN MILLER','']
  cache.fingerprint='name'
  assert.equal(await recognize(image,()=>true,{cache,history,time:4,fingerprint:'name'}),true)
  assert.equal(await recognize(image,()=>true,{cache,history,time:18,fingerprint:'name'}),false)
})
