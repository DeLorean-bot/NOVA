/* Run against an installed or unpacked NOVA.exe. No dev server or saved account. */
const assert = require('node:assert/strict')
const fs = require('node:fs/promises')
const os = require('node:os')
const path = require('node:path')
const { _electron } = require('playwright')

async function checkOptics(executablePath) {
  assert.ok(executablePath, 'Pass the path to NOVA.exe')
  const prefix = path.basename(path.resolve(executablePath,'../..'))
  await fs.mkdir('test-results', {recursive:true})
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
    const email = page.locator('.entry-sheet input[name=email]')
    if (await email.isVisible()) {
      await email.focus()
      assert.ok(await email.evaluate(input => getComputedStyle(input).outlineStyle === 'none' &&
        getComputedStyle(input.parentElement).boxShadow !== 'none'), 'Expected one focus ring on the field wrapper')
    }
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
    await require('./test-session.cjs')(page)
    const nav = page.locator('.primary-navigation:not([inert])')
    const tabs = nav.locator('button')
    const current = () => nav.locator('[aria-current=page],[aria-selected=true]').innerText()
    const [first,second] = await Promise.all([0,1].map(i=>tabs.nth(i).innerText()))
    const r = await nav.boundingBox()
    const clip = {x: Math.floor(r.x)-18,y:r.y-19,width:Math.ceil(r.width)+36,height:r.height+38}
    const shot = async n => page.screenshot({clip,path:path.join('test-results',prefix+'-'+n+'.png')})
    const x = r.x+4+(r.width-8)/8, y = r.y+r.height/2, step=(r.width-8)/4
    const mouse = page.mouse
    await page.waitForTimeout(550)
    await shot('rest')
    if (await nav.locator('.selection-highlight').count()) {
      const button = tabs.nth(1)
      const bounds = await button.boundingBox()
      const center = [bounds.x+bounds.width/2, bounds.y+bounds.height/2]
      await button.click()
      await button.click()
      await page.waitForTimeout(450)
      assert.equal(await current(),second)
      const measure = () => nav.locator('.selection-highlight').boundingBox()
      const rest = await measure()
      assert.ok(rest.width > 0 && rest.height > 0)
      await mouse.move(...center)
      await mouse.down()
      await page.waitForTimeout(600)
      assert.deepEqual(await measure(),rest)
      await shot('held')
      await mouse.move(15,240,{steps:8})
      await mouse.up()
      await page.waitForTimeout(400)
      assert.equal(await current(),second)
      await tabs.first().click()
      await tabs.first().press('ArrowRight')
      assert.ok(await button.evaluate(b=>document.activeElement===b))
      await page.keyboard.press('Enter')
      assert.equal(await current(),second)
      await tabs.first().click()
      await page.waitForTimeout(420)
      assert.equal(await current(),first)
      await shot('settled')
      console.log('PASS toolbar click, repeat, hold, cancel and keyboard')
      return
    }
    await nav.evaluate(n=>{
      const lens=n.querySelector('.lg-tab-lens')
      window.sizes=[]
      function sample(){
        const {width,height}=lens.getBoundingClientRect()
        window.sizes.push([width,height])
        window.recordSize=requestAnimationFrame(sample)
      }
      sample()
    })
    await nav.evaluate(n=>{
      window.lifts = 0
      new MutationObserver(list=>{window.lifts += list.length}).observe(n,{attributes:true,attributeFilter:['data-lifted']})
    })
    await tabs.nth(1).click()
    await page.waitForTimeout(380)
    assert.equal(await current(),second)
    assert.equal(await page.evaluate(()=>window.lifts),0)
    await mouse.move(x+step,y)
    await mouse.down()
    await page.waitForTimeout(600)
    const geometry=await nav.evaluate(n=>{
      const lens=n.querySelector('.lg-tab-lens').getBoundingClientRect()
      return {height:lens.height,bar:n.offsetHeight,left:lens.left,width:lens.width}
    })
    console.log(geometry)
    assert.ok(geometry.height<=geometry.bar)
    assert.equal(await page.evaluate(()=>window.lifts),0)
    assert.equal(await nav.getAttribute('data-refracting'),null)
    await shot('held')
    await mouse.move(x+step*1.55,y,{steps:10})
    await page.waitForTimeout(240)
    await shot('drag')
    const sizes=await page.evaluate(()=>{cancelAnimationFrame(window.recordSize);return window.sizes})
    assert.ok(sizes.length>3)
    for(const [width,height] of sizes){
      assert.ok(Math.abs(width-sizes[0][0])<0.1 && Math.abs(height-sizes[0][1])<0.1,JSON.stringify([sizes[0],[width,height]]))
    }
    console.log('Fixed size',sizes[0],sizes.length,'frames')
    await mouse.move(15,240)
    await mouse.up()
    await page.waitForTimeout(450)
    assert.equal(await current(),second)
    await mouse.move(x+step,y)
    await mouse.down()
    await mouse.move(x,y,{steps:3})
    assert.equal(await nav.getAttribute('data-lifted'),null)
    assert.notEqual(await nav.getAttribute('data-dragging'),null)
    await mouse.up()
    await page.waitForTimeout(400)
    assert.equal(await current(),first)
    await tabs.first().press('ArrowRight')
    await page.waitForTimeout(420)
    assert.equal(await current(),second)
    await page.evaluate(()=>document.documentElement.dataset.theme='dark')
    await mouse.move(x+step,y)
    await mouse.down()
    await page.waitForTimeout(600)
    await shot('dark')
    await mouse.up()
    await page.waitForTimeout(500)
    assert.equal(await nav.getAttribute('data-refracting'),null)
    await tabs.first().click()
    const share = page.locator('.community-shelf .shelf-share')
    await share.waitFor({ timeout: 8000 })
    await share.scrollIntoViewIfNeeded()
    await share.hover()
    await page.waitForTimeout(350)
    const appearance = () => share.evaluate(button => {
      const {width,height} = button.getBoundingClientRect()
      const {scale,translate,transform} = getComputedStyle(button)
      return {width,height,scale,translate,transform,pressed:button.hasAttribute('data-pressed')}
    })
    const rest = await appearance()
    await mouse.down()
    await page.waitForTimeout(600)
    assert.deepEqual(await appearance(),rest)
    const bounds = await share.boundingBox()
    await mouse.move(bounds.x+4,bounds.y+6)
    await page.waitForTimeout(220)
    assert.deepEqual(await appearance(),rest)
    await mouse.move(5,5)
    await mouse.up()
    console.log('PASS share hold',rest)
    console.log('PASS click, stationary hold, cancel, drag, keyboard, settle')
  } finally {
    await session?.close()
    await fs.rm(profile, { recursive:true, force:true, maxRetries:3 })
  }
}
checkOptics(process.argv[2]).catch(error => { console.error(error); process.exitCode = 1 })
