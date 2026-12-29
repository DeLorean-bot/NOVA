/* Packaged Windows build only. Keeps the real user library untouched.
   Pass --play to include opening the first catalog title in a test profile. */
const { _electron } = require('playwright')
const fs = require('node:fs')
const path = require('node:path')
const os = require('node:os')
const assert = require('node:assert/strict')

async function measure(executablePath, play) {
  const env = {...process.env}
  delete env.ELECTRON_RUN_AS_NODE
  const profile = fs.mkdtempSync(path.join(os.tmpdir(), 'nova-browse-test-'))
  fs.writeFileSync(path.join(profile, 'language.json'), '"ru"')
  const start = Date.now()
  const app = await _electron.launch({executablePath, args:['--test-profile='+profile], env})
  try {
    const predicate = p => p.url().includes('/dist/index.html')
    const page = app.windows().find(predicate) || await app.waitForEvent('window',{predicate})
    await page.locator('.entry-sheet input[name=email],.primary-navigation').first().waitFor()
    console.log('introMs', Date.now()-start)
    assert.ok(await app.evaluate(({app}) => app.isPackaged))
    await require('./test-session.cjs')(page)
    const nav = '.primary-navigation:not([inert]) button'
    await page.locator(nav).nth(1).click()
    await page.waitForSelector('.movie-card .poster-button')
    await page.waitForTimeout(800)
    console.log(await page.evaluate(async ({nav,play}) => {
      const frame = () => new Promise(requestAnimationFrame)
      const wait = ms => new Promise(resolve => setTimeout(resolve,ms))
      const times = []
      for (const index of [0,1,3,1,0,1,3,1]) {
        const start = performance.now()
        document.querySelectorAll(nav)[index].click()
        await frame()
        await frame()
        times.push(Math.round(performance.now()-start))
        await wait(330)
      }
      async function latency(action, selector) {
        const start = performance.now()
        action()
        do {
          await frame()
          if (performance.now()-start > 15000) throw Error('Timeout waiting for '+selector)
        } while (!document.querySelector(selector))
        return Math.round(performance.now()-start)
      }
      const cards = [], back = []
      for (let i=0; i<3; i++) {
        cards.push(await latency(() => document.querySelector('.movie-card .poster-button').click(), '.movie-detail h1'))
        if (i<2) {
          back.push(await latency(() => window.dispatchEvent(new KeyboardEvent('keydown',{key:'Escape'})), '.movie-card'))
          await wait(220)
        }
      }
      const shell = play ? await latency(() => document.querySelector('.detail-watch').click(), '.remote-container') : undefined
      return {tabTwoFramesMs:times, cardMs:cards, backMs:back, playerShellMs:shell}
    }, {nav,play}))
  } finally {
    await app.close()
    fs.rmSync(profile, { recursive:true, force:true, maxRetries:3 })
  }
}

measure(path.resolve(process.argv[2]), process.argv.includes('--play')).catch(error => {
  console.error(error)
  process.exitCode = 1
})
