import { useEffect, useState } from 'react';
import { AdminPage } from './components/AdminPage';
import { ErrorBoundary } from './components/ErrorBoundary';
import { PublicHub } from './components/PublicHub';
import { SiteDetailPage } from './components/SiteDetailPage';
import { subscribeHubProfile, subscribeHubSites, subscribeActiveSponsoredSites } from './lib/firebase';
import {
  DEFAULT_PROFILE,
  type HubSite,
  type ProfileData,
  type SponsoredSite,
} from './types/hub';

type AppRoute =
  | { type: 'home' }
  | { type: 'admin' }
  | { type: 'site'; id: string };

function resolveRoute(): AppRoute {
  const rawHash = window.location.hash.replace(/^#/, '');
  const path =
    window.location.pathname === '/' && rawHash.startsWith('/')
      ? rawHash
      : window.location.pathname;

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
    if (
      window.matchMedia &&
      window.matchMedia('(prefers-color-scheme: dark)').matches
    ) {
      return 'dark';
    }
  } catch {
    // ignore storage errors
  }
  return 'light';
}

function AppContent() {
  const [route, setRoute] = useState<AppRoute>(resolveRoute);
  const [theme, setTheme] = useState<'light' | 'dark'>(getInitialTheme);
  const [profile, setProfile] = useState<ProfileData>(DEFAULT_PROFILE);
  const [profileLoading, setProfileLoading] = useState<boolean>(true);
  const [sites, setSites] = useState<HubSite[]>([]);
  const [sponsoredSites, setSponsoredSites] = useState<SponsoredSite[]>([]);
  const [loading, setLoading] = useState<boolean>(false);

  useEffect(() => {
    const unsubProfile = subscribeHubProfile(
      (nextProfile) => {
        setProfile(nextProfile);
        setProfileLoading(false);
        setLoading(false);
      },
      () => {
        setProfileLoading(false);
        setLoading(false);
      }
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
    const onRouteChange = () => {
      setRoute(resolveRoute());
    };
    window.addEventListener('popstate', onRouteChange);
    window.addEventListener('hashchange', onRouteChange);
    return () => {
      window.removeEventListener('popstate', onRouteChange);
      window.removeEventListener('hashchange', onRouteChange);
    };
  }, []);

  const navigateToPath = (nextPath: string) => {
    if (window.location.pathname !== nextPath) {
      window.history.pushState({}, '', nextPath);
    }
    setRoute(resolveRoute());
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const toggleTheme = () => {
    setTheme((prev) => (prev === 'dark' ? 'light' : 'dark'));
  };

  if (route.type === 'admin') {
    return (
      <AdminPage
        initialProfile={profile}
        initialSites={sites}
        theme={theme}
        onToggleTheme={toggleTheme}
        onNavigateHome={() => navigateToPath('/')}
      />
    );
  }

  if (route.type === 'site') {
    return (
      <SiteDetailPage
        siteId={route.id}
        fallbackSite={sites.find((s) => s.id === route.id) || null}
        theme={theme}
        onToggleTheme={toggleTheme}
        onNavigateHome={() => navigateToPath('/')}
      />
    );
  }

  return (
    <PublicHub
      profile={profile}
      profileLoading={profileLoading}
      sites={sites}
      sponsoredSites={sponsoredSites}
      loading={loading}
      theme={theme}
      onToggleTheme={toggleTheme}
      onNavigateAdmin={() => navigateToPath('/zack-gestion-prive')}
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
