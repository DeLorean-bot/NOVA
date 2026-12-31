(() => {
  'use strict';
  const $ = id => document.getElementById(id);
  const controls = $('controls'), play = $('play'), seek = $('seek'), options = $('options');
  if (!location.hash.startsWith('#nova')) return;
  let syncTimer;
  let lastProgressAt = 0;
  const mobileOrigin = 'https://appassets.androidplatform.net';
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
  // Keep the original label for control messages, including its provider-specific spelling.
  function qualityLabel(raw) {
    const value = String(raw || '').trim();
    const match = /^(?:\d{4}[x×])?(\d{3,4})(?:p\s*(24|25|30|50|60|120)?|(?=\s|$))/i.exec(value);
    const height = match ? Number(match[1]) : /^(4[kк]|uhd)/i.test(value) ? 2160 : /^(2[kк]|qhd)/i.test(value) ? 1440 : 0;
    if (!height) return { text: value, badge: '' };
    const fps = match?.[2] || value.match(/(24|25|30|50|60|120)\s*fps/i)?.[1] || '';
    const badge = height >= 4320 ? '8K' : height >= 2160 ? '4K' : height >= 1080 ? 'HD' : '';
    return { text: height + 'p' + fps, badge: [badge, value.match(/HDR(?:10\+?)?/i)?.[0]].filter(Boolean).join(' ') };
  }
  function markQuality(target, raw) {
    const { text, badge } = qualityLabel(raw);
    target.textContent = text;
    if (badge) {
      const sup = document.createElement('sup');
      sup.textContent = badge;
      target.append(sup);
    }
  }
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
  let previewFrame = 0, previewX = 0;
  function hidePosition() {
    cancelAnimationFrame(previewFrame);
    previewFrame = 0;
    seekTime.hidden = true;
  }
  seek.onpointermove = event => {
    if (dragging) return;
    previewX = event.clientX;
    if (!previewFrame) previewFrame = requestAnimationFrame(() => {
      previewFrame = 0;
      if (dragging) return;
      const bounds = seek.getBoundingClientRect();
      if (bounds.width) showPosition((previewX - bounds.left) / bounds.width);
    });
  };
  seek.onpointerleave = seek.onpointerup = seek.onblur = hidePosition;
  function control(action, value, expected) {
    if (frame?.isConnected && origin) frame.contentWindow.postMessage({type:'nova:control',action,value,expected},origin);
  }
  function updateOptions(next) {
    if (!next) return;
    const previous = state;
    state = next;
    confirmVoice(active('audio'));
    showNext();
    $('episodes').hidden = !list('episodes').length && !list('seasons').length;
    mixer.hidden = !Number.isFinite(state.volume);
    if (!mixer.hidden) {
      volume.hidden = $('sound').hidden = false;
      if (!volume.matches(':active')) volume.value = String(state.volume);
      $('sound').classList.toggle('muted', !state.volume);
      $('sound').setAttribute('aria-label',state.volume ? 'Выключить звук':'Включить звук');
    }
    if (options.hidden) return;
    // Keep focus and scroll in long lists when only volume, speed or quality changes.
    if ((panel === 'episodes' || panel === 'seasons') &&
        previous?.browsingSeason === next.browsingSeason &&
        sameOptions(previous?.seasons, next.seasons) && sameOptions(previous?.episodes, next.episodes)) return;
    render();
  }
  function sameOptions(a, b) {
    return Array.isArray(a) && Array.isArray(b) && a.length === b.length &&
      a.every((item, i) => item.label === b[i].label && item.active === b[i].active);
  }
  function setVolume(value) {
    if (mixer.hidden) return;
    const level = Math.max(0, Math.min(100, Math.round(value * 100)));
    volume.value = String(level / 100);
    control('volume',level / 100);
    feedback(level ? level+' %' : 'Без звука','volume');
  }
  function changeVolume(step) {
    setVolume(volume.valueAsNumber + step);
  }
  volume.oninput = () => setVolume(volume.valueAsNumber);
  $('sound').onclick = () => {
    const current = volume.valueAsNumber;
    if (current) priorVolume = current;
    setVolume(current ? 0 : priorVolume);
  };
  let switching;
  function clearSwitch() {
    if (!switching) return;
    clearTimeout(switching.check);
    clearTimeout(switching.timeout);
    switching = undefined;
    choices.removeAttribute('aria-busy');
  }
  function switchVoice(i,label) {
    if (switching) return;
    const request = {label};
    switching = request;
    choices.setAttribute('aria-busy','true');
    // Vibix audio tracks use zero-based indices. Some movies instead use playlist entries.
    if (list('episodes').length || track) send('audiotrack',i);
    else control('audio',i,label);
    request.check = setTimeout(()=>{ control('read'); send('getState'); },750);
    request.timeout = setTimeout(()=>{
      clearSwitch();
      notice('Озвучка не переключилась. Попробуйте ещё раз.');
    },6000);
  }
  function confirmVoice(label) {
    if (!switching || switching.label !== label) return;
    clearSwitch();
    if (panel === 'audio') menu(false);
    feedback(label);
  }
  function openPanel(name) {
    const nested = !options.hidden && panel !== name;
    const previous = nested && options.getBoundingClientRect();
    const back = name === 'settings' || panel === 'seasons';
    choices.getAnimations().forEach(a=>a.cancel());
    options.getAnimations().forEach(a=>a.cancel());
    seekTime.hidden = true;
    panel = name;
    options.dataset.panel = name;
    menu(true);
    control('read');
    if (name === 'settings' || name === 'quality') control('qualities');
    if (name === 'episodes') loadMetadata();
    render(true);
    if (nested && !matchMedia('(prefers-reduced-motion:reduce)').matches) {
      const motion = {duration:170,easing:'cubic-bezier(.22,.7,.25,1)'};
      // Keep short lists at their natural height while the outer panel reveals them.
      const layout = choices.scrollHeight <= choices.clientHeight ? {flexShrink:0} : {};
      options.animate([{width:previous.width+'px',height:previous.height+'px'},
        {width:options.offsetWidth+'px',height:options.offsetHeight+'px'}],motion);
      choices.animate([{...layout,opacity:0,transform:'translateX('+(back ? -8 : 8)+'px)'},{...layout,opacity:1,transform:'none'}],motion);
    }
  }
  for (const id of ['settings','episodes']) $(id).onclick = () => {
    if (!options.hidden && $(id).getAttribute('aria-expanded') === 'true') menu(false);
    else openPanel(id === 'episodes' && !list('episodes').length ? 'seasons' : id);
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
    $('all').hidden = !episodes || !list('seasons').length;
    $('up').hidden = (panel === 'seasons' && !list('episodes').length) || !['seasons','rate','quality','size','audio','captions'].includes(panel);
    options.classList.toggle('wide',episodes);
    options.classList.toggle('quality-list',panel === 'quality');
    choices.replaceChildren();
    function select(name, i, item) {
      if (name === 'audio') return switchVoice(i,item.label);
      if (name === 'seasons' || name === 'episodes') { clearSwitch(); resetNext(); }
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
      if (window.novaIntro && list('episodes').length) row('Автопропуск заставок',window.novaIntro.enabled() ? 'Вкл.' : 'Выкл.',()=>{window.novaIntro.toggle(); render()});
      const current = active('quality') || quality;
      setting('quality',current);
      const note = choices.lastElementChild?.querySelector('small');
      if (current && note) markQuality(note, current);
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
      const entries = Array.from(list(panel).entries());
      if (panel === 'quality') {
        const height = item => parseInt(qualityLabel(item.label).text, 10) || 0;
        entries.sort((a,b) => height(b[1]) - height(a[1]));
      }
      entries.forEach(([i,item]) => {
        if (panel === 'audio' && !active('audio')) item = {...item, active:list('audio').length === 1 || item.label === track};
        if (panel === 'audio' && item.active) {
          row(item.label,'',()=>menu(false),true);
          return;
        }
        if (panel === 'seasons') item = {...item, active:item.label === season};
        if (episodes && season && active('seasons') !== season) item = {...item,active:false};
        const b = row(item.label,'',()=>select(panel,i,item),!!item.active);
        if (panel === 'quality') markQuality(b.firstElementChild, item.label);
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
      if (panel !== 'quality') choices.querySelector('[aria-pressed=true]')?.scrollIntoView({block:'nearest'});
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
      if (!syncTimer) syncTimer = setTimeout(() => {
        syncTimer = undefined;
        control('read');
      }, 120);
    }
    if (!connected) {
      connected = true;
      play.disabled = false;
      send('getState');
    }
    if (event === 'file' || event === 'playlist_changed') {
      if (event === 'file') { selectedSeason = undefined; window.novaIntro?.reset(); }
      if (data.playlistId && playlistId !== data.playlistId) {
        time = duration = 0;
        quality = track = title = '';
      }
      send('getState');
    }
    if (data.playlistId) playlistId = data.playlistId;
    if (typeof data.playlistInfo?.title === 'string') title = data.playlistInfo.title.slice(0,80);
    if (typeof data.audioTrack === 'string') {
      track = data.audioTrack.slice(0,100);
      confirmVoice(track);
    }
    if (typeof data.quality === 'string') quality = data.quality.slice(0,20);
    if (event !== 'timeupdate') displayDetails();
    if (Number.isFinite(data.duration) && data.duration > 0) duration = data.duration;
    if (Number.isFinite(data.time) && data.time >= 0) time = data.time;
    if (event === 'play' || event === 'start') setPlaying(true);
    if (event === 'pause' || event === 'end') setPlaying(false);
    if (event === 'state' && typeof data.playing === 'boolean' && (data.playing || started || data.hasStarted || time > 0)) setPlaying(data.playing);
    if (event === 'timeupdate' && !dragging) {
      const episode = Number(active('episodes')?.match(/\d+/)?.[0]);
      const season = Number(active('seasons')?.match(/\d+/)?.[0]) || (!list('seasons').length ? 1 : 0);
      window.novaIntro?.update(state.browsingSeason && state.browsingSeason !== active('seasons') ? 0 : season,episode,time,duration,playing,jump);
    }
    if (!dragging) paintTime(time);
    if (((event === 'timeupdate' && playing) || event === 'end') && !dragging && parent !== window &&
        location.ancestorOrigins?.[0] === mobileOrigin && (event === 'end' || performance.now() - lastProgressAt >= 900)) {
      lastProgressAt = performance.now();
      const episode = Number(/^(?:серия|episode)\s*(\d+)/i.exec(active('episodes') || '')?.[1]);
      const season = Number(/^(?:сезон|season)\s*(\d+)/i.exec(active('seasons') || '')?.[1]);
      const viewingEpisode = episode > 0 && (season > 0 || !list('seasons').length)
        ? { season: season || 1, episode } : undefined;
      parent.postMessage({
        type: 'nova:vibix-progress', time, duration, episode: viewingEpisode,
        seasonFinale: Boolean(viewingEpisode && (!state.browsingSeason || state.browsingSeason===active('seasons')) &&
          episode===Math.max(...list('episodes').map(item=>Number(item.label?.match(/\d+/)?.[0])))),
        finalEpisode: state.finalEpisode === true, ended: event === 'end',
        voice: active('audio') || track,
        quality: active('quality') || quality,
      }, mobileOrigin);
    }
 }
  function bind() {
    const next = document.querySelector('main iframe');
    if (!next?.src) return;
    const url = new URL(next.src);
    if (url.protocol !== 'https:' || (next === frame && url.origin === origin)) return;
    clearSwitch();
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
  $('back').onclick = () => skip(-10);
  $('forward').onclick = () => skip(10);
  seek.oninput = () => { dragging = true; reveal(); paintTime(seek.valueAsNumber); showPosition(seek.valueAsNumber / duration); };
  seek.onchange = () => { dragging = false; hidePosition(); window.novaIntro?.mark(time,seek.valueAsNumber); jump(seek.valueAsNumber); };
  seek.onpointercancel = () => { dragging = false; hidePosition(); paintTime(time); };
  $('fullscreen').onclick = async () => {
    try {
      if (document.fullscreenElement) await document.exitFullscreen();
      else await document.documentElement.requestFullscreen();
    } catch { notice('Используйте кнопку полного экрана NOVA'); }
  };
  let clickTimer;
  // The desktop host consumes the second mouse-down to enter or exit fullscreen.
  const cancelClick = () => clearTimeout(clickTimer);
  window.addEventListener('resize',cancelClick);
  new MutationObserver(cancelClick).observe($('fullscreen'),{attributes:true,attributeFilter:['aria-pressed']});
  surface.onclick = e => {
    cancelClick();
    if (!options.hidden) return menu(false);
    if (e.pointerType === 'touch') {
      if (controls.classList.contains('idle')) reveal();
      else if (playing) controls.classList.add('idle');
      return;
    }
    if (e.detail === 2) return $('fullscreen').click();
    clickTimer = setTimeout(toggle,260);
  };
  document.addEventListener('pointermove', e => { if (e.pointerType === 'mouse') reveal(); });
  controls.onpointerleave = reveal;
  controls.onfocusin = reveal;

  const hud = $('feedback');
  let fade;
  function feedback(label,side = '') {
    hud.textContent = label;
    hud.dataset.side = side;
    hud.classList.add('visible');
    clearTimeout(fade);
    fade = setTimeout(()=>hud.classList.remove('visible'),650);
  }
  function skip(delta) {
    if (!duration) return;
    jump(time+delta);
    feedback((delta < 0 ? '−' : '+') + Math.abs(delta) + ' с',delta < 0 ? 'left' : 'right');
  }
  let wheelDelta = 0, lastWheel = 0;
  document.addEventListener('wheel', e => {
    if (e.ctrlKey || e.metaKey || e.altKey || mixer.hidden || !options.hidden ||
        !e.deltaY || Math.abs(e.deltaX) > Math.abs(e.deltaY)) return;
    e.preventDefault();
    if (e.timeStamp-lastWheel > 180 || Math.sign(wheelDelta) !== Math.sign(e.deltaY)) wheelDelta = 0;
    lastWheel = e.timeStamp;
    wheelDelta += e.deltaMode ? Math.sign(e.deltaY)*60 : e.deltaY;
    if (Math.abs(wheelDelta) < 60) return;
    changeVolume(-Math.sign(wheelDelta)*.05);
    wheelDelta = 0;
  },{passive:false});
  document.addEventListener('keydown', e => {
    if (e.altKey || e.ctrlKey || e.metaKey || e.isComposing || e.target.isContentEditable) return;
    if (e.key === 'Escape' && !options.hidden) {
      const trigger = controls.querySelector('.row [aria-expanded=true]');
      menu(false);
      trigger?.focus();
      return;
    }
    if (e.code === 'Space' && e.target.closest('button:focus-visible')) return;
    if (e.code === 'KeyN' && !e.shiftKey) return;
    if (!options.hidden && ['ArrowDown','ArrowUp','Home','End'].includes(e.code)) {
      const buttons = [...choices.querySelectorAll('button:enabled')];
      const i = buttons.indexOf(document.activeElement);
      const index = e.code === 'Home' ? 0 : e.code === 'End' ? buttons.length-1 :
        e.code === 'ArrowDown' ? i+1 : i < 0 ? buttons.length-1 : i-1;
      buttons[Math.max(0,Math.min(index,buttons.length-1))]?.focus();
      e.preventDefault();
      return;
    }
    if (e.target === volume && ['ArrowLeft','ArrowRight','Home','End'].includes(e.code)) return;
    const actions = {
      Space:toggle, KeyK:toggle, KeyM:()=>{ if (!mixer.hidden) $('sound').click(); },
      ArrowLeft:()=>skip(-5), ArrowRight:()=>skip(5), KeyJ:()=>skip(-10), KeyL:()=>skip(10),
      ArrowUp:()=>changeVolume(.05), ArrowDown:()=>changeVolume(-.05),
      Home:()=>jump(0), End:()=>jump(duration), KeyF:()=>$('fullscreen').click(),
      KeyC:()=>{ if (list('captions').length) control('captions',active('captions') ? -1 : 0); },
      KeyN:()=>{ if (nextItem()) { menu(false); advance(nextItem()); } }
    };
    const number = /^(Digit|Numpad)(\d)$/.exec(e.code);
    const action = number ? ()=>jump(duration*Number(number[2])/10) : actions[e.code];
    if (!action) return;
    e.preventDefault();
    if (!e.repeat || /^(Arrow|Key[JL])/.test(e.code)) action();
  });
})();
