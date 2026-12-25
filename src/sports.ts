// Web pages stay separate from the playable HLS catalogue.
const providers = [
  ['Матч ТВ', 'https://matchtv.ru/video/channel/', [
    ['Матч ТВ', 'matchtv'], ['Матч Премьер', 'premier'], ['Матч! Арена', 'arena'],
    ['Матч! Футбол 1', 'futbol-1'], ['Матч! Футбол 2', 'futbol-2'], ['Матч! Футбол 3', 'futbol-3'],
    ['Матч! Игра', 'igra'], ['Матч! Боец', 'boec'], ['Матч! Страна', 'strana'],
  ]],
  ['TV Start', 'https://ru.tvstart.ru/channels/', [
    ['Старт', 'tv-start/'], ['Старт Триумф', 'tv-start-triumph/'], ['Старт Баскет', 'start-basket-test/'],
    ['Футбол', 'futbol/'], ['ТВ Спорт', 'sportivnyy/'], ['Мяч', 'futbolnyy/'], ['Хоккейный', 'khokkeynyy/'],
    ['Trace Sport Stars', 'trace-sport-stars/'], ['Диалоги о рыбалке', 'dialogi-o-rybalke/'],
  ]],
  ['НТВ-ПЛЮС', 'https://ntvplus.tv/channel/', [
    ['КХЛ', 'khl-hd-127'], ['КХЛ Prime', 'telekanal-khl-hd-269'], ['Бокс ТВ', 'boks-tv-310'],
    ['Удар', 'udar-681'], ['viju+ Sport', 'viju-sport-hd-265'], ['Охота и рыбалка', 'ohota-i-rybalka-202'],
  ]],
  ['Qazsport', 'https://qazsporttv.kz/', [['Qazsport', 'ru/live']]],
] as const

export const sportSites = providers.flatMap(([provider, base, entries]) =>
  entries.map(([name, path]) => ({ name, provider, url:base + path }))
)
