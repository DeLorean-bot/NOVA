const assert = require('node:assert/strict')

// Playwright only. Never packaged, never contacts the real auth API.
module.exports = async function testSession(page) {
  const now = Math.floor(Date.now()/1000)
  const email = 'fixture@example.test'
  const id = '11111111-2222-4444-8888-111111111111'
  const user = { id, email, email_confirmed_at:new Date().toISOString(), role:'authenticated',
    aud:'authenticated', app_metadata:{}, user_metadata:{}, factors:[] }
  const token = [{alg:'HS256',typ:'JWT'},{sub:id,aal:'aal1',exp:now+3600,iat:now},'fixture']
    .map(value=>Buffer.from(JSON.stringify(value)).toString('base64url')).join('.')
  await page.route('https://*.supabase.co/**', route => {
    const path = new URL(route.request().url()).pathname
    const json = path.endsWith('/token') ? {access_token:token,token_type:'bearer',expires_in:3600,
      refresh_token:'fixture',user} : path.endsWith('/user') ? user : {}
    return route.fulfill({json})
  })
  await page.keyboard.press('Escape')
  assert.equal(await page.locator('.primary-navigation').count(),0)
  await page.locator('.entry-sheet input[name=email]').fill(email)
  await page.locator('.entry-sheet input[name=password]').fill('local-fixture')
  await page.locator('.entry-primary').click()
  await page.locator('.primary-navigation,[data-mode=import]').first().waitFor()
  if (await page.locator('[data-mode=import]').count()) await page.locator('.entry-primary').click()
  await page.locator('.primary-navigation').first().waitFor()
}