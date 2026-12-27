const language = new URL(location.href).searchParams.get('lang');
const en = language === 'en' || (language !== 'ru' && /^en\b/i.test(navigator.language));
const preview = document.querySelector('.preview');
const image = preview.querySelector('img');
if (en) {
  document.documentElement.lang = 'en';
  document.title = 'NOVA — movies and TV for Windows and Android';
  document.querySelectorAll('[data-en]').forEach(el => el.textContent = el.dataset.en);
  image.alt = image.dataset.enAlt;
  const languageLink = document.querySelector('#language');
  languageLink.href = '?lang=ru';
  languageLink.lang = languageLink.hreflang = 'ru';
  languageLink.setAttribute('aria-label','Русский');
  languageLink.textContent = 'RU';
}

const motion = matchMedia('(prefers-reduced-motion: no-preference)');
const buttons = document.querySelectorAll('[data-screen]');
for (const button of buttons) {
  button.onclick = () => {
    if (button.getAttribute('aria-pressed') === 'true') return;
    for (const item of buttons) item.setAttribute('aria-pressed', String(button === item));
    image.src = preview.href = 'screenshots/' + button.dataset.screen + '.png';
    image.alt = 'NOVA — ' + button.textContent;
    if (motion.matches) image.animate([{opacity:.6},{opacity:1}], {duration:210});
  };
}

if (/Android/i.test(navigator.userAgent)) {
  document.querySelector('.downloads').prepend(document.querySelector('#android'));
}
const primary = document.querySelector('.downloads .cta');
primary.onpointermove = event => {
  if (!motion.matches || event.pointerType !== 'mouse') return;
  const box = primary.getBoundingClientRect();
  primary.style.setProperty('--light', (100 - 100*(event.clientX-box.left)/box.width)+'%');
};
primary.onpointerleave = () => primary.style.removeProperty('--light');

// Keep the HTML links usable when the GitHub API is unavailable.
// Only construct paths to versioned assets of the official repository.
const repo = 'DeLorean-bot/NOVA';
function update(platform, releases) {
  const android = platform === 'android';
  const fileName = android ? /^NOVA-Android-(\d+\.\d+\.\d+)-\d+\.apk$/ : /^NOVA-Setup-(\d+\.\d+\.\d+)\.exe$/;
  for (const release of releases) {
    if (release.draft || (!android && release.prerelease)) continue;
    const file = release.assets.find(a => fileName.test(a.name));
    if (!file || !release.assets.some(a => a.name === 'SHA256SUMS.txt')) continue;
    const version = fileName.exec(file.name)[1];
    const tag = (android ? 'android-v' : 'v') + version;
    if (tag !== release.tag_name) continue;
    const root = 'https://github.com/' + repo + '/releases/download/' + tag + '/';
    const card = document.getElementById(platform);
    card.querySelector('a').href = root + file.name;
    document.getElementById(platform + '-hash').href = root + 'SHA256SUMS.txt';
    const size = (file.size / 1e6).toFixed(file.size < 1e7 ? 1 : 0);
    const info = card.querySelector('small');
    info.textContent = 'v' + version + ' · ' + (android ? 'APK' : 'EXE') + ' · ' + size + ' MB';
    info.title = new Date(release.published_at).toLocaleDateString(document.documentElement.lang);
    break;
  }
}
fetch('https://api.github.com/repos/' + repo + '/releases?per_page=30', {credentials:'omit'})
  .then(r => r.ok ? r.json() : [])
  .then(data => { update('windows',data); update('android',data); })
  .catch(() => { /* Keep published links. */ });

const community = document.querySelector('#community');
function openCommunity() { if (location.hash === '#community') community.open = true; }
openCommunity();
window.addEventListener('hashchange', openCommunity);
community.addEventListener('toggle', () => {
  if (!community.open) return;
  const status = document.querySelector('#community-status');
  fetch('https://raw.githubusercontent.com/' + repo + '/main/community/endpoint.json', {credentials:'omit'})
    .then(r => r.json()).then(({origin,gist}) => {
      if (gist === true) status.textContent = en ? 'Ratings use GitHub Gist' : 'Рейтинг работает через GitHub Gist';
      else if (origin?.startsWith('https://')) status.textContent = en ? 'Server configured' : 'Сервер настроен';
      else status.textContent = en ? 'Ratings server pending' : 'Сервер рейтинга ещё не подключён';
    }).catch(() => status.textContent = en ? 'Could not check ratings' : 'Не удалось проверить статус рейтинга');
});
