/* Run against an installed or unpacked NOVA.exe. No dev server or saved account. */
const assert = require('node:assert/strict')
const fs = require('node:fs/promises')
const os = require('node:os')
const path = require('node:path')
const { _electron } = require('playwright')

async function profileScroll(executablePath) {
  assert.ok(executablePath, 'Pass the path to NOVA.exe')
  const profile = await fs.mkdtemp(path.join(os.tmpdir(), 'nova-scroll-'))
  const env = { ...process.env }
  delete env.ELECTRON_RUN_AS_NODE
  let session
  try {
    await fs.writeFile(path.join(profile,'language.json'), '"ru"')
    const start = Date.now()
    session = await _electron.launch({ executablePath, args:['--test-profile=' + profile], env })
    const predicate = p => p.url().includes('/dist/index.html')
    const page = session.windows().find(predicate) || await session.waitForEvent('window', {predicate})
    await page.locator('.entry-sheet input[name=email],.primary-navigation').first().waitFor()
    const startupMs = Date.now() - start
    const runtime = await session.evaluate(({app}) => ({
      packaged: app.isPackaged, version: app.getVersion(), gpu: app.getGPUFeatureStatus().gpu_compositing,
    }))
    assert.ok(runtime.packaged)
    console.log({startupMs,...runtime})
    await page.evaluate(() => {
      localStorage.setItem('nova.genre-display','icons')
      window.dispatchEvent(new Event('nova:genre-display'))
    })
    // Give both builds the same number of rows and no network-dependent posters.
    if (process.argv.includes('--fixture')) {
      await session.evaluate(({ipcMain}) => {
        for (const channel of ['kadr:catalog','kadr:browse']) {
          ipcMain.removeHandler(channel)
          ipcMain.handle(channel, (_, type) => {
            const movies = Array.from({length: 320}, (_, i) => {
              const id = (type === 'series' ? 850000 : 840000) + i
              const svg = '<svg xmlns="http://www.w3.org/2000/svg" width="300" height="450"><rect width="300" height="450" fill="hsl('+i+',50%,30%)"/><circle cx="150" cy="225" r="90" fill="#aaa"/></svg>'
              return {id, title:'Фильм '+id, type:type==='series'?'series':'film', year:2025,
                genres:['Драма','Комедия'], rating:7.4, poster:'data:image/svg+xml,'+encodeURIComponent(svg)}
            })
            return {ok:true, data:{movies,hasMore:false,nextPage:null}}
          })
        }
      })
    }
    await require('./test-session.cjs')(page)
    await page.locator('.primary-navigation:not([inert]) button').nth(1).click()
    await page.waitForSelector('.movie-card')
    await page.waitForTimeout(1800)
    await page.mouse.move(740,530)
    // A short reversal repeatedly crosses the same overscan boundary.
    if (process.argv.includes('--reverse')) {
      const reversal = await page.evaluate(async () => {
        const scroller = document.querySelector('.catalog-content')
        const wait = ms => new Promise(resolve => setTimeout(resolve, ms))
        scroller.scrollTop = 2200
        await wait(650)
        let mounted = 0, removed = 0
        const changes = new MutationObserver(records => {
          for (const record of records) {
            for (const node of record.addedNodes) if (node.matches?.('img.poster')) mounted++
            for (const node of record.removedNodes) if (node.matches?.('img.poster')) removed++
          }
        })
        changes.observe(scroller, { childList:true, subtree:true })
        for (let i = 0; i < 12; i++) {
          scroller.scrollTop = i % 2 ? 2200 : 2600
          await wait(110)
        }
        await wait(650)
        changes.disconnect()
        return { mounted, removed, retained:scroller.querySelectorAll('img.poster').length }
      })
      console.log({reversal})
      assert.ok(reversal.retained > 0 && reversal.retained < 100)
      return
    }
    for (const direction of [1,1,1,-1]) {
      await page.evaluate(() => {
        const times = [], tasks = []
        const observer = new PerformanceObserver(list => tasks.push(...list.getEntries().map(e => e.duration)))
        observer.observe({type:'longtask'})
        let previous = 0, frame
        function tick(now) {
          if (previous) times.push(now - previous)
          previous = now
          frame = requestAnimationFrame(tick)
        }
        frame = requestAnimationFrame(tick)
        window.scrollReport = () => {
          cancelAnimationFrame(frame)
          observer.disconnect()
          times.sort((a,b) => a-b)
          return {
            frames: times.length, p95: +times[Math.floor(times.length*.95)].toFixed(1),
            max: +times.at(-1).toFixed(1), longTasks: tasks,
            scrollTop: document.querySelector('.catalog-content').scrollTop,
            cards: document.querySelectorAll('.movie-card').length,
            previews: document.querySelectorAll('.movie-card img.poster').length,
            icons: document.querySelectorAll('.movie-card .genre-symbols').length,
          }
        }
      })
      for (let i = 0; i < 65; i++) {
        await page.mouse.wheel(0,direction * 95)
        await page.waitForTimeout(15)
      }
      const result = await page.evaluate(() => window.scrollReport())
      console.log(result)
      assert.ok(result.frames && result.cards && result.icons)
      if (process.argv.includes('--fixture')) assert.ok(result.cards >= 300)
      if (direction === 1) assert.ok(result.scrollTop > 0)
    }
  } finally {
    await session?.close()
    await fs.rm(profile, { recursive:true, force:true, maxRetries:3 })
  }
}
profileScroll(process.argv[2]).catch(error => { console.error(error); process.exitCode = 1 })
