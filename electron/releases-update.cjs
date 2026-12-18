const PROJECT = 'https://github.com/DeLorean-bot/NOVA';
const LATEST_UPDATE = `${PROJECT}/releases/latest/download/latest.yml`;

async function checkForUpdate(fetch, installed) {
  const version = value => /^(\d+)\.(\d+)\.(\d+)$/.exec(value)?.slice(1).map(Number);
  const current = version(installed);
  if (!current) return null;
  const response = await fetch(LATEST_UPDATE, { signal: AbortSignal.timeout(8000), cache: 'no-cache' });
  if (response.status === 429 || response.status >= 500) {
    throw Object.assign(new Error(`GitHub returned ${response.status}`), { statusCode: response.status });
  }
  if (!response.ok) return null;
  const published = /^version:[ \t]*(\d+\.\d+\.\d+)[ \t]*\r?$/m.exec(await response.text())?.[1];
  const latest = version(published);
  const difference = latest?.map((part, index) => part - current[index]).find(Boolean);
  if (!difference || difference < 0) return null;
  return { version: published, url: `${PROJECT}/releases/tag/v${published}` };
}

async function readReleaseNotes(fetch, version) {
  if (typeof version !== 'string' || !/^\d{1,5}\.\d{1,5}\.\d{1,5}$/.test(version)) return null;
  const response = await fetch('https://api.github.com/repos/DeLorean-bot/NOVA/releases/tags/v' + version, {
    signal: AbortSignal.timeout(6000),
    headers: { Accept: 'application/vnd.github+json' },
  });
  if (!response.ok) return null;
  const release = await response.json();
  if (release.tag_name !== 'v' + version || release.draft || release.prerelease || typeof release.body !== 'string') return null;
  return release.body.trim().slice(0, 10000) || null;
}

module.exports = { checkForUpdate, readReleaseNotes };
