(() => {
  'use strict';
  const $ = id => document.getElementById(id);
  const controls = $('controls'), play = $('play'), seek = $('seek'), options = $('options');
  if (!location.hash.startsWith('#nova')) return;
  let syncTimer;
  let frame, origin, playing = false, started = false, time = 0, duration = 0;
  let title = '', quality = '', track = '', playlistId, dragging = false;
  let idleTimer, noticeTimer, confirmation, connected = false;
  const surface = document.createElement('div');
  surface.className = 'surface';
  surface.hidden = true;
  document.body.insertBefore(surface, controls);
  const clock = seconds => {
    const n = Math.floor(seconds);
    return [n >= 3600 && Math.floor(n / 3600), Math.floor(n / 60) % 60, n % 60]
      .filter(x => x !== false).map((x,i) => i ? String(x).padStart(2,'0') : x).join(':');
  };
  function notice(text) {
    $('notice').textContent = text;
    $('notice').hidden = false;
    clearTimeout(noticeTimer);
    noticeTimer = setTimeout(() => $('notice').hidden = true, 3000);
  }
  function send(command, value) {
    if (!frame?.isConnected || !origin) return;
    frame.contentWindow.postMessage({type:'playerCommand', command, value, timestamp:Date.now()}, origin);
  }
  function reveal() {
    controls.classList.remove('idle');
    surface.style.cursor = '';
    clearTimeout(idleTimer);
    if (playing && options.hidden && !dragging) idleTimer = setTimeout(() => {
      if (controls.matches(':hover') && matchMedia('(hover:hover)').matches) return;
      if (controls.contains(document.activeElement) && !document.activeElement.matches(':focus-visible')) document.activeElement.blur();
      controls.classList.add('idle');
      surface.style.cursor = 'none';
    }, 2900);
  }
  function menu(open) {
    options.hidden = !open;
    showNext();
    for (const id of ['settings','episodes']) {
      $(id).setAttribute('aria-expanded', String(open && id === (
        ['episodes','seasons'].includes(panel) ? 'episodes' : 'settings'
      )));
    }
    reveal();
  }
  controls.hidden = !document.querySelector('main ins, main iframe');
  let state = {}, panel = 'settings', captionSize = 100, priorVolume = .8;
  const headings = {settings:'Настройки',audio:'Озвучка',captions:'Субтитры',quality:'Качество',rate:'Скорость',size:'Размер субтитров',seasons:'Сезоны',episodes:'Серии'};
  const list = name => Array.isArray(state[name]) ? state[name] : [];
  const active = name => list(name).find(x => x.active)?.label;
  const speed = rate => rate === 1 ? 'Обычная' : rate + '×';
  const sizes = {80:'Маленький',100:'Стандартный',125:'Крупный',150:'Очень крупный'};
  const volume = $('volume');
  const seekTime = $('seekTime');
  const mixer = volume.closest('.mixer');
  function showPosition(fraction) {
    if (!duration || !options.hidden) return;
    const ratio = Math.max(0, Math.min(1, fraction));
    seekTime.textContent = clock(duration * ratio);
    seekTime.style.left = 'clamp(46px,' + (ratio * 100) + '%,100% - 46px)';
    seekTime.hidden = false;
  }
  seek.onpointermove = event => {
    const bounds = seek.getBoundingClientRect();
    showPosition((event.clientX - bounds.left) / bounds.width);
  };
  seek.onpointerleave = seek.onpointerup = seek.onblur = () => { seekTime.hidden = true; };
  function control(action, value, expected) {
    if (frame?.isConnected && origin) frame.contentWindow.postMessage({type:'nova:control',action,value,expected},origin);
  }
  function updateOptions(next) {
    if (!next) return;
    state = next;
    showNext();
    $('episodes').hidden = !list('episodes').length;
    mixer.hidden = !Number.isFinite(state.volume);
    if (!mixer.hidden) {
      volume.hidden = $('sound').hidden = false;
      if (!volume.matches(':active')) volume.value = String(state.volume);
      $('sound').classList.toggle('muted', !state.volume);
      $('sound').setAttribute('aria-label',state.volume ? 'Выключить звук':'Включить звук');
    }
    if (!options.hidden) render();
  }
  volume.oninput = () => control('volume',volume.valueAsNumber);
  $('sound').onclick = () => {
    if (state.volume) priorVolume = state.volume;
    control('volume',state.volume ? 0 : priorVolume);
  };
  function openPanel(name) {
    const nested = !options.hidden && panel !== name;
    seekTime.hidden = true;
    panel = name;
    options.dataset.panel = name;
    menu(true);
    control('read');
    if (name === 'settings' || name === 'quality') control('qualities');
    if (name === 'episodes') loadMetadata();
    render(true);
    if (nested && !matchMedia('(prefers-reduced-motion:reduce)').matches) {
      choices.animate([{opacity:.3,transform:'translateX(7px)'},{opacity:1,transform:'none'}],{duration:170,easing:'ease-out'});
    }
  }
  for (const id of ['settings','episodes']) $(id).onclick = () => {
    if (!options.hidden && $(id).getAttribute('aria-expanded') === 'true') menu(false);
    else openPanel(id);
  };
  $('close').onclick = () => menu(false);
  $('up').onclick = () => openPanel(panel === 'seasons' ? 'episodes' : 'settings');
  $('all').onclick = () => openPanel('seasons');
  const choices = $('choices');
  let meta, loading, selectedSeason;
  async function loadMetadata() {
    const imdb = location.hash.match(/^#nova-(tt\d{7,10})$/)?.[1];
    if (!imdb || loading || meta) return;
    loading = true;
    try {
      const get = async path => {
        const response = await fetch('https://api.tvmaze.com/' + path,{credentials:'omit',referrerPolicy:'no-referrer',signal:AbortSignal.timeout(6000)});
        if (!response.ok) throw Error();
        return response.json();
      };
      const show = await get('lookup/shows?imdb=' + imdb);
      if (show.externals?.imdb !== imdb || !Number.isSafeInteger(show.id)) return;
      const episodes = await get('shows/' + show.id + '/episodes');
      meta = {id:show.id, episodes:new Map(episodes.map(x=>[x.season+'-'+x.number,x]))};
      if (!options.hidden && panel === 'episodes') render();
    } catch { /* Episode numbers from the player remain usable offline. */ }
    finally { loading = false; }
  }
  const icons = {
    audio:'M9 5a3 3 0 0 1 6 0v6a3 3 0 0 1-6 0z M5 10v1a7 7 0 0 0 14 0v-1 M12 18v4 M9 22h6',
    captions:'M4 5h16q2 0 2 2v10q0 2-2 2H4q-2 0-2-2V7q0-2 2-2 M6 11h3m4 0h5M6 15h6m4 0h2',
    quality:'M3 5h18v13H3z M9 21h6 M7 14v-2m5 2V9m5 5V7',
    rate:'M4 18a10 10 0 1 1 16 0H4z M12 14l5-6 M7 11h.1 M11 7h.1',
    size:'M3 19 9 5l6 14 M5 15h8 M16 11h6m-3 0v8'
  };
  function setting(id, value) {
    const button = row(headings[id],value,()=>openPanel(id));
    const svg = document.createElementNS('http://www.w3.org/2000/svg','svg');
    svg.setAttribute('viewBox','0 0 24 24');
    svg.setAttribute('aria-hidden','true');
    const path = document.createElementNS(svg.namespaceURI,'path');
    path.setAttribute('d',icons[id]);
    svg.append(path);
    button.prepend(svg);
  }
  function row(name, value, onClick, checked) {
    const b = document.createElement('button');
    const label = document.createElement('span');
    label.textContent = name;
    b.append(label);
    if (value) {
      const note = document.createElement('small');
      note.textContent = value;
      b.append(note);
    }
    if (checked != null) b.setAttribute('aria-pressed',String(!!checked));
    else b.className = 'branch';
    b.onclick = onClick;
    choices.append(b);
    return b;
  }
  function render(reset = false) {
    const old = choices.scrollTop;
    const focus = [...choices.children].indexOf(document.activeElement);
    const season = selectedSeason || state.browsingSeason || active('seasons') || '';
    const episodes = panel === 'episodes';
    const count = list('episodes').length;
    const unit = count%100 >= 11 && count%100 <= 14 ? 'серий' : ({1:'серия',2:'серии',3:'серии',4:'серии'}[count%10] || 'серий');
    $('heading').textContent = episodes ? (season ? season+' · ' : '') + count+' '+unit : headings[panel];
    $('all').hidden = !episodes || list('seasons').length < 2;
    $('up').hidden = !['seasons','rate','quality','size','audio','captions'].includes(panel);
    options.classList.toggle('wide',episodes);
    choices.replaceChildren();
    function select(name, i, item) {
      if (name === 'seasons' || name === 'episodes') resetNext();
      control(name,i,item.label);
      if (name === 'seasons') {
        selectedSeason = item.label;
        openPanel('episodes');
        setTimeout(()=>control('read'),700);
      } else {
        menu(false);
        setTimeout(()=>send('getState'),500);
      }
    }
    if (panel === 'settings') {
      const voice = active('audio') || (list('audio').length === 1 ? list('audio')[0].label : track);
      if (list('audio').length) setting('audio',voice === 'Профессиональный (дублированный)' ? 'Дубляж' : voice || 'Выбрать');
      if (list('captions').length) {
        setting('captions',active('captions') || 'Выкл.');
        setting('size',sizes[captionSize]);
      }
      setting('quality',active('quality') || quality);
      if (state.rate) setting('rate',speed(state.rate));
    } else if (panel === 'rate' || panel === 'size') {
      const rates = panel === 'rate';
      for (const n of rates ? [.5,.75,1,1.25,1.5,1.75,2] : [80,100,125,150]) {
        row(rates ? speed(n) : sizes[n], '', () => {
          if (!rates) captionSize = n;
          control(panel,n);
          menu(false);
        }, n === (rates ? state.rate : captionSize));
      }
    } else {
      if (panel === 'quality' && !list('quality').length) {
        const hint = document.createElement('strong');
        hint.textContent = started ? 'Проверяем доступное качество…' : 'Запустите видео, чтобы выбрать качество';
        choices.append(hint);
      }
      if (panel === 'captions') row('Выкл.', '', ()=>select('captions',-1,{}), !active('captions'));
      list(panel).forEach((item,i) => {
        if (panel === 'audio' && !active('audio')) item = {...item, active:list('audio').length === 1 || item.label === track};
        if (panel === 'audio' && item.active) {
          row(item.label,'',()=>menu(false),true);
          return;
        }
        if (panel === 'seasons') item = {...item, active:item.label === season};
        if (episodes && season && active('seasons') !== season) item = {...item,active:false};
        const b = row(item.label,'',()=>select(panel,i,item),!!item.active);
        if (!episodes) return;
        const number = item.label.match(/(?:серия|episode)\s*(\d+)/i)?.[1];
        const ep = meta?.episodes.get(season.match(/\d+/)?.[0] + '-' + number);
        const thumb = document.createElement('span');
        thumb.className = 'thumb';
        thumb.textContent = number || String(i+1);
        if (ep?.image?.medium?.startsWith('https://static.tvmaze.com/')) {
          const image = new Image();
          image.alt = ''; image.loading = 'lazy'; image.referrerPolicy = 'no-referrer';
          image.onerror = () => image.remove();
          image.src = ep.image.medium;
          thumb.append(image);
        }
        const minutes = (item.active && duration ? Math.round(duration/60) : ep?.runtime);
        if (minutes) {
          const length = document.createElement('small');
          length.textContent = minutes+' мин';
          thumb.append(length);
        }
        if (item.active && duration) thumb.style.setProperty('--played',Math.min(time/duration*100,100)+'%');
        const text = b.firstChild;
        if (ep?.name) text.textContent = number+'. '+ep.name;
        const description = String(ep?.summary || '').replace(/<[^>]*>/g,' ').replace(/\s+/g,' ').trim();
        if (description || item.active) {
          const note = document.createElement('small');
          note.textContent = description || 'Сейчас идёт';
          text.append(note);
        }
        b.prepend(thumb);
      });
      if (episodes && meta) {
        const credit = document.createElement('a');
        credit.href = 'https://www.tvmaze.com/shows/'+meta.id;
        credit.target = '_blank'; credit.rel = 'noopener noreferrer';
        credit.textContent = 'Данные серий · TVmaze (CC BY-SA)';
        choices.append(credit);
      }

    }
    if (reset) {
      choices.scrollTop = 0;
      choices.querySelector('[aria-pressed=true]')?.scrollIntoView({block:'nearest'});
      choices.animate?.([{opacity:0,transform:'translateX(6px)'},{opacity:1,transform:'none'}],{duration:matchMedia('(prefers-reduced-motion: reduce)').matches?0:160});
    } else {
      choices.scrollTop = old;
      if (focus>=0) choices.children[focus]?.focus({preventScroll:true});
    }
  }

  const prompt = $('upNext');
  let fallback, cancelled = false, advancing = false;
  function nextItem() {
    const episodes = list('episodes'), seasons = list('seasons');
    const ep = episodes.findIndex(x => x.active);
    const season = seasons.findIndex(x => x.active);
    if (ep < 0 || (state.browsingSeason && state.browsingSeason !== active('seasons'))) return;
    if (episodes[ep+1]) return {action:'episodes', index:ep+1, label:episodes[ep+1].label};
    if (season >= 0 && seasons[season+1]) return {action:'seasons', index:season+1, label:seasons[season+1].label};
  }
  function stopFallback() {
    clearTimeout(fallback);
    fallback = undefined;
  }
  function resetNext() {
    stopFallback();
    cancelled = advancing = false;
    prompt.hidden = true;
  }
  function advance(item) {
    if (!item || advancing || cancelled) return;
    stopFallback();
    advancing = true;
    prompt.hidden = true;
    selectedSeason = undefined;
    control(item.action,item.index,item.label);
    setTimeout(() => { control('read'); send('getState'); },700);
  }
  function showNext() {
    const left = Math.ceil(duration-time);
    const item = started && left > 0 && left <= 10 && !dragging && !advancing && !cancelled && options.hidden && nextItem();
    if (!item) {
      if (!prompt.hidden) prompt.hidden = true;
      return;
    }
    if (prompt.hidden) prompt.hidden = false;
    const label = item.label + (item.action === 'seasons' ? ' · Серия 1' : '');
    if ($('nextLabel').textContent !== label) $('nextLabel').textContent = label;
    if ($('seconds').textContent !== left + ' с') $('seconds').textContent = left + ' с';
  }
  $('nextNow').onclick = () => advance(nextItem());
  $('cancelNext').onclick = () => {
    cancelled = true;
    stopFallback();
    prompt.hidden = true;
    // Stop before the provider's own automatic playlist transition.
    send('pause');
    notice('Автопереход отменён');
  };
  function onPlayback(event,data) {
    if (event === 'file' || (data.playlistId && playlistId && data.playlistId !== playlistId)) resetNext();
    if (event === 'play' || event === 'start') cancelled = false;
    if (event === 'play' || event === 'start' || event === 'seek' || data.playing === true) stopFallback();
    if (event !== 'end' || advancing || cancelled || fallback || dragging) return;
    const target = nextItem();
    if (!target) return;
    const id = playlistId;
    control('read');
    // Vibix often starts the next episode itself. Allow its file/options events to arrive.
    fallback = setTimeout(() => {
      fallback = undefined;
      const next = nextItem();
      if (!playing && !dragging && id === playlistId && next?.action === target.action &&
          next.index === target.index && next.label === target.label) advance(next);
    },1500);
  }

  function paintTime(position) {
    showNext();
    const elapsed = clock(position), total = duration ? clock(duration) : '';
    $('time').textContent = elapsed + (total ? ' / ' + total : '');
    seek.disabled = !duration;
    seek.max = String(duration || 1);
    seek.value = String(position);
    seek.setAttribute('aria-valuetext', $('time').textContent);
    seek.style.setProperty('--progress', (duration ? Math.min(100, position / duration * 100) : 0) + '%');
    $('back').disabled = $('forward').disabled = !duration;
  }
  function setPlaying(value) {
    started = true;
    surface.hidden = false;
    playing = value;
    play.classList.toggle('playing', value);
    play.setAttribute('aria-label', value ? 'Пауза' : 'Смотреть');
    if (confirmation === value) confirmation = undefined;
    reveal();
  }
  function toggle() {
    if (play.disabled) return;
    confirmation = !playing;
    send(!started ? 'start' : playing ? 'pause' : 'play');
    setTimeout(() => send('getState'), 450);
    setTimeout(() => {
      if (confirmation !== undefined) {
        confirmation = undefined;
        surface.hidden = true;
        notice('Плеер не ответил. Нажмите ещё раз.');
      }
    }, 4500);
  }
  function jump(position) {
    if (!duration) return;
    stopFallback();
    time = Math.max(0, Math.min(duration, position));
    paintTime(time);
    send('seek', time);
    reveal();
  }
  function displayDetails() {
    const labels = [...new Set([title, track, active('quality') || quality].filter(Boolean))].join(' · ');
    $('settings').setAttribute('aria-description',labels);
    if (!options.hidden && panel === 'settings') render();
  }
  function receive({data, source, origin: sender}) {
    if (!frame || source !== frame.contentWindow || sender !== origin) return;
    if (data?.type === 'nova:options') { updateOptions(data.state); return; }
    if (data?.type !== 'playerEvent') return;
    const event = data.event;
    onPlayback(event,data);
    if (['play','ready','playlist_changed','file','quality_changed','audiotrack_changed'].includes(event)) {
      clearTimeout(syncTimer);
      syncTimer = setTimeout(() => control('read'), 450);
    }
    if (!connected) {
      connected = true;
      play.disabled = false;
      send('getState');
    }
    if (event === 'file' || event === 'playlist_changed') {
      if (event === 'file') selectedSeason = undefined;
      if (data.playlistId && playlistId !== data.playlistId) {
        time = duration = 0;
        quality = track = title = '';
      }
      send('getState');
    }
    if (data.playlistId) playlistId = data.playlistId;
    if (typeof data.playlistInfo?.title === 'string') title = data.playlistInfo.title.slice(0,80);
    if (typeof data.audioTrack === 'string') track = data.audioTrack.slice(0,60);
    if (typeof data.quality === 'string') quality = data.quality.slice(0,20);
    if (event !== 'timeupdate') displayDetails();
    if (Number.isFinite(data.duration) && data.duration > 0) duration = data.duration;
    if (Number.isFinite(data.time) && data.time >= 0) time = data.time;
    if (event === 'play' || event === 'start') setPlaying(true);
    if (event === 'pause' || event === 'end') setPlaying(false);
    if (event === 'state' && typeof data.playing === 'boolean' && (data.playing || started || data.hasStarted || time > 0)) setPlaying(data.playing);
    if (!dragging) paintTime(time);
 }
  function bind() {
    const next = document.querySelector('main iframe');
    if (!next?.src) return;
    const url = new URL(next.src);
    if (url.protocol !== 'https:' || (next === frame && url.origin === origin)) return;
    resetNext();
    frame = next;
    origin = url.origin;
    connected = false;
    send('getState');
    next.addEventListener('load', () => { send('getState'); control('read'); });
    controls.hidden = false;
  }
  window.addEventListener('message', receive);
  new MutationObserver(bind).observe(document.querySelector('main'), { childList:true, subtree:true, attributes:true, attributeFilter:['src'] });
  bind();
  setTimeout(() => {
    if (!connected) {
      controls.hidden = false;
      notice('Нет ответа от плеера');
    }
  }, 14000);

  play.onclick = toggle;
  $('back').onclick = () => jump(time - 10);
  $('forward').onclick = () => jump(time + 10);
  seek.oninput = () => { dragging = true; reveal(); paintTime(seek.valueAsNumber); showPosition(seek.valueAsNumber / duration); };
  seek.onchange = () => { dragging = false; seekTime.hidden = true; jump(seek.valueAsNumber); };
  seek.onpointercancel = () => { dragging = false; seekTime.hidden = true; paintTime(time); };
  $('fullscreen').onclick = async () => {
    try {
      if (document.fullscreenElement) await document.exitFullscreen();
      else await document.documentElement.requestFullscreen();
    } catch { notice('Используйте кнопку полного экрана NOVA'); }
  };
  surface.onclick = e => {
    if (!options.hidden) return menu(false);
    if (e.pointerType === 'touch') {
      if (controls.classList.contains('idle')) reveal();
      else if (playing) controls.classList.add('idle');
      return;
    }
    toggle();
  };
  document.addEventListener('pointermove', e => { if (e.pointerType === 'mouse') reveal(); });
  controls.onpointerleave = reveal;
  controls.onfocusin = reveal;
  document.addEventListener('keydown', e => {
    if (e.altKey || e.ctrlKey || e.metaKey) return;
    if (e.key === 'Escape' && !options.hidden) {
      const trigger = controls.querySelector('.row [aria-expanded=true]');
      menu(false);
      trigger?.focus();
      return;
    }
    if (e.target === $('volume') || e.target === seek || (e.target.closest('button') && e.code === 'Space')) return;
    const action = {Space:toggle,KeyK:toggle,KeyM:()=>{ if (!mixer.hidden) $('sound').click(); },ArrowLeft:()=>jump(time-10),ArrowRight:()=>jump(time+10),KeyF:()=>$('fullscreen').click()}[e.code];
    if (action) { e.preventDefault(); if (!e.repeat || e.code.startsWith('Arrow')) action(); }
  });
})();
