import { Suspense, lazy, useEffect, useState } from 'react';
import { ErrorBoundary } from './components/ErrorBoundary';
import { PublicHub } from './components/PublicHub';
import { subscribeHubProfile, subscribeHubSites, subscribeHubSections, subscribeActiveSponsoredSites } from './lib/firebasePublic';
import {
  DEFAULT_PROFILE,
  type HubSite,
  type ProfileData,
  type SponsoredSite,
  type HubSections,
} from './types/hub';

const AdminPage = lazy(() => import('./components/AdminPage').then((module) => ({ default: module.AdminPage })));
const SiteDetailPage = lazy(() => import('./components/SiteDetailPage').then((module) => ({ default: module.SiteDetailPage })));
const SiteSubmissionPage = lazy(() => import('./components/SiteSubmissionPage').then((module) => ({ default: module.SiteSubmissionPage })));

function RouteLoading() {
  return (
    <main className="min-h-screen flex items-center justify-center bg-[#FAFAF8] dark:bg-[#121212] text-sm text-[#1F1F1F]/60 dark:text-[#E5E5E5]/60">
      Chargement…
    </main>
  );
}

type AppRoute =
  | { type: 'home' }
  | { type: 'admin' }
  | { type: 'submission'; initialTab: 'requests' | 'new' }
  | { type: 'site'; id: string };

function resolveRoute(): AppRoute {
  const rawHash = window.location.hash.replace(/^#/, '');
  const path =
    window.location.pathname === '/' && rawHash.startsWith('/')
      ? rawHash
      : window.location.pathname;

  if (path === '/mon-espace' || path.startsWith('/mon-espace/')) {
    return { type: 'submission', initialTab: 'requests' };
  }
  if (path === '/fais-connaitre-projet' || path.startsWith('/fais-connaitre-projet/')) {
    return { type: 'submission', initialTab: 'new' };
  }
  if (path === '/zack-gestion-prive' || path.startsWith('/zack-gestion-prive/')) {
    return { type: 'admin' };
  }
  const siteMatch = path.match(/^\/site\/([^/]+)\/?$/);
  if (siteMatch && siteMatch[1]) {
    try {
      return { type: 'site', id: decodeURIComponent(siteMatch[1]) };
    } catch {
      return { type: 'site', id: siteMatch[1] };
    }
  }
  return { type: 'home' };
}

function getInitialTheme(): 'light' | 'dark' {
  try {
    const saved = localStorage.getItem('zack-hub-theme');
    if (saved === 'dark' || saved === 'light') {
      return saved;
    }
  } catch {
    // ignore storage errors
  }
  // Sitocarré starts in dark mode unless the visitor has explicitly chosen a theme.
  return 'dark';
}

function AppContent() {
  const [route, setRoute] = useState<AppRoute>(resolveRoute);
  const [theme, setTheme] = useState<'light' | 'dark'>(getInitialTheme);
  const [profile, setProfile] = useState<ProfileData>(DEFAULT_PROFILE);
  const [profileLoading, setProfileLoading] = useState<boolean>(true);
  const [sites, setSites] = useState<HubSite[]>([]);
  const [sponsoredSites, setSponsoredSites] = useState<SponsoredSite[]>([]);
  const [hubSections, setHubSections] = useState<HubSections | null>(null);
  const [loading, setLoading] = useState<boolean>(true);

  useEffect(() => {
    const unsubProfile = subscribeHubProfile(
      (nextProfile) => {
        setProfile(nextProfile);
        setProfileLoading(false);
      },
      () => {
        setProfileLoading(false);
        setLoading(false);
      }
    );

    const unsubSections = subscribeHubSections(
      (nextSections) => setHubSections(nextSections),
      () => setHubSections(null)
    );

    const unsubSponsors = subscribeActiveSponsoredSites(
      (nextSponsors) => setSponsoredSites(nextSponsors),
      () => setSponsoredSites([])
    );

    const unsubSites = subscribeHubSites(
      (nextSites) => {
        setSites(nextSites);
        setLoading(false);
      },
      () => {
        setLoading(false);
      }
    );

    return () => {
      unsubProfile();
      unsubSites();
      unsubSponsors();
      unsubSections();
    };
  }, []);

  useEffect(() => {
    document.documentElement.classList.toggle('dark', theme === 'dark');
    try {
      localStorage.setItem('zack-hub-theme', theme);
    } catch {
      // ignore storage errors
    }
  }, [theme]);

  useEffect(() => {
    const previousRestoration = window.history.scrollRestoration;
    window.history.scrollRestoration = 'manual';
    const onRouteChange = () => {
      const nextRoute = resolveRoute();
      setRoute(nextRoute);
      if (nextRoute.type === 'home') {
        let savedScroll = 0;
        try {
          savedScroll = Number(sessionStorage.getItem('sitocarre-home-scroll') || 0);
        } catch {
          // Ignore unavailable session storage.
        }
        window.requestAnimationFrame(() => {
          window.requestAnimationFrame(() => window.scrollTo(0, savedScroll));
        });
      }
    };
    window.addEventListener('popstate', onRouteChange);
    window.addEventListener('hashchange', onRouteChange);
    return () => {
      window.history.scrollRestoration = previousRestoration;
      window.removeEventListener('popstate', onRouteChange);
      window.removeEventListener('hashchange', onRouteChange);
    };
  }, []);

  const navigateToPath = (nextPath: string) => {
    const openingSite = /^\/site\//.test(nextPath);
    if (openingSite) {
      try {
        sessionStorage.setItem('sitocarre-home-scroll', String(window.scrollY));
      } catch {
        // Ignore unavailable session storage.
      }
    }
    if (window.location.pathname !== nextPath) {
      window.history.pushState(openingSite ? { sitocarreFromHome: true } : {}, '', nextPath);
    }
    setRoute(resolveRoute());
    window.scrollTo({ top: 0, behavior: 'auto' });
  };

  const returnToPreviousPage = () => {
    if (window.history.state?.sitocarreFromHome) {
      window.history.back();
      return;
    }
    navigateToPath('/');
  };

  const toggleTheme = () => {
    setTheme((prev) => (prev === 'dark' ? 'light' : 'dark'));
  };

  if (route.type === 'admin') {
    return (
      <Suspense fallback={<RouteLoading />}>
        <AdminPage
          initialProfile={profile}
          initialSites={sites}
          theme={theme}
          onToggleTheme={toggleTheme}
          onNavigateHome={() => navigateToPath('/')}
        />
      </Suspense>
    );
  }

  if (route.type === 'submission') {
    return (
      <Suspense fallback={<RouteLoading />}>
        <SiteSubmissionPage initialTab={route.initialTab} onNavigateHome={() => navigateToPath('/')} />
      </Suspense>
    );
  }

  if (route.type === 'site') {
    return (
      <Suspense fallback={<RouteLoading />}>
        <SiteDetailPage
          siteId={route.id}
          fallbackSite={sites.find((s) => s.id === route.id) || null}
          theme={theme}
          onToggleTheme={toggleTheme}
          onNavigateHome={returnToPreviousPage}
        />
      </Suspense>
    );
  }

  return (
    <PublicHub
      profile={profile}
      profileLoading={profileLoading}
      sites={sites}
      sponsoredSites={sponsoredSites}
      sections={hubSections}
      loading={loading}
      theme={theme}
      onToggleTheme={toggleTheme}
      onNavigateAdmin={() => navigateToPath('/zack-gestion-prive')}
      onNavigateSubmission={() => navigateToPath('/fais-connaitre-projet')}
      onNavigateClientSpace={() => navigateToPath('/mon-espace')}
      onNavigateSite={(id) => navigateToPath(`/site/${encodeURIComponent(id)}`)}
    />
  );
}

export default function App() {
  return (
    <ErrorBoundary>
      <AppContent />
    </ErrorBoundary>
  );
}
