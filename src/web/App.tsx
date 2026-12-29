import { lazy, Suspense, useEffect, useRef, useState, type ReactNode } from 'react'
import { flushSync } from 'react-dom'
import { lazyPage } from './lib/lazyPage'
import AppShell, { type AppPage } from './components/AppShell'
import InboxPage from './pages/InboxPage'
// Pages load on first visit so the first paint doesn't download every page; the Dashboard stays in the main bundle.
const StarterPage = lazyPage(() => import('./pages/StarterPage'))
const ReplyParkingLotPage = lazyPage(() => import('./pages/ReplyParkingLotPage'))
const ConnectionsPage = lazyPage(() => import('./pages/ConnectionsPage'))
const CharactersPage = lazyPage(() => import('./pages/CharactersPage'))
const SettingsPage = lazyPage(() => import('./pages/SettingsPage'))
const WritingToolsPage = lazyPage(() => import('./pages/WritingToolsPage'))
const TumblrActivityPage = lazyPage(() => import('./pages/TumblrActivityPage'))
const CharacterPlannerPage = lazyPage(() => import('./pages/CharacterPlannerPage'))
const CharacterShortcutPage = lazyPage(() => import('./pages/CharacterShortcutPage'))
const CharacterProfilePage = lazyPage(() => import('./pages/CharacterProfilePage'))
const SupportPage = lazyPage(() => import('./pages/SupportPage'))
const LegalPage = lazy(async () => ({ default: (await import('./pages/LegalPage')).LegalPage }))
const RoadmapPage = lazyPage(() => import('./pages/RoadmapPage'))
const WritingSprintsPage = lazyPage(() => import('./pages/WritingSprintsPage'))
const ThreadTitlesPage = lazyPage(() => import('./pages/ThreadTitlesPage'))
const FocusPage = lazyPage(() => import('./pages/FocusPage'))
const CharacterProfileStudioPage = lazyPage(() => import('./pages/CharacterProfileStudioPage'))
const MiniSitePage = lazyPage(() => import('./pages/MiniSitePage'))
const WritePage = lazyPage(() => import('./pages/WritePage'))
const WritingGoalsPage = lazyPage(() => import('./pages/WritingGoalsPage'))
const PartnerPage = lazyPage(() => import('./pages/PartnerPage'))
const ReadThreadPage = lazyPage(() => import('./pages/ReadThreadPage'))

const LEGAL_ROUTES = ['terms', 'privacy', 'cookies'] as const
type LegalRoute = (typeof LEGAL_ROUTES)[number]
function legalRouteFor(route: string): LegalRoute | null {
  return (LEGAL_ROUTES as readonly string[]).includes(route) ? (route as LegalRoute) : null
}

// Every app route lives here: the page highlighted in the nav, and what to render.
// Parameterised routes (`starter/<id>`) are keyed so changing the id remounts the page.
const PAGES: Partial<Record<AppPage, () => ReactNode>> = {
  'parking-lot': () => <ReplyParkingLotPage />,
  connections: () => <ConnectionsPage />,
  characters: () => <CharactersPage />,
  planner: () => <CharacterPlannerPage />,
  tools: () => <WritingToolsPage />,
  activity: () => <TumblrActivityPage />,
  support: () => <SupportPage />,
  roadmap: () => <RoadmapPage />,
  settings: () => <SettingsPage />,
  goals: () => <WritingGoalsPage />,
  'thread-titles': () => <ThreadTitlesPage />,
}

// Shown while a page's code chunk downloads; before, the main area sat blank.
const pageLoading = <div className="skeletons" role="status" aria-label="Loading page"><div className="skeleton-row"><div className="skeleton-line skeleton-line-avatar" /><div className="skeleton-lines"><div className="skeleton-line" /><div className="skeleton-line skeleton-line-short" /></div></div></div>

function routeFor(hash: string): { page: AppPage; render: () => ReactNode } {
  const [path, query = ''] = hash.split('?')
  const param = (prefix: string) => path.startsWith(prefix) ? path.slice(prefix.length) : null
  const shortcutId = param('character-shortcut/'), studioId = param('character-profile/'), profileId = param('character/'), starterId = param('starter/'), writeId = param('write/'), partnerId = param('partner/'), readId = param('read/'), siteId = param('mini-site/')
  const sprintRoomId = param('sprint-room/')
  const queryParams = new URLSearchParams(query)
  if (sprintRoomId !== null) return { page: 'tools', render: () => <WritingSprintsPage roomId={sprintRoomId} inviteToken={queryParams.get('invite') ?? ''} /> }
  if (path === 'tools/focus') return { page: 'tools', render: () => <FocusPage /> }
  if (path === 'tools/sprints') return { page: 'tools', render: () => <WritingSprintsPage /> }
  if (studioId !== null) return { page: 'characters', render: () => <CharacterProfileStudioPage key={studioId} id={studioId} /> }
  if (siteId !== null) return { page: 'mini-site', render: () => <MiniSitePage key={siteId} id={siteId} /> }
  if (shortcutId !== null) return { page: 'dashboard', render: () => <CharacterShortcutPage key={shortcutId} id={shortcutId} /> }
  if (profileId !== null) return { page: 'characters', render: () => <CharacterProfilePage key={profileId} id={profileId} /> }
  if (starterId !== null) return { page: 'starter', render: () => <StarterPage key={starterId} id={starterId} /> }
  if (writeId !== null) return { page: 'write', render: () => <WritePage key={writeId} id={writeId} /> }
  if (readId !== null) return { page: 'read', render: () => <ReadThreadPage key={readId} id={readId} /> }
  if (partnerId !== null) return { page: 'partner', render: () => <PartnerPage key={partnerId} id={partnerId} /> }
  const page = path as AppPage
  const render = PAGES[page]
  // Keyed by the query so a new #dashboard?… link re-reads its filters instead of keeping the old view.
  // Unknown routes (including '', 'dashboard', the old 'inbox', and in-page anchors such as 'quick-add') show the Dashboard.
  return render ? { page, render } : { page: 'dashboard', render: () => <InboxPage key={query} /> }
}

export default function App() {
  const [route, setRoute] = useState(() => window.location.hash.slice(1))
  const lastRoute = useRef(route)
  useEffect(() => {
    const navigate = () => {
      const next = window.location.hash.slice(1)
      // View Transitions API: supported browsers crossfade app page swaps. Legal routes are full-page
      // documents, not app navigation, so skip the crossfade (it would keep the old page visible over
      // the legal doc).
      const previous = lastRoute.current
      lastRoute.current = next
      if (legalRouteFor(next)) { setRoute(next); return }
      // #quick-add only opens the Add a thread dialog over the Dashboard; the page itself doesn't change.
      const inPage = (route: string) => route === 'quick-add'
      if (inPage(next) || inPage(previous)) { setRoute(next); return }
      if (!document.startViewTransition) { setRoute(next); return }
      // A newer navigation skips the running transition; that rejection is expected, so it must not reach the
      // unhandledrejection error beacon in main.tsx.
      const transition = document.startViewTransition(() => flushSync(() => setRoute(next)))
      transition.ready.catch(() => undefined); transition.finished.catch(() => undefined); transition.updateCallbackDone.catch(() => undefined)
    }
    window.addEventListener('hashchange', navigate)
    return () => window.removeEventListener('hashchange', navigate)
  }, [])

  // Legal routes are full-page documents, not app navigation: render them standalone, outside AppShell.
  const legalRoute = legalRouteFor(route)
  if (legalRoute) return <Suspense fallback={pageLoading}><LegalPage doc={legalRoute} /></Suspense>
  const { page, render } = routeFor(route)
  return <AppShell page={page}><Suspense fallback={pageLoading}>{render()}</Suspense></AppShell>
}
