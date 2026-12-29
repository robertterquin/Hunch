import { spawn } from 'node:child_process'
import { existsSync, mkdirSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'

const PORT = 4179
const BASE_URL = `http://127.0.0.1:${PORT}`
const SCREENSHOT_DIR = process.env.E2E_SCREENSHOT_DIR || ''

function findChromeBinary() {
  const candidates = [
    process.env.CHROME_PATH,
    '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
    '/Applications/Chromium.app/Contents/MacOS/Chromium',
    '/usr/bin/google-chrome',
    '/usr/bin/chromium',
    '/usr/bin/chromium-browser',
  ].filter(Boolean)
  const found = candidates.find((candidate) => existsSync(candidate))
  if (!found) throw new Error('Chrome/Chromium binary not found. Set CHROME_PATH to run E2E smoke checks.')
  return found
}

async function waitForHttp(url, timeoutMs = 15_000) {
  const deadline = Date.now() + timeoutMs
  while (Date.now() < deadline) {
    try {
      const response = await fetch(url)
      if (response.ok) return
    } catch {
      // Server not ready yet.
    }
    await new Promise((resolve) => setTimeout(resolve, 150))
  }
  throw new Error(`Timed out waiting for ${url}`)
}

function createCdpClient(wsUrl) {
  let nextId = 1
  const pending = new Map()
  const listeners = new Map()
  const ws = new WebSocket(wsUrl)

  const ready = new Promise((resolve, reject) => {
    ws.addEventListener('open', () => resolve())
    ws.addEventListener('error', (event) => reject(new Error(`CDP WebSocket error: ${String(event)}`)))
  })

  ws.addEventListener('message', (event) => {
    const payload = JSON.parse(String(event.data))
    if (payload.id && pending.has(payload.id)) {
      const { resolve, reject } = pending.get(payload.id)
      pending.delete(payload.id)
      if (payload.error) reject(new Error(payload.error.message || JSON.stringify(payload.error)))
      else resolve(payload.result)
      return
    }
    if (payload.method && listeners.has(payload.method)) {
      for (const handler of listeners.get(payload.method)) handler(payload.params)
    }
  })

  const send = async (method, params = {}) => {
    await ready
    const id = nextId++
    return new Promise((resolve, reject) => {
      pending.set(id, { resolve, reject })
      ws.send(JSON.stringify({ id, method, params }))
    })
  }

  const on = (method, handler) => {
    if (!listeners.has(method)) listeners.set(method, [])
    listeners.get(method).push(handler)
  }

  const close = () => {
    try { ws.close() } catch { /* ignore */ }
  }

  return { send, on, close }
}

function assert(condition, message) {
  if (!condition) throw new Error(`E2E assertion failed: ${message}`)
}

async function run() {
  const chromePath = findChromeBinary()
  const preview = spawn('npx', ['vite', 'preview', '--host', '127.0.0.1', '--port', String(PORT), '--strictPort'], {
    stdio: 'pipe',
  })
  const chrome = spawn(chromePath, [
    '--headless=new',
    '--disable-gpu',
    '--no-sandbox',
    '--remote-debugging-port=0',
    'about:blank',
  ], { stdio: ['ignore', 'pipe', 'pipe'] })

  let cdp = null
  try {
    const wsUrl = await new Promise((resolve, reject) => {
      const timeout = setTimeout(() => reject(new Error('Timed out waiting for Chrome DevTools endpoint')), 15_000)
      let stderr = ''
      chrome.stderr.on('data', (chunk) => {
        stderr += String(chunk)
        const match = stderr.match(/DevTools listening on (ws:\/\/[^\s]+)/)
        if (match) {
          clearTimeout(timeout)
          resolve(match[1])
        }
      })
      chrome.on('exit', (code) => {
        clearTimeout(timeout)
        reject(new Error(`Chrome exited early with code ${code}: ${stderr}`))
      })
    })

    await waitForHttp(`${BASE_URL}/analyze`)

    const browserWsUrl = new URL(wsUrl)
    const pagesResponse = await fetch(`http://127.0.0.1:${browserWsUrl.port}/json/list`)
    const targets = await pagesResponse.json()
    const pageTarget = targets.find((target) => target.type === 'page')
    assert(pageTarget?.webSocketDebuggerUrl, 'Could not find a Chrome page target')

    cdp = createCdpClient(pageTarget.webSocketDebuggerUrl)
    await cdp.send('Page.enable')
    await cdp.send('Runtime.enable')
    await cdp.send('DOM.enable')

    const runtimeErrors = []
    cdp.on('Runtime.exceptionThrown', (params) => {
      runtimeErrors.push(params.exceptionDetails?.text || 'Uncaught exception')
    })

    const evalJs = async (expression) => {
      const result = await cdp.send('Runtime.evaluate', {
        expression,
        awaitPromise: true,
        returnByValue: true,
      })
      if (result.exceptionDetails) {
        throw new Error(`Evaluation failed: ${result.exceptionDetails.text}`)
      }
      return result.result?.value
    }

    const waitFor = async (predicateExpr, description, timeoutMs = 6_000) => {
      const deadline = Date.now() + timeoutMs
      while (Date.now() < deadline) {
        const matched = await evalJs(predicateExpr)
        if (matched) return matched
        await new Promise((resolve) => setTimeout(resolve, 80))
      }
      throw new Error(`Timed out waiting for: ${description}`)
    }

    const goto = async (path) => {
      await cdp.send('Page.navigate', { url: `${BASE_URL}${path}` })
      await waitFor('document.readyState === "complete" && Boolean(document.querySelector("main"))', `page ${path} load`)
      await new Promise((resolve) => setTimeout(resolve, 260))
    }

    const setViewport = async (width, height, mobile = false) => {
      await cdp.send('Emulation.setDeviceMetricsOverride', {
        width,
        height,
        deviceScaleFactor: mobile ? 2 : 1,
        mobile,
      })
      await new Promise((resolve) => setTimeout(resolve, 120))
    }

    const saveShot = async (name) => {
      if (!SCREENSHOT_DIR) return
      mkdirSync(SCREENSHOT_DIR, { recursive: true })
      const { data } = await cdp.send('Page.captureScreenshot', { format: 'png' })
      writeFileSync(join(SCREENSHOT_DIR, `${name}.png`), Buffer.from(data, 'base64'))
    }

    // 1. Desktop Analyze flow: initial above-the-fold -> sample -> analyze -> inline highlights + provenance + full-row checklist -> local save
    await setViewport(1280, 900, false)
    await goto('/analyze')
    assert(await evalJs('document.title') === 'Analyze — Hunch', 'Analyze page title')
    assert(await evalJs(`document.querySelector('.account-link')?.textContent?.trim() === 'Local session' && document.querySelector('.account-link')?.getAttribute('href') === '/settings'`), 'topbar should link to Local session (/settings) when Supabase is unconfigured')
    await saveShot('desktop-analyze-initial')

    const desktopAboveFold = await evalJs(`(() => {
      const textarea = document.getElementById('listing')?.getBoundingClientRect();
      const submit = document.querySelector('button[type="submit"]')?.getBoundingClientRect();
      return {
        textareaVisible: Boolean(textarea && textarea.top >= 0 && textarea.bottom <= 900),
        submitVisible: Boolean(submit && submit.top >= 0 && submit.bottom <= 900),
      };
    })()`)
    assert(desktopAboveFold.textareaVisible && desktopAboveFold.submitVisible, 'Analyze textarea and submit CTA must fit above the 900px desktop fold')

    await evalJs(`Array.from(document.querySelectorAll('button')).find((b) => b.textContent?.includes('Try a sample'))?.click()`)
    const sampleMenuCount = await waitFor(`document.querySelectorAll('#sample-picker-menu [role="menuitem"]').length === 3 ? 3 : 0`, '3-tier sample picker opened')
    assert(sampleMenuCount === 3, 'Try a sample must display High-risk, Caution, and Low-risk presets')
    await saveShot('phase4-sample-menu')
    await evalJs(`document.querySelector('#sample-picker-menu [role="menuitem"]')?.click()`)
    const sampleState = await waitFor(`(() => {
      const select = document.getElementById('source');
      const textarea = document.getElementById('listing');
      if (!select || !textarea || textarea.value.length < 40) return null;
      return { value: select.value, hasMatchingOption: Array.from(select.options).some((o) => o.value === select.value) };
    })()`, 'sample listing populated')
    assert(sampleState.hasMatchingOption, `sample sourceType "${sampleState.value}" must match a dropdown option`)

    await evalJs(`document.querySelector('button[type="submit"]')?.click()`)
    const reportState = await waitFor(`(() => {
      const panel = document.getElementById('analysis-result');
      if (!panel) return null;
      return {
        hasUncertainty: Boolean(panel.querySelector('.report-uncertainty')?.textContent?.trim()),
        hasProvenance: Boolean(panel.querySelector('.provenance-note')?.textContent?.trim()),
        hasVerdictRiskPill: Boolean(panel.querySelector('.risk-pill-high-risk')?.textContent?.includes('High risk')),
        hasHighRiskGuidance: Boolean(panel.querySelector('.report-guidance-high-risk')),
        highlightCount: panel.querySelectorAll('.evidence-mark').length,
        flagCount: panel.querySelectorAll('.flag-card').length,
        hasCopyBrief: Array.from(panel.querySelectorAll('button')).some((b) => b.textContent?.includes('Copy brief')),
        hasEditRecheck: Array.from(panel.querySelectorAll('button')).some((b) => b.textContent?.includes('Edit & re-check')),
        hasVerifyMessage: Boolean(panel.querySelector('.verify-message-details')),
      };
    })()`, 'analysis report rendered')
    assert(reportState.hasUncertainty, 'report should display uncertainty copy')
    assert(reportState.hasProvenance, 'report should display calm provenance note')
    assert(reportState.hasVerdictRiskPill, 'High risk verdict should carry the high-risk pill')
    assert(reportState.hasHighRiskGuidance, 'High risk report should use crimson high-risk guidance styling')
    assert(reportState.highlightCount >= 3, `expected at least 3 inline evidence highlights, got ${reportState.highlightCount}`)
    assert(reportState.flagCount >= 4, `expected at least 4 warning flags, got ${reportState.flagCount}`)
    assert(reportState.hasCopyBrief, 'report header should include Copy brief action')
    assert(reportState.hasEditRecheck, 'report header should include Edit & re-check action')
    assert(reportState.hasVerifyMessage, 'report should include tailored verification message drawer')

    // Expand verification message generator, check default coordinator draft & switch to recruiter draft
    await evalJs(`document.querySelector('#analysis-result .verify-message-details summary')?.click()`)
    const coordinatorDraft = await waitFor(`document.querySelector('#analysis-result .verify-message-preview')?.textContent`, 'coordinator draft rendered')
    assert(coordinatorDraft.includes("Hello Ma'am/Sir") && coordinatorDraft.includes('High risk'), 'high-risk report should default verification message to OJT coordinator')
    await evalJs(`Array.from(document.querySelectorAll('#analysis-result .audience-tab')).find((b) => b.textContent?.includes('To recruiter'))?.click()`)
    const recruiterDraft = await waitFor(`(() => {
      const text = document.querySelector('#analysis-result .verify-message-preview')?.textContent || '';
      return text.includes("school's OJT clearance") ? text : null;
    })()`, 'recruiter draft rendered')
    assert(recruiterDraft.includes('no payment or deposit') && recruiterDraft.includes('government IDs'), 'recruiter verification draft must prioritize payment and ID questions')
    await evalJs(`document.querySelector('#analysis-result .verify-message-details')?.scrollIntoView({ behavior: 'instant', block: 'center' })`)
    await new Promise((resolve) => setTimeout(resolve, 120))
    await saveShot('phase4-verify-message')

    // Click an inline evidence highlight and verify it expands the matching flag card
    await evalJs(`document.querySelector('#analysis-result .evidence-mark')?.click()`)
    const expandedAfterHighlight = await waitFor(`Boolean(document.querySelector('#analysis-result .flag-card.is-expanded .flag-detail'))`, 'clicking inline highlight expands matching warning card')
    assert(Boolean(expandedAfterHighlight), 'clicking an inline evidence highlight must expand its warning card')

    await evalJs(`document.getElementById('analysis-result')?.scrollIntoView({ behavior: 'instant', block: 'start' })`)
    await new Promise((resolve) => setTimeout(resolve, 120))
    await saveShot('desktop-analyze-result')

    // Toggle full-row report checklist button (>=44px height) and verify aria-pressed
    const checklistMetrics = await evalJs(`(() => {
      const btn = document.querySelector('#analysis-result .checklist-row-btn');
      if (!btn) return null;
      const rect = btn.getBoundingClientRect();
      btn.click();
      return { height: rect.height };
    })()`)
    assert(checklistMetrics && checklistMetrics.height >= 44, `report checklist row must be >=44px tall, got ${checklistMetrics?.height}`)
    assert(await evalJs(`document.querySelector('#analysis-result .checklist-row-btn')?.getAttribute('aria-pressed') === 'true'`), 'report checklist button should set aria-pressed="true"')

    // Save locally (must NOT redirect to /auth/sign-in)
    await evalJs(`Array.from(document.querySelectorAll('#analysis-result button')).find((b) => b.textContent?.includes('Save report'))?.click()`)
    await waitFor(`Array.from(document.querySelectorAll('#analysis-result button')).some((b) => b.textContent?.includes('Report saved') && b.disabled)`, 'local save confirmation')
    assert(await evalJs('window.location.pathname') === '/analyze', 'local save should stay on /analyze')

    // Clear confirmation dialog should safely focus Cancel for destructive actions
    await evalJs(`Array.from(document.querySelectorAll('button')).find((b) => b.textContent?.trim() === 'Clear')?.click()`)
    const focusedCancel = await waitFor(`document.querySelector('[role="dialog"]') && document.activeElement?.textContent?.trim() === 'Cancel'`, 'destructive ConfirmDialog focuses Cancel')
    assert(Boolean(focusedCancel), 'destructive ConfirmDialog must focus Cancel by default')
    await evalJs(`document.activeElement?.click()`)

    // Public link mode: allow schemeless netflix.com, flag schemeless x.com
    await evalJs(`Array.from(document.querySelectorAll('.input-mode-toggle button')).find((b) => b.textContent?.includes('Public link'))?.click()`)
    await waitFor(`Boolean(document.getElementById('public-link'))`, 'public link input visible')
    assert(await evalJs(`document.querySelector('.input-mode-toggle button.is-active')?.getAttribute('aria-pressed') === 'true'`), 'input mode toggle should set aria-pressed')

    await evalJs(`(() => {
      const input = document.getElementById('public-link');
      const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set;
      setter.call(input, 'jobs.netflix.com/ojt');
      input.dispatchEvent(new Event('input', { bubbles: true }));
    })()`)
    assert(await evalJs(`!document.querySelector('.social-link-banner') && !document.querySelector('button[type="submit"]').disabled`), 'schemeless jobs.netflix.com must not be blocked as X / Twitter')

    await evalJs(`(() => {
      const input = document.getElementById('public-link');
      const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set;
      setter.call(input, 'x.com/recruiter/status/123');
      input.dispatchEvent(new Event('input', { bubbles: true }));
    })()`)
    await waitFor(`document.querySelector('.social-link-banner')?.textContent?.includes('X / Twitter')`, 'X / Twitter banner shown')

    // Verify Analyze draft text survives reload via sessionStorage
    assert(await evalJs(`Boolean(sessionStorage.getItem('hunch.analyze-draft')?.includes('URGENT'))`), 'Analyze draft text should persist in sessionStorage')

    // 2. Saved localStorage persistence, filters drawer, 4-report compare cap, Detail -> Compare -> Delete persists across reload
    await goto('/saved')
    assert(await evalJs('document.title') === 'Saved — Hunch', 'Saved page title')
    assert(await evalJs(`document.querySelectorAll('.saved-report-row').length === 3`), 'Saved report from /analyze must persist in localStorage across navigation (expected 3 rows)')
    const compareDisabledAttrs = await evalJs(`(() => {
      const link = document.querySelector('.compare-rail a.button-primary');
      return { ariaDisabled: link?.getAttribute('aria-disabled'), tabIndex: link?.getAttribute('tabindex') };
    })()`)
    assert(compareDisabledAttrs.ariaDisabled === 'true' && compareDisabledAttrs.tabIndex === '-1', 'disabled Compare link must be unfocusable via keyboard')

    const savedRowMetrics = await evalJs(`(() => {
      const row = document.querySelector('.saved-report-row');
      const selectBtn = row?.querySelector('.select-report')?.getBoundingClientRect();
      const linkCount = row?.querySelectorAll('a').length ?? 0;
      const filterExpanded = document.querySelector('.filter-toggle-btn')?.getAttribute('aria-expanded');
      return {
        selectWidth: selectBtn?.width ?? 0,
        selectHeight: selectBtn?.height ?? 0,
        linkCount,
        filterExpanded,
      };
    })()`)
    assert(savedRowMetrics.selectWidth >= 44 && savedRowMetrics.selectHeight >= 44, `Saved compare checkbox hit target must be >=44x44px, got ${savedRowMetrics.selectWidth}x${savedRowMetrics.selectHeight}`)
    assert(savedRowMetrics.linkCount === 1, `Saved row should expose a single link, got ${savedRowMetrics.linkCount}`)
    assert(savedRowMetrics.filterExpanded === 'false', 'Saved filters drawer should start collapsed')

    // Open filters drawer, apply risk filter, verify active filter chip, then clear
    await evalJs(`document.querySelector('.filter-toggle-btn')?.click()`)
    await waitFor(`Boolean(document.getElementById('saved-filters-drawer'))`, 'saved filters drawer opened')
    await evalJs(`(() => {
      const sel = document.getElementById('filter-risk');
      sel.value = 'high-risk';
      sel.dispatchEvent(new Event('change', { bubbles: true }));
    })()`)
    await waitFor(`document.querySelector('.active-filter-chips')?.textContent?.includes('Risk: High risk')`, 'active filter chip rendered')
    await evalJs(`document.querySelector('.filter-chip-clear')?.click()`)
    await waitFor(`!document.querySelector('.active-filter-chips')`, 'filters cleared')
    await evalJs(`document.querySelector('.filter-toggle-btn')?.click()`)
    await waitFor(`!document.getElementById('saved-filters-drawer')`, 'saved filters drawer closed')
    await saveShot('desktop-saved')

    await evalJs(`document.querySelector('.saved-report-main')?.click()`)
    await waitFor(`window.location.pathname.startsWith('/saved/') && Boolean(document.querySelector('.detail-actions'))`, 'navigated to saved report detail')
    assert(await evalJs(`Boolean(document.querySelector('.breadcrumb a[href="/saved"]')) && Boolean(document.querySelector('.button-danger-outline'))`), 'Saved detail should render clickable Saved breadcrumb and danger-outline Delete button')

    await evalJs(`Array.from(document.querySelectorAll('a')).find((a) => a.textContent?.includes('Compare reports'))?.click()`)
    await waitFor(`window.location.pathname === '/compare' && Boolean(document.querySelector('.comparison-grid'))`, 'single-ID Compare link pairs two reports and renders comparison grid')
    assert(await evalJs(`!document.getElementById('compare-picker-list') && document.querySelector('.compare-selector-bar button')?.getAttribute('aria-expanded') === 'false'`), 'Compare picker should auto-collapse when 2+ reports are already selected')

    // Verify contextual score notes (Northstar +10 Personal email) & baseline clean note (Brightline)
    await goto('/compare?ids=saved-northstar,saved-brightline')
    await waitFor(`Boolean(document.querySelector('.comparison-grid'))`, 'Northstar + Brightline comparison rendered')
    const compareNotes = await evalJs(`document.querySelector('.comparison-grid')?.textContent || ''`)
    assert(compareNotes.includes('Personal email') && compareNotes.includes('baseline +8'), 'Compare view should explain non-flag score points (Personal email) and clean baseline (+8)')
    await saveShot('desktop-compare')

    await goto('/saved/saved-brightline')
    const savedDetailState = await evalJs(`(() => ({
      hasListingText: Boolean(document.querySelector('.annotated-listing-body')?.textContent?.includes('Brightline Digital Services')),
      hasPositiveSignals: document.querySelectorAll('.positive-signal-list li').length >= 3,
    }))()`)
    assert(savedDetailState.hasListingText && savedDetailState.hasPositiveSignals, 'Saved low-risk report should display submitted listing text and positive verification signals')
    await saveShot('desktop-saved-low-risk')

    // Verify Edit & re-check from Saved Detail loads the saved listing straight into Analyze
    await evalJs(`Array.from(document.querySelectorAll('button')).find((b) => b.textContent?.includes('Edit & re-check'))?.click()`)
    const loadedForRecheck = await waitFor(`window.location.pathname === '/analyze' && document.getElementById('listing')?.value?.includes('Brightline Digital Services')`, 'Edit & re-check loaded saved report text into Analyze')
    assert(Boolean(loadedForRecheck), 'Edit & re-check from Saved Detail must populate Analyze textarea')

    await goto('/saved/saved-brightline')
    await evalJs(`Array.from(document.querySelectorAll('button')).find((b) => b.textContent?.includes('Delete report'))?.click()`)
    await waitFor(`Boolean(document.querySelector('[role="dialog"]'))`, 'delete confirm dialog')
    await evalJs(`document.querySelector('[role="dialog"] .button-danger')?.click()`)
    await waitFor(`window.location.pathname === '/saved'`, 'deleting a saved report redirects back to /saved')
    await goto('/saved')
    assert(await evalJs(`document.querySelectorAll('.saved-report-row').length === 2 && !document.body.textContent?.includes('Brightline Digital Services')`), 'deleted saved report must remain deleted after reload')

    // Verify 4-report compare cap disables selecting a 5th report on /saved
    await evalJs(`(() => {
      const existing = JSON.parse(localStorage.getItem('hunch.local-saved-reports') || '[]');
      const base = existing[0];
      const extras = [1, 2, 3].map((n) => ({ ...base, id: 'cap-test-' + n, listingTitle: 'Extra Saved Listing ' + n }));
      localStorage.setItem('hunch.local-saved-reports', JSON.stringify([...existing, ...extras]));
    })()`)
    await goto('/saved')
    const capState = await evalJs(`(() => {
      const buttons = Array.from(document.querySelectorAll('.select-report'));
      buttons.slice(0, 4).forEach((btn) => btn.click());
      return buttons.length;
    })()`)
    assert(capState >= 5, `expected at least 5 saved rows for compare-cap check, got ${capState}`)
    const fifthDisabled = await waitFor(`(() => {
      const buttons = Array.from(document.querySelectorAll('.select-report'));
      return buttons[4]?.disabled === true && document.querySelector('.selection-count')?.textContent?.includes('of 4 selected (max)');
    })()`, '5th compare checkbox disabled at 4-report limit')
    assert(Boolean(fifthDisabled), 'Saved page must enforce the 4-report compare cap')
    // Remove temporary compare-cap fixtures so Settings / mobile tests see normal saved state
    await evalJs(`(() => {
      const existing = JSON.parse(localStorage.getItem('hunch.local-saved-reports') || '[]');
      localStorage.setItem('hunch.local-saved-reports', JSON.stringify(existing.filter((r) => !String(r.id).startsWith('cap-test-'))));
    })()`)

    // 3. Guide severity groups & wording examples + Checklist full-row localStorage persistence + Settings local mode + 404 route
    await goto('/guide')
    const guideGroups = await evalJs(`({
      highCount: document.querySelectorAll('.guide-card-high').length,
      totalCount: document.querySelectorAll('.guide-card').length,
      hasHighHeading: Boolean(document.getElementById('guide-high-heading')),
      hasMediumHeading: Boolean(document.getElementById('guide-medium-heading')),
    })`)
    assert(guideGroups.hasHighHeading && guideGroups.hasMediumHeading && guideGroups.highCount === 2 && guideGroups.totalCount === 8, `Guide should group 2 high-priority and 6 caution cards, got ${JSON.stringify(guideGroups)}`)
    await saveShot('desktop-guide')

    await goto('/guide/payment-request')
    const guideDetail = await evalJs(`({
      hasBreadcrumb: Boolean(document.querySelector('.breadcrumb a[href="/guide"]')),
      exampleCount: document.querySelectorAll('.guide-example').length,
      hasFlaggedQuote: Boolean(document.querySelector('.guide-example-high blockquote')?.textContent?.trim()),
      hasSaferQuote: Boolean(document.querySelector('.guide-example-safe blockquote')?.textContent?.trim()),
      hasFalsePositive: Boolean(document.querySelector('.guide-detail')?.textContent?.includes('Context & false positives')),
    })`)
    assert(guideDetail.hasBreadcrumb && guideDetail.exampleCount === 2 && guideDetail.hasFlaggedQuote && guideDetail.hasSaferQuote && guideDetail.hasFalsePositive, `Guide detail must render breadcrumb, flagged + safer wording examples, and false-positive context (${JSON.stringify(guideDetail)})`)
    await saveShot('desktop-guide-detail')

    await goto('/guide/does-not-exist')
    assert(await evalJs(`document.body.textContent?.includes('Pattern not found')`), 'unknown guide pattern shows not found state')

    await goto('/checklist')
    assert(await evalJs(`Array.from(document.querySelectorAll('button')).find((b) => b.textContent?.includes('Reset checklist'))?.disabled === true`), 'Reset checklist disabled at 0/5')
    const generalChecklistMetrics = await evalJs(`(() => {
      const btn = document.querySelector('.checklist-panel .checklist-row-btn');
      if (!btn) return null;
      const rect = btn.getBoundingClientRect();
      btn.click();
      return { height: rect.height };
    })()`)
    assert(generalChecklistMetrics && generalChecklistMetrics.height >= 44, `General checklist row must be >=44px tall, got ${generalChecklistMetrics?.height}`)
    assert(await evalJs(`Array.from(document.querySelectorAll('button')).find((b) => b.textContent?.includes('Reset checklist'))?.disabled === false`), 'Reset checklist enabled after checking an item')
    assert(await evalJs(`JSON.parse(localStorage.getItem('hunch.general-checklist') || '[]').length === 1`), 'General checklist should persist in localStorage')
    await goto('/checklist')
    assert(await evalJs(`document.querySelector('.checklist-panel .checklist-row-btn')?.getAttribute('aria-pressed') === 'true'`), 'General checklist state should survive reload')
    await saveShot('desktop-checklist')

    await goto('/settings')
    const settingsState = await evalJs(`({
      hasLocalHeading: Boolean(document.querySelector('.settings-row h2')?.textContent?.includes('Local browser session')),
      hasNoAccountBadge: Boolean(document.querySelector('.settings-row .privacy-badge')?.textContent?.includes('No account needed')),
      hasDangerOutline: Boolean(document.querySelector('.settings-danger .button-danger-outline')),
    })`)
    assert(settingsState.hasLocalHeading && settingsState.hasNoAccountBadge && settingsState.hasDangerOutline, `Settings local-mode state invalid: ${JSON.stringify(settingsState)}`)
    await saveShot('desktop-settings')

    await goto('/this-route-does-not-exist')
    assert(await evalJs(`document.body.textContent?.includes('Page not found') && document.title === 'Page Not Found — Hunch'`), 'unknown route renders 404 NotFoundPage')

    // 4. Mobile viewports (390px and 320px): Settings + Account accessible, stacked Compare layout, sticky Saved compare bar, and zero horizontal overflow
    for (const [width, height, label] of [[390, 844, 'mobile-390'], [320, 568, 'mobile-320']]) {
      await setViewport(width, height, true)
      for (const route of ['/analyze', '/saved', '/compare', '/guide', '/guide/payment-request', '/checklist', '/settings', '/auth/sign-in']) {
        await goto(route)
        const layout = await evalJs(`(() => {
          const navLinks = Array.from(document.querySelectorAll('.mobile-nav a')).map((a) => a.getAttribute('href'));
          const accountRect = document.querySelector('.account-link')?.getBoundingClientRect();
          return {
            scrollWidth: document.documentElement.scrollWidth,
            clientWidth: document.documentElement.clientWidth,
            navLinks,
            accountVisible: Boolean(accountRect && accountRect.width > 0 && accountRect.height > 0),
          };
        })()`)
        assert(layout.scrollWidth <= layout.clientWidth, `${label} ${route} overflows horizontally (${layout.scrollWidth} > ${layout.clientWidth})`)
        assert(layout.navLinks.includes('/settings'), `${label} ${route} mobile nav must include /settings`)
        assert(layout.accountVisible, `${label} ${route} topbar account link must remain visible`)
      }
      if (label === 'mobile-390') {
        await goto('/analyze')
        const mobileTextareaVisible = await evalJs(`(() => {
          const textarea = document.getElementById('listing')?.getBoundingClientRect();
          const btnRow = document.querySelector('.analyzer-panel .button-row')?.getBoundingClientRect();
          if (!textarea || !btnRow) return null;
          return {
            textareaTop: textarea.top,
            textareaBottom: textarea.bottom,
            btnRowTop: btnRow.top,
            unobstructed: textarea.top >= 0 && textarea.bottom <= 844 && btnRow.top >= textarea.bottom,
          };
        })()`)
        assert(Boolean(mobileTextareaVisible?.unobstructed), `mobile /analyze textarea must be visible above the fold and unobstructed by button-row (${JSON.stringify(mobileTextareaVisible)})`)
        await saveShot('mobile-390-analyze')

        await goto('/saved')
        await evalJs(`document.querySelector('.select-report')?.click()`)
        await waitFor(`Boolean(document.querySelector('.mobile-compare-bar'))`, 'mobile sticky compare bar visible after selecting 1 report')
        await saveShot('mobile-390-saved')

        await goto('/compare')
        const mobileCompare = await evalJs(`(() => {
          const stack = document.querySelector('.comparison-mobile-stack');
          const desktop = document.querySelector('.comparison-desktop-wrap');
          return {
            stackDisplay: stack ? getComputedStyle(stack).display : 'none',
            desktopDisplay: desktop ? getComputedStyle(desktop).display : 'none',
          };
        })()`)
        assert(mobileCompare.stackDisplay !== 'none' && mobileCompare.desktopDisplay === 'none', `mobile /compare must render stacked layout instead of horizontal table (${JSON.stringify(mobileCompare)})`)
        await saveShot('mobile-390-compare')

        await goto('/guide')
        await saveShot('mobile-390-guide')

        await goto('/guide/payment-request')
        await saveShot('mobile-390-guide-detail')

        await goto('/checklist')
        await saveShot('mobile-390-checklist')

        await goto('/settings')
        await saveShot('mobile-390-settings')
      }
    }

    assert(runtimeErrors.length === 0, `Uncaught runtime errors: ${runtimeErrors.join('; ')}`)
    console.log('E2E smoke suite passed across desktop (1280px) and mobile (390px, 320px).')
  } finally {
    cdp?.close()
    chrome.kill('SIGTERM')
    preview.kill('SIGTERM')
  }
}

run().catch((error) => {
  console.error(error instanceof Error ? error.message : error)
  process.exit(1)
})
