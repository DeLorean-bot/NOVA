const { test }=require('node:test')
const assert=require('node:assert/strict')
const { moodIntent, viewerSearch, moodCandidates }=require('../src/mood.ts')
const { EMPTY_TASTE }=require('../src/taste.ts')
const viewer={taste:EMPTY_TASTE,scores:{},favorites:[],history:[]}
const movie=(id,title,genres,description='',age='16+')=>({id,title,genres:genres.split(' '),description,age,rating:7,year:2020,type:'film'})
const pool=[
 movie(1,'Каникулы','комедия приключения','Вечеринка друзей'),
 movie(2,'Страх','ужасы триллер','Проклятый дом'),
 movie(3,'Станция','фантастика драма','Полёт к далёкой планете'),
 movie(4,'Город','фантастика боевик','Неон, андроиды и мегакорпорации'),
 movie(5,'Друзья','комедия ужасы','Друзья и зомби'),
 movie(6,'Вместе','семейный мультфильм','Дружба','6+'),
 movie(7,'Взрослый','семейный комедия','', '18+'),
 movie(8,'Дело','детектив триллер','Расследование')
]
const pick=(q,v=viewer)=>viewerSearch(pool,[],q,[],v).map(m=>m.id)
test('context and mood combine, negative constraints survive mixing',()=>{
 assert.equal(pick('сижу сдрузьями')[0],1)
 assert.ok(pick('с друзьями хочу страшное').includes(2))
 assert.ok(!pick('с друзьями хочу страшное').includes(1))
 assert.ok(pick('хочу что-то смешное без ужасов').includes(1))
 assert.ok(!pick('хочу что-то смешное без ужасов').includes(5))
 assert.ok(pick('с друзьями без ужасов и триллеров').every(id=>![2,5,8].includes(id)))
 assert.deepEqual(pick('с детьми'),[6])
})
test('atmosphere beats arbitrary sci-fi, exact title search still works',()=>{
 assert.deepEqual(pick('играл в киберпанк'),[4])
 assert.deepEqual(pick('что посмотреть про космос'),[3])
 assert.equal(pick('Друзья')[0],5)
 assert.equal(moodIntent('Ведьмак'),undefined)
 assert.equal(moodIntent('https://example.org/посоветуй'),undefined)
 assert.ok(pick('в духе Станции').includes(4))
})
test('unwind, birthday, weather and explicit dislike',()=>{
 for(const q of ['мне грустно','мне одиноко','сегодня день рождения','что посмотреть в дождь','после работы','хочу поплакать'])assert.ok(pick(q).length,q)
 assert.deepEqual(pick('играл в киберпанк',{...viewer,taste:{...EMPTY_TASTE,disliked:[pool[3]]}}),[])
})
test('lookup uses title probes and catalogue pages for mood queries',async()=>{
 const names=[],pages=[]
 const search=async q=>{names.push(q);return {movies:[]}}
 const page=async t=>{pages.push(t);return {movies:[]}}
 await moodCandidates(moodIntent('мне грустно'),search,page)
 assert.deepEqual(pages,['films','series'])
 assert.deepEqual(names,['Невероятная жизнь Уолтера Митти','Приключения Паддингтона'])
 await moodCandidates(moodIntent('играл в киберпанк'),search,page)
 assert.ok(names.includes('Бегущий по лезвию 2049'))
})

test('feeling sad and lonely are distinct from explicitly asking to cry',()=>{
 assert.equal(moodIntent('мне грустно').label(false),'Грустно')
 assert.equal(moodIntent('мне одиноко').label(false),'Одиноко')
 assert.ok(pick('мне грустно хочу поплакать').includes(3))
 assert.ok(!pick('мне одиноко').includes(5))
 assert.equal(moodIntent('Feeling lonely').label(true),'Feeling lonely')
})
