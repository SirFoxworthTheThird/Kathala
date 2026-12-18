import { Link } from 'react-router-dom'
import { ChevronLeft } from 'lucide-react'
import { APP_THEMES } from '@/lib/themes'
import { useAppStore, type AppTheme } from '@/store'
import { spellingBridge } from '@/lib/desktopSpelling'
import { scopeOf } from '@/lib/settingsGroups'
import { Label } from '@/components/ui/label'
import { SettingsSection, SettingsFoldProvider } from './SettingsSection'
import { SpellingLanguagesChooser } from './SpellingLanguages'
import { AccountsSection } from './AccountsSection'

/*
  App settings (docs/records/settings-plan.md, D-2): what is every book's on
  this device rather than one book's — the cloud accounts (D-7), the app
  theme, the spelling languages. Reached from a book's settings, as its
  last page, and from the world list, where there is no book (`AppSettingsScreen`).
*/

/** The theme Kathala itself wears: on the world list, and in every book set to inherit it. */
export function AppThemeSection() {
  const appTheme = useAppStore((s) => s.theme)
  const setAppTheme = useAppStore((s) => s.setTheme)
  return (
    <SettingsSection id="settings-app-theme" label="App theme"
      blurb={<>Used on the world list, and by every book whose own theme is <em>Inherit app theme</em>.</>}
    >
      {/*
        SET-1: the app theme is real and load-bearing — it is what the world list
        uses, and what every book set to inherit resolves to — but its only
        control was once exported and never rendered. It is here, and only here.
      */}
      <div className="flex flex-wrap items-center gap-3">
        <Label htmlFor="app-theme" className="text-sm">App theme</Label>
        <select
          id="app-theme"
          value={appTheme}
          onChange={(e) => setAppTheme(e.target.value as AppTheme)}
          className="h-8 rounded-md border border-[hsl(var(--input))] bg-[hsl(var(--background))] px-2 text-xs text-[hsl(var(--foreground))] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[hsl(var(--ring))]"
        >
          {APP_THEMES.map((t) => (
            <option key={t.id} value={t.id}>{t.icon} {t.label}</option>
          ))}
        </select>
      </div>
    </SettingsSection>
  )
}

/** The desktop app's spell checker's languages (issue #705); nothing in a browser, which cannot change its dictionary. */
export function SpellingSection() {
  if (!spellingBridge()) return null
  return (
    <SettingsSection id="settings-spelling" label="Spelling on this device"
      blurb={<>The desktop app’s spell checker: which languages it checks. Kept on this computer, for every book. A book’s own names are known to it while the book is open.</>}
    >
      <SpellingLanguagesChooser />
    </SettingsSection>
  )
}

/** App settings from the world list, where there is no book to frame it. */
export function AppSettingsScreen() {
  return (
    <SettingsFoldProvider>
      <main className="min-h-[100dvh] bg-[hsl(var(--background))] p-4 sm:p-6">
        <div className="mx-auto max-w-2xl">
          <Link
            to="/"
            className="-ml-1 mb-3 inline-flex min-h-11 items-center gap-1 rounded-md px-1 text-sm text-[hsl(var(--muted-foreground))] hover:text-[hsl(var(--foreground))] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[hsl(var(--ring))]"
          >
            <ChevronLeft className="h-4 w-4" aria-hidden="true" />
            All worlds
          </Link>
          <h1 className="text-xl font-semibold text-[hsl(var(--foreground))]">App settings</h1>
          <p className="mt-1 text-sm text-[hsl(var(--muted-foreground))]">{scopeOf('app', false)}</p>
          <div className="mt-6 space-y-10">
            <AccountsSection />
            <AppThemeSection />
            <SpellingSection />
          </div>
        </div>
      </main>
    </SettingsFoldProvider>
  )
}

export default AppSettingsScreen
