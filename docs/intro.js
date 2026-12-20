(() => {
  const button = document.querySelector('#introAction');
  const params = new URLSearchParams(location.search);
  const type = ['kp','imdb','series'].find(key => params.has(key));
  const series = type && type + '-' + params.get(type);
  if (!series || !/^(?:kp-\d+|series-\d+|imdb-tt\d+)$/.test(series)) return;
  const pref = 'nova.intro.auto.' + series;
  const read = key => { try { return localStorage.getItem(key) } catch { return null } };
  const write = (key,value) => { try { localStorage.setItem(key,value) } catch {} };
  let episode, segment, candidate, jumped, skip, timer, suggested;
  const valid = pair => Array.isArray(pair) && pair.length === 2 && pair.every(Number.isInteger) &&
    pair[0] >= 0 && pair[0] <= 600 && pair[1]-pair[0] >= 12 && pair[1]-pair[0] <= 180;
  const origin = fetch('intro-service.json').then(r=>r.json()).then(c=>c.origin && new URL(c.origin))
    .then(u=>u?.protocol === 'https:' ? u.origin : null).catch(()=>null);
  const endpoint = (host,key) => host + '/v1/intros/' + key;
  function reset() {
    episode = segment = candidate = null;
    jumped = suggested = false;
    clearTimeout(timer);
    button.hidden = true;
  }
  function select(key) {
    reset();
    episode = key;
    try { segment = JSON.parse(read('nova.intro.'+key)); } catch {}
    if (!valid(segment)) {
      try { segment = JSON.parse(read('nova.intro.season.'+key.slice(0,key.lastIndexOf('/')))) } catch { segment = null }
      suggested = valid(segment);
      if (!suggested) segment = null;
      origin.then(async host => {
        if (!host) return;
        const result = await fetch(endpoint(host,key)).then(r=>r.json());
        if (episode === key && (!segment || suggested) && valid(result.segment)) { segment = result.segment; suggested = false }
      }).catch(()=>{});
    }
  }
  function update(season,number,time,duration,playing,jump) {
    if (!season || !number || !duration) { reset(); return }
    const key = series+'/'+season+'/'+number;
    if (episode !== key) select(key);
    skip = jump;
    if (candidate) return;
    const inside = segment && time >= segment[0] && time < segment[1]-1 && duration > segment[1];
    button.hidden = !inside;
    if (inside && playing && !suggested && !jumped && read(pref)==='1') {
      jumped = true;
      jump(segment[1]);
    } else if (inside) button.textContent = suggested ? 'Пропустить по метке сезона' : 'Пропустить заставку';
  }
  function mark(start,end) {
    const pair = [Math.round(start),Math.round(end)];
    if (!episode || !valid(pair)) return;
    candidate = pair;
    button.textContent = 'Это была заставка';
    button.hidden = false;
    clearTimeout(timer);
    timer = setTimeout(()=>{ candidate = null; button.hidden = true },7000);
  }
  async function share(key,pair) {
    const host = await origin;
    if (!host || !confirm('Отправить границы заставки этой серии в NOVA?')) return;
    let token = read('nova.intro.voter');
    if (!token) { token = crypto.randomUUID(); write('nova.intro.voter',token) }
    const response = await fetch(endpoint(host,key),{method:'PUT',headers:{'Content-Type':'application/json'},body:JSON.stringify({token,segment:pair})});
    if (!response.ok) throw Error();
  }
  button.onclick = () => {
    if (candidate) {
      segment = candidate; candidate = null; clearTimeout(timer);
      write('nova.intro.'+episode,JSON.stringify(segment));
      write('nova.intro.season.'+episode.slice(0,episode.lastIndexOf('/')),JSON.stringify(segment));
      suggested = false; write(pref,'1');
      share(episode,segment).catch(()=>alert('Метка сохранена на устройстве. Сервер недоступен.'));
    } else if (segment) {
      if (suggested) write('nova.intro.'+episode,JSON.stringify(segment));
      suggested = false; jumped = true; write(pref,'1'); skip(segment[1]);
    }
    button.hidden = true;
  };
  window.novaIntro = {update,mark,reset, enabled:()=>read(pref)==='1', toggle:()=>write(pref,read(pref)==='1'?'0':'1')};
})();
