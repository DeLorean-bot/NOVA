const test = require('node:test');
const assert = require('node:assert/strict');
const { reachedFinale } = require('../electron/playback.cjs');

test('finale survives a provider removing the player before ended', () => {
  const film = {type:'film', completed:true};
  const end = {duration:3600, time:3597};
  assert.equal(reachedFinale(film, end, 3), true);
  assert.equal(reachedFinale(film, end, 0), false);
  assert.equal(reachedFinale(film, {...end,seeking:true}, 3), false);
  assert.equal(reachedFinale({...film,completed:false}, {...end,ended:true}, 3), false);
  assert.equal(reachedFinale(film, {...end,ended:true}, 0), true);
});

test('only confirmed series finales prompt for a title rating', () => {
  const show = {type:'series',watchedSeconds:1800};
  const end = {ended:true,duration:1850,time:1850};
  assert.equal(reachedFinale(show,end,0),false);
  assert.equal(reachedFinale(show,{...end,finalEpisode:true},0),true);
  assert.equal(reachedFinale(show,{...end,finalEpisode:true,duration:30},0),false);
});

test('all ten saved ratings affect affinity, overriding an older like', async () => {
  const { tasteModel, EMPTY_TASTE } = await import('../src/taste.ts');
  const movie = {id:11, genres:['драма']};
  const taste = {...EMPTY_TASTE,liked:[movie]};
  let previous = -Infinity;
  for (let value=1; value<=10; value++) {
    const model = tasteModel([],[],taste,{11:{movie,value}});
    const weight = model.affinity({id:12,genres:['драма']});
    assert.ok(weight > previous);
    assert.equal(weight > 0,value >= 6);
    previous = weight;
  }
});
