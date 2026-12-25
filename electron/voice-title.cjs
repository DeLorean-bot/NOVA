const normalize = value => value.toLowerCase().replaceAll('ё', 'е');

// Keep short names, exact matches and ambiguous guesses unchanged.
function oneEdit(a, b) {
  if (Math.abs(a.length - b.length) > 1) return false;
  if (a.length < b.length) return oneEdit(b, a);
  let i = 0;
  while (i < b.length && a[i] === b[i]) i++;
  return a.slice(i + 1) === b.slice(i + Number(a.length === b.length));
}

function voiceTitle(text, titles) {
  const query = normalize(text).split(/\s+/);
  if (query.length > 4 || text.length < 6 || !/^[\p{L}\p{N} ]+$/u.test(text)) return text;
  const matches = new Map();
  for (const title of titles) {
    if (!title) continue;
    const words = title.match(/[\p{L}\p{N}]+/gu) || [];
    if (query.length === 1 && words.length !== 1) continue;
    for (let i = 0; i <= words.length - query.length; i++) {
      let edits = 0;
      for (let j = 0; j < query.length; j++) {
        const word = normalize(words[i+j]);
        if (word === query[j]) continue;
        if (++edits > 1 || query[j].length < 5 || !oneEdit(word, query[j])) { edits = 2; break; }
      }
      if (!edits) return text;
      if (edits === 1) {
        const name = words.slice(i, i + query.length).join(' ');
        matches.set(normalize(name), name);
        if (matches.size > 1) return text;
      }
    }
  }
  return matches.values().next().value || text;
}
module.exports = { voiceTitle };
