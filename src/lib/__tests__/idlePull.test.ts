import { describe, it, expect, afterEach } from 'vitest'
import { idlePullMs, IDLE_PULL_KEY, IDLE_PULL_MS } from '@/features/worlds/useAutoFolderSync'

/** How often an open page looks for a newer copy on its own. */
describe('the idle look’s interval', () => {
  const driven = (on: boolean) => Object.defineProperty(navigator, 'webdriver', { value: on, configurable: true })
  afterEach(() => { localStorage.removeItem(IDLE_PULL_KEY); driven(false) })

  it('looks every IDLE_PULL_MS in a browser nobody drives', () => {
    driven(false)
    expect(IDLE_PULL_MS).toBe(20_000)
    expect(idlePullMs()).toBe(IDLE_PULL_MS)
  })

  it('is off under a driven browser, where each spec takes its looks itself, unless the spec sets its own', () => {
    driven(true)
    expect(idlePullMs()).toBe(0)
    localStorage.setItem(IDLE_PULL_KEY, '1500')
    expect(idlePullMs()).toBe(1500)
    localStorage.setItem(IDLE_PULL_KEY, '0')
    expect(idlePullMs()).toBe(0)
    localStorage.setItem(IDLE_PULL_KEY, 'soon')
    expect(idlePullMs()).toBe(0)
  })
})
