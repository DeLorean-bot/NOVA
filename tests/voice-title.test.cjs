const test = require('node:test');
const assert = require('node:assert/strict');
const { voiceTitle } = require('../electron/voice-title.cjs');

test('voice search only corrects a unique close title in context', () => {
  const names = ['Молодой Шерлок Холмс', 'Шерлок Холмс и доктор Ватсон', 'Шерлок'];
  assert.equal(voiceTitle('Шерелок холмс', names), 'Шерлок Холмс');
  assert.equal(voiceTitle('шерлок холмс', names), 'шерлок холмс');
  assert.equal(voiceTitle('Шерелок дома', names), 'Шерелок дома');
  assert.equal(voiceTitle('Шерелок', [...names, 'Шерелот']), 'Шерелок');
  assert.equal(voiceTitle('Оно', ['Она']), 'Оно');
  assert.equal(voiceTitle('Оно 2', ['Оно 3']), 'Оно 2');
});
