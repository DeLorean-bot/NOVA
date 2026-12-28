const { RecentCache } = require('./recent-cache.cjs');

// Card, resume and watch may all ask for the same movie while the first lookup is in flight.
function createPlayerLookup(load, now = Date.now) {
  const cache = new RecentCache(128);
  const pending = new Map();
  return function playersFor(id, fresh = false) {
    const cached = cache.get(id);
    if (!fresh && cached && now() - cached.at < 300000) return Promise.resolve(cached.providers);
    if (pending.has(id)) return pending.get(id);
    const request = Promise.resolve().then(() => load(id)).then(providers => {
      cache.set(id, { providers, at: now() });
      return providers;
    }).finally(() => pending.delete(id));
    pending.set(id, request);
    return request;
  };
}

module.exports = { createPlayerLookup };
