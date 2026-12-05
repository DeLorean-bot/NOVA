// Remote content receives no Node APIs or IPC bridge. This installs a small
// adapter in the player's own JS world before its scripts initialize.
const { contextBridge, ipcRenderer } = require('electron');

if (process.argv.includes('--nova-player-view')) {
  const selector = 'button[data-allplay="fullscreen"]';
  let fullscreen = false;
  const findButton = event => event.composedPath().find(node => node instanceof Element && node.matches(selector));
  const syncButton = button => button?.setAttribute('aria-pressed', String(fullscreen));
  ipcRenderer.on('nova:player-fullscreen-state', (_event, value) => {
    fullscreen = value === true;
    syncButton(document.querySelector(selector));
  });
  for (const type of ['pointerover', 'focusin']) {
    window.addEventListener(type, event => syncButton(findButton(event)), true);
  }
  window.addEventListener('click', event => {
    if (!event.isTrusted || !findButton(event)) return;
    event.preventDefault();
    event.stopImmediatePropagation();
    ipcRenderer.send('nova:player-fullscreen-button');
  }, true);
}

contextBridge.executeInMainWorld({ func: () => {
  if (!['api.nextembed.ws', 'api.embf.net'].includes(location.hostname)) return;
  let venom;
  const create = (library, options) => {
    const previous = options.dash && typeof options.dash === 'object' ? options.dash : {};
    options.dash = { ...previous, streaming: { ...previous.streaming, fastSwitchEnabled: true } };
    const player = library.make(options);
    let consumer;
    const remember = ({ season, episode } = {}) => {
      window.__novaPlaylistEpisode = { season: Number(season), episode: Number(episode) };
    };
    remember(player.config?.playlist?.current);
    player.on('playlistItem', remember);
    Object.defineProperty(player, 'onRenew', { configurable: true,
      get: () => next => {
        remember(next.config?.playlist?.current);
        next.on('playlistItem', remember);
        if (typeof consumer === 'function') consumer(next);
      },
      set: callback => { consumer = callback; },
    });
    return player;
  };
  Object.defineProperty(window, 'VenomPlayer', {
    configurable: true,
    get: () => venom,
    set: value => {
      if (!value || typeof value.make !== 'function') { venom = value; return; }
      const adapter = Object.create(value);
      Object.defineProperty(adapter, 'make', { value: options => {
        return create(value, options);
      } });
      venom = adapter;
    },
  });
} });
