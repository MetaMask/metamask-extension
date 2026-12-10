// Past onboarding: import a wallet in a built extension, then open each converted route page and
// each reachable converted overlay, recording per step the chunks fetched and any load failure.
//
// usage: PW=<playwright> node routes-check.cjs --ext <buildDir> --label <name> --out <dir> \
//          [--compare <otherBuildDir>] [--only contacts]
//
// 2026-12-09: adds the four contacts pages (ContactsListPage, AddContactPage, ContactDetailsPage,
// EditContactPage), reached as a user reaches them: /contacts by hash, then Add contact, Save, the
// saved contact's row and Edit. Each contacts step also records the build file that holds the
// page's own data-testid string, whether that file is one of home.html's initial <script> tags,
// whether the step fetched it, and whether the page's testid is visible after the step.
// `--only contacts` skips the 9 route pages and the overlay. The overlay step runs last, since its
// modal stays open over later routes. The test wallet's profile sync fills the contacts list with
// contacts other people saved to it, so the harness opens its own contact by name, and the JSON
// keeps no screen text or third-party address for contacts steps.
//
// Chromium only (Playwright + DevTools Protocol); runtime-check-firefox.mjs's sibling
// routes-check-firefox.mjs does the same on Firefox. LavaMoat scuttles the page's globals, so the
// harness never evaluates in the page's main world: clicks and fills go through locators
// (Playwright's utility world), requests come from the DevTools Protocol.
//
// Steps: import the standard test phrase through the onboarding screens (MetaMetrics opted out,
// passkey skipped), land on home unlocked, visit each route page by hash, then open the basic
// functionality modal from Settings > Privacy. Each step records the async
// chunk files requested during it, failed requests, ChunkLoadError, whether the app error screen
// is shown, the URL and text after it, and a screenshot <out>/<label>-<step>.png.
const fs = require('fs')
const os = require('os')
const path = require('path')
const { chromium } = require(process.env.PW || 'playwright')

const args = Object.fromEntries(process.argv.slice(2).reduce((a, v, i, arr) => (v.startsWith('--') ? [...a, [v.slice(2), arr[i + 1]]] : a), []))
const ext = path.resolve(args.ext)
const label = args.label
const out = path.resolve(args.out)
const compare = args.compare ? new Set(fs.readdirSync(args.compare)) : null
const compareIds = compare ? new Set([...compare].map((f) => f.split('.')[0])) : null
const PHRASE = 'test test test test test test test test test test test junk'
const PASSWORD = 'correct horse battery staple'

// The 9 route pages #48577 moves from static imports to mmLazy (ROUTE_PAGES entries wrapped in
// mmLazy at a03715aba17 that were static imports at f3d0c3f0278), by their route constants.
const ROUTES = [
  ['RewardsPage', '/rewards'],
  ['BatchSell', '/batch-sell/select'], // the page routes /batch-sell/*; bare /batch-sell renders only its frame
  ['MultichainAccountAddressListPage', '/multichain-account-address-list'],
  ['MultichainAccountPrivateKeyListPage', '/multichain-account-private-key-list'],
  ['AccountList', '/account-list'],
  ['AddWalletPage', '/add-wallet-page'],
  ['ChooseNewWalletTypePage', '/choose-new-wallet-type'],
  ['WalletDetailsPage', '/multichain-wallet-details-page'],
  ['MultichainReviewPermissions', '/review-permissions?origin=https%3A%2F%2Fexample.com'],
]
// both of the app's error screens: the crash screen and the startup screen ("had trouble starting")
const ERROR_SCREEN = /encountered an error|had trouble starting|Loading chunk \d+ failed|ChunkLoadError/i
const sel = (id) => `[data-testid="${id}"]`
const ONLY = args.only || null
// each contacts page by the data-testid on its own <Page> root, which only that page's module holds
const CONTACT_PAGES = {
  ContactsListPage: 'parent-selector-contacts-page',
  AddContactPage: 'add-contact-page',
  ContactDetailsPage: 'contact-details-page',
  EditContactPage: 'edit-contact-page',
}
// unique per run: the test wallet's profile sync shares contacts across installs, and a name in use
// blocks Save. The run deletes its contact at the end so the shared profile is left as found.
const CONTACT_NAME = `Evidence ${label}`
const CONTACT_ADDRESS = '0xd8dA6BF26964aF9D7eEd9e03E53415D37aA96045'
const buildJs = Object.fromEntries(fs.readdirSync(ext).filter((f) => f.endsWith('.js')).map((f) => [f, fs.readFileSync(path.join(ext, f), 'utf8')]))
const markerFiles = (id) => Object.keys(buildJs).filter((f) => buildJs[f].includes(`"${id}"`))
const initialScripts = new Set([...fs.readFileSync(path.join(ext, 'home.html'), 'utf8').matchAll(/<script\b[^>]*\bsrc=["']?([^"' >]+)/gi)].map((m) => m[1].replace(/^\.?\//, '')))

;(async () => {
  fs.mkdirSync(out, { recursive: true })
  const result = { label, browser: 'chromium', onboarding: null, steps: [], console_errors: [], page_errors: [] }
  const profile = fs.mkdtempSync(path.join(os.tmpdir(), `rc-${label}-`))
  let context
  try {
    context = await chromium.launchPersistentContext(profile, {
      headless: true, channel: 'chromium', viewport: { width: 1280, height: 800 },
      args: [`--disable-extensions-except=${ext}`, `--load-extension=${ext}`],
    })
    let [sw] = context.serviceWorkers()
    if (!sw) sw = await context.waitForEvent('serviceworker', { timeout: 30000 })
    const origin = sw.url().match(/^chrome-extension:\/\/[^/]+/)[0]
    const requested = [] // in request order, extension-relative
    const failed = []
    const consoleErrors = []
    const pageErrors = []
    const rel = (u) => (u.startsWith(origin) ? u.slice(origin.length + 1).split(/[?#]/)[0] : null)
    // Completing onboarding opens home in another tab, so instrumentation is attached per page and
    // re-attached to the tab that takes over.
    let page
    const attach = async (existing) => {
      page = existing || (await context.newPage())
      page.on('console', (m) => { if (m.type() === 'error') consoleErrors.push(m.text().slice(0, 300)) })
      page.on('pageerror', (e) => pageErrors.push(`${e.name}: ${e.message}`.slice(0, 300)))
      const cdp = await context.newCDPSession(page)
      const urls = {}
      cdp.on('Network.requestWillBeSent', (e) => { urls[e.requestId] = e.request.url; const f = rel(e.request.url); if (f) requested.push(f) })
      cdp.on('Network.loadingFailed', (e) => { const u = urls[e.requestId] || ''; if (u.startsWith(origin)) failed.push({ url: rel(u), error: e.errorText }) })
      await cdp.send('Network.enable')
    }
    await attach()

    const visible = (s) => page.locator(s).first().isVisible().catch(() => false)
    const bodyText = async () => (await page.locator('body').innerText({ timeout: 5000 }).catch(() => '')).replace(/\s+/g, ' ').trim()

    // record what one action causes: chunks requested, failures, errors, screen
    const step = async (name, action, settleMs = 6000) => {
      const r0 = requested.length, f0 = failed.length, c0 = consoleErrors.length, p0 = pageErrors.length
      // a route or overlay step waits (up to 20 s) for the top of the screen to change, records when it
      // did, then settles 3 s more so chunks loaded behind the first one are counted
      const waitChange = name !== 'home-unlocked'
      const head40 = async () => (await bodyText()).slice(0, 40)
      const pre = waitChange ? await head40() : ''
      const t0 = Date.now()
      let actionError = null
      try { await action() } catch (e) { actionError = `${e.name}: ${e.message.split('\n')[0]}`.slice(0, 300) }
      let screenChangedMs = null
      if (waitChange) {
        while (Date.now() - t0 < 20000) {
          if ((await head40()) !== pre) { screenChangedMs = Date.now() - t0; break }
          await page.waitForTimeout(100)
        }
      }
      await page.waitForTimeout(waitChange ? 3000 : settleMs)
      const text = (await bodyText()).slice(0, 200)
      const chunks = [...new Set(requested.slice(r0))].filter((f) => /^\d+\.[0-9a-f]{20}\.js$/.test(f))
      const errs = [...consoleErrors.slice(c0), ...pageErrors.slice(p0)]
      const s = {
        step: name,
        url_after: page.url().replace(origin, ''),
        ms: Date.now() - t0,
        screen_changed_ms: screenChangedMs,
        async_chunks_fetched: chunks,
        new_chunk_ids_fetched: compareIds ? chunks.filter((f) => !compareIds.has(f.split('.')[0])) : undefined,
        failed_loads: failed.slice(f0),
        chunk_load_errors: errs.filter((t) => /ChunkLoadError|Loading chunk \d+ failed/i.test(t)),
        console_errors: consoleErrors.slice(c0),
        page_errors: pageErrors.slice(p0),
        error_screen: ERROR_SCREEN.test(text),
        text,
        action_error: actionError,
      }
      await page.screenshot({ path: path.join(out, `${label}-${name}.png`) }).catch(() => {})
      result.steps.push(s)
      return s
    }

    // 1. onboarding: import the test phrase, whatever order the build presents the screens in
    await page.goto(`${origin}/home.html`, { waitUntil: 'load' })
    const t0 = Date.now()
    const seen = []
    let idle = 0
    while (Date.now() - t0 < 240000) {
      // completing onboarding opens home in another tab: adopt it
      const other = context.pages().find((p) => p !== page && !p.isClosed() && p.url().startsWith(`${origin}/home.html`) && !p.url().includes('onboarding'))
      if (other) {
        seen.push('home opened in a new tab, adopted')
        console.error('onboarding: home opened in a new tab, adopting it')
        const old = page
        await attach(other)
        await old.close().catch(() => {})
        await page.waitForTimeout(2000)
        continue
      }
      if (page.isClosed()) {
        seen.push('tab closed, reopened home.html')
        console.error('onboarding: tab closed, reopening home.html')
        await attach()
        await page.goto(`${origin}/home.html`, { waitUntil: 'load' })
        await page.waitForTimeout(2000)
        continue
      }
      if (/#\/$/.test(page.url()) && (await visible(sel('account-menu-icon')))) break
      let did = null
      if (await visible(`${sel('metametrics-checkbox')}[data-checked="true"]`)) { await page.click(sel('metametrics-checkbox')); did = 'metametrics opt-out' }
      else if (await visible(sel('metametrics-i-agree'))) { await page.click(sel('metametrics-i-agree')); did = 'metametrics continue' }
      else if (await visible(sel('onboarding-import-with-srp-button'))) { await page.click(sel('onboarding-import-with-srp-button')); did = 'import with SRP' }
      else if (await visible(sel('onboarding-import-wallet'))) { await page.click(sel('onboarding-import-wallet')); did = 'import wallet' }
      else if (await visible(sel('srp-input-import__srp-note'))) {
        await page.click(sel('srp-input-import__srp-note'))
        await page.keyboard.type(PHRASE, { delay: 30 }) // a space moves to the next word field
        await page.waitForTimeout(500)
        await page.click(`${sel('import-srp-confirm')}:not([disabled])`, { timeout: 20000 })
        did = 'phrase entered'
      } else if (await visible(sel('create-password-new-input'))) {
        await page.fill(sel('create-password-new-input'), PASSWORD)
        await page.fill(sel('create-password-confirm-input'), PASSWORD)
        await page.click(sel('create-password-terms'))
        await page.click(`${sel('create-password-submit')}:not([disabled])`, { timeout: 20000 })
        did = 'password set'
      } else if (await visible(sel('passkey-maybe-later-button'))) { await page.click(sel('passkey-maybe-later-button')); did = 'passkey skipped' }
      else if (await visible(sel('download-app-continue'))) { await page.click(sel('download-app-continue')); did = 'download app continue' }
      else if (seen.includes('onboarding done') && page.url().includes('/onboarding/completion')) {
        // the side panel build opens the wallet in the side panel, which headless Chromium has
        // not got; open home in the tab, as the E2E helper handleSidepanelPostOnboarding does
        await page.goto(`${origin}/home.html#/`, { waitUntil: 'load' })
        did = 'opened home.html after completion'
      } else if (await visible(`${sel('onboarding-complete-done')}:not([disabled])`)) { await page.click(sel('onboarding-complete-done')); did = 'onboarding done' }
      if (did) { seen.push(did); console.error('onboarding:', did); idle = 0; await page.waitForTimeout(1500) } else {
        if (++idle % 20 === 0) console.error('onboarding idle:', page.url().replace(origin, ''), (await bodyText()).slice(0, 120), context.pages().length, 'pages')
        await page.waitForTimeout(500)
      }
    }
    const home = /#\/$/.test(page.url()) && (await visible(sel('account-menu-icon')))
    result.onboarding = { reached_home: home, ms: Date.now() - t0, screens: seen, url: page.url().replace(origin, '') }
    if (!home) {
      await page.screenshot({ path: path.join(out, `${label}-onboarding-stuck.png`) })
      throw new Error(`onboarding did not reach home; last screens: ${seen.slice(-5).join(', ')}; text: ${(await bodyText()).slice(0, 160)}`)
    }
    // Home shows a Terms of Use popup (part of the eager Home page, not a converted overlay); accept
    // it so later clicks are not intercepted
    for (let i = 0; i < 20 && !(await visible(sel('terms-of-use-agree-button'))); i++) await page.waitForTimeout(500)
    if (await visible(sel('terms-of-use-agree-button'))) {
      for (let i = 0; i < 10 && (await visible(sel('terms-of-use-scroll-button'))); i++) { await page.click(sel('terms-of-use-scroll-button')).catch(() => {}); await page.waitForTimeout(300) }
      await page.click(sel('terms-of-use-checkbox')).catch(() => {})
      await page.click(`${sel('terms-of-use-agree-button')}:not([disabled])`, { timeout: 20000 }).catch(() => {})
      result.onboarding.terms_of_use_accepted = !(await visible(sel('terms-of-use-agree-button')))
    }
    // home, unlocked, after a reload: every async chunk this load fetches, which includes the
    // overlays mounted only when unlocked
    const homeStep = await step('home-unlocked', () => page.reload({ waitUntil: 'load' }), 8000)
    // 2026-12-09: the post-onboarding reload sometimes shows the startup error screen, on base as on
    // head (2026-12-08 record); reload again, up to twice, and record each attempt
    homeStep.reload_retries = []
    for (let i = 0; i < 2 && (ERROR_SCREEN.test(await bodyText()) || !(await visible(sel('account-menu-icon')))); i++) {
      await page.reload({ waitUntil: 'load' })
      await page.waitForTimeout(8000)
      homeStep.reload_retries.push({ attempt: i + 1, error_screen: ERROR_SCREEN.test(await bodyText()), home_visible: await visible(sel('account-menu-icon')) })
    }

    // 2. each converted route page, by hash, returning home between pages
    for (const [name, hash] of ONLY === 'contacts' ? [] : ROUTES) {
      console.error('route:', name)
      await step(`route-${name}`, () => page.goto(`${origin}/home.html#${hash}`, { waitUntil: 'load' }))
      await page.goto(`${origin}/home.html#/`, { waitUntil: 'load' })
      await page.waitForTimeout(2000)
    }
    // The wallet details page needs a wallet id (random per install) and sends an id-less visit to
    // the account list, so it is also reached the way a user reaches it: account list, account menu,
    // Account details, Wallet row.
    if (ONLY !== 'contacts') {
    await page.goto(`${origin}/home.html#/account-list`, { waitUntil: 'load' })
    await page.waitForTimeout(3000)
    await step('route-WalletDetailsPage-via-account-menu', async () => {
      await page.click(sel('multichain-account-cell-end-accessory'), { timeout: 20000 })
      await page.click('.multichain-account-cell-menu-item:has-text("Account details")', { timeout: 20000 })
      await page.click(sel('wallet-details-link'), { timeout: 20000 })
    })
    await page.goto(`${origin}/home.html#/`, { waitUntil: 'load' })
    await page.waitForTimeout(2000)

    }

    // 4. the four contacts pages, in the order a user reaches them
    await page.goto(`${origin}/home.html#/`, { waitUntil: 'load' })
    await page.waitForTimeout(2000)
    const contactStep = async (pageName, action) => {
      console.error('contacts:', pageName)
      const s = await step(`route-${pageName}`, action)
      const id = CONTACT_PAGES[pageName]
      for (let i = 0; i < 20 && !(await visible(sel(id))); i++) await page.waitForTimeout(250)
      const files = markerFiles(id)
      s.contacts_page = {
        testid: id,
        page_visible: await visible(sel(id)),
        files_holding_testid: files,
        in_initial_scripts: files.filter((f) => initialScripts.has(f)),
        fetched_in_step: files.filter((f) => s.async_chunks_fetched.includes(f)),
      }
      return s
    }
    await contactStep('ContactsListPage', () => page.goto(`${origin}/home.html#/contacts`, { waitUntil: 'load' }))
    await contactStep('AddContactPage', () => page.click(sel('contacts-add-contact-button'), { timeout: 20000 }))
    const save = await step('action-SaveContact', async () => {
      await page.fill('#contact-nickname', CONTACT_NAME, { timeout: 15000 })
      await page.fill('#contact-address', CONTACT_ADDRESS, { timeout: 15000 })
      await page.waitForTimeout(1500) // the address check is debounced 500 ms
      await page.click(`${sel('page-container-footer-next')}:not([disabled])`, { timeout: 20000 })
      // saving goes through the background; wait (up to 60 s) for the form to hand back to the list
      for (let i = 0; i < 120 && page.url().includes('/contacts/add'); i++) await page.waitForTimeout(500)
    })
    save.contact_listed = await visible(`${sel('contact-list-item')}:has-text("${CONTACT_NAME}")`)
    await contactStep('ContactDetailsPage', () => page.click(`${sel('contact-list-item')}:has-text("${CONTACT_NAME}")`, { timeout: 20000 }))
    await contactStep('EditContactPage', () => page.click(sel('view-contact-edit-button'), { timeout: 20000 }))
    // cleanup, not measured: delete the contact this run saved (its name and its address), and
    // nothing else in the shared synced list
    const cleanup = { deleted: 0 }
    for (let i = 0; i < 4; i++) {
      await page.goto(`${origin}/home.html#/contacts`, { waitUntil: 'load' })
      await page.waitForTimeout(2500)
      const row = page.locator(`${sel('contact-list-item')}:has-text("${CONTACT_NAME}"):has-text("${CONTACT_ADDRESS.slice(0, 7)}")`).first()
      if (!(await row.isVisible().catch(() => false))) break
      try {
        await row.click({ timeout: 10000 })
        await page.click(sel('view-contact-delete-button'), { timeout: 10000 })
        await page.click(sel('delete-contact-confirm-button'), { timeout: 10000 })
        await page.waitForTimeout(2000)
        cleanup.deleted++
        cleanup.names = [...(cleanup.names || []), CONTACT_NAME]
      } catch (e) { cleanup.error = `${e.name}: ${e.message.split('\n')[0]}`.slice(0, 200); break }
    }
    result.contacts_cleanup = cleanup

    if (ONLY !== 'contacts') {
    // 5. the basic functionality modal (BasicConfigurationModal), opened from its settings toggle;
    // last, since the modal stays open over whatever route follows
    await page.goto(`${origin}/home.html#/settings/privacy`, { waitUntil: 'load' })
    await page.waitForTimeout(3000)
    const modal = await step('overlay-BasicConfigurationModal', () => page.click('label.toggle-button:has([data-testid="basic-functionality-toggle"])', { timeout: 15000 }))
    modal.overlay_visible = /Turn off basic functionality/.test(await bodyText())
    }
  } catch (e) {
    result.harness_error = `${e.name}: ${e.message}`.slice(0, 600)
  } finally {
    if (context) await context.close().catch(() => {})
    fs.rmSync(profile, { recursive: true, force: true })
  }
  const scrub = (x) => JSON.parse(JSON.stringify(x).replace(/chrome-extension:\/\/[a-z0-9]+(…[a-z0-9]*)?/g, 'chrome-extension://<ext>'))
  for (const st of result.steps) if (st.contacts_page || st.step === 'action-SaveContact') st.text = '<omitted: contacts list holds third-party synced contacts>'
  result.steps = scrub(result.steps)
  result.steps = JSON.parse(JSON.stringify(result.steps).replace(/0x[0-9a-fA-F]{40}/g, (a) => (a.toLowerCase() === CONTACT_ADDRESS.toLowerCase() ? a : '0x<other>')))
  result.summary = {
    reached_home: Boolean(result.onboarding && result.onboarding.reached_home),
    steps: result.steps.length,
    failed_loads: result.steps.reduce((a, s) => a + s.failed_loads.length, 0),
    chunk_load_errors: result.steps.reduce((a, s) => a + s.chunk_load_errors.length, 0),
    error_screens: result.steps.filter((s) => s.error_screen).map((s) => s.step),
    page_errors: result.steps.reduce((a, s) => a + s.page_errors.length, 0),
    contacts_pages: result.steps.filter((s) => s.contacts_page).map((s) => ({ step: s.step, visible: s.contacts_page.page_visible, initial: s.contacts_page.in_initial_scripts.length > 0, fetched: s.contacts_page.fetched_in_step })),
  }
  fs.writeFileSync(path.join(out, `${label}.json`), JSON.stringify(result, null, 2) + '\n')
  console.log(label, JSON.stringify(result.summary), result.harness_error || '')
})()
