import { useEffect, useMemo, useState, type ReactElement } from 'react';
import {
  ArrowRight,
  Check,
  Facebook,
  Link2,
  Send,
  Copy,
  Github,
  Instagram,
  Lock,
  Mail,
  Menu,
  MessageCircle,
  Pin,
  Search,
  Sparkles,
  SlidersHorizontal,
  X,
  Youtube,
} from 'lucide-react';
import {
  ADMIN_EMAIL,
  buildWhatsAppUrl,
  extractDomainLabel,
  FIXED_CATEGORIES,
  DEFAULT_ESSENTIAL_CATEGORIES,
  PRICING_META,
  sanitizeHref,
  sanitizeImageSrc,
  type HubSite,
  type ProfileData,
  type SitePricing,
  SPONSOR_PLANS,
  type SponsoredSite,
  type HubSections,
} from '../types/hub';
import { SiteFavicon } from './SiteFavicon';
import { ThemeToggle } from './ThemeToggle';

interface PublicHubProps {
  profile: ProfileData;
  profileLoading: boolean;
  sites: HubSite[];
  sponsoredSites: SponsoredSite[];
  sections: HubSections | null;
  loading: boolean;
  theme: 'light' | 'dark';
  onToggleTheme: () => void;
  onNavigateAdmin: () => void;
  onNavigateSubmission: () => void;
  onNavigateSite: (siteId: string) => void;
}

function XIcon({ className = 'w-4 h-4' }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="currentColor"
      className={className}
      aria-hidden="true"
    >
      <path d="M18.244 2.25h3.308l-7.227 8.26 8.502 11.24H16.17l-5.214-6.817L4.99 21.75H1.68l7.73-8.835L1.254 2.25H8.08l4.713 6.231zm-1.161 17.52h1.833L7.084 4.126H5.117z" />
    </svg>
  );
}

function TikTokIcon({ className = 'w-4 h-4' }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="currentColor"
      className={className}
      aria-hidden="true"
    >
      <path d="M19.59 6.69a4.83 4.83 0 0 1-3.77-4.25V2h-3.45v13.67a2.89 2.89 0 0 1-2.88 2.5 2.89 2.89 0 0 1-2.89-2.89 2.89 2.89 0 0 1 2.89-2.89c.28 0 .54.04.79.1v-3.5a6.37 6.37 0 0 0-.79-.05A6.34 6.34 0 0 0 3.15 15.2 6.34 6.34 0 0 0 9.49 21.5a6.34 6.34 0 0 0 6.34-6.34V8.71a8.21 8.21 0 0 0 4.76 1.52V6.78a4.85 4.85 0 0 1-1-.09z" />
    </svg>
  );
}

function SiteCard({ site, onOpen }: { site: HubSite; onOpen: (siteId: string) => void }) {
  return (
    <button
      type="button"
      onClick={() => onOpen(site.id)}
      className="group flex w-full items-center gap-3 text-left rounded-xl border border-[#1F1F1F]/10 dark:border-[#E5E5E5]/10 bg-white dark:bg-[#191919] px-3.5 py-3 shadow-sm hover:shadow-md hover:border-[#579FFF] hover:bg-[#579FFF]/[0.03] transition-all duration-200 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#579FFF]"
    >
      <SiteFavicon url={site.url} name={site.name} size="sm" />
      <div className="min-w-0 flex-1">
        <h3 className="text-sm font-semibold truncate group-hover:text-[#579FFF] transition-colors">{site.name}</h3>
        <div className="mt-1 flex min-w-0 items-center gap-2">
          <p className="min-w-0 truncate text-[11px] text-[#1F1F1F]/55 dark:text-[#E5E5E5]/55">{site.category}</p>
          <span className="shrink-0 rounded-md border border-[#64748B]/20 bg-[#64748B]/[0.06] px-1.5 py-0.5 text-[10px] font-medium text-[#475569] dark:text-[#CBD5E1]">{PRICING_META[site.pricing].label}</span>
        </div>
      </div>
      <ArrowRight className="w-4 h-4 shrink-0 text-[#579FFF] group-hover:translate-x-0.5 transition-transform" aria-hidden="true" />
    </button>
  );
}

export function PublicHub({
  profile,
  profileLoading,
  sites,
  sponsoredSites,
  sections,
  loading,
  theme,
  onToggleTheme,
  onNavigateAdmin,
  onNavigateSubmission,
  onNavigateSite,
}: PublicHubProps) {
  const [now, setNow] = useState(Date.now());
  useEffect(() => {
    const nextExpiry = sponsoredSites.reduce(
      (min, site) => site.expires_at.getTime() > now ? Math.min(min, site.expires_at.getTime()) : min,
      Infinity
    );
    if (!Number.isFinite(nextExpiry)) return;
    const timer = window.setTimeout(() => setNow(Date.now()), Math.max(1000, nextExpiry - Date.now() + 50));
    return () => window.clearTimeout(timer);
  }, [sponsoredSites, now]);
  const visibleSponsors = useMemo(() => sponsoredSites.filter((site) => site.expires_at.getTime() > now).sort((a, b) => SPONSOR_PLANS[b.plan].priority - SPONSOR_PLANS[a.plan].priority || a.created_at.getTime() - b.created_at.getTime()), [sponsoredSites, now]);
  const [menuOpen, setMenuOpen] = useState(false);
  const [sponsorOfferOpen, setSponsorOfferOpen] = useState(false);
  const [copied, setCopied] = useState(false);
  const [imgFailed, setImgFailed] = useState(false);
  const [signingIn, setSigningIn] = useState(false);
  const [loginError, setLoginError] = useState<{
    message: string;
    isNetworkOrFrameIssue: boolean;
  } | null>(null);

  const [searchQuery, setSearchQuery] = useState('');
  const [browseAll, setBrowseAll] = useState(false);
  const [selectedCategory, setSelectedCategory] = useState<string>('all');
  const [selectedPricing, setSelectedPricing] = useState<'all' | SitePricing>('all');

  const safePhoto = sanitizeImageSrc(profile.photo_url);
  const initials = (profile.name || 'Z').trim().charAt(0).toUpperCase();

  useEffect(() => {
    setImgFailed(false);
  }, [safePhoto, profileLoading]);

  useEffect(() => {
    if (!menuOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setMenuOpen(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [menuOpen]);

  const handleCopySiteUrl = async () => {
    const urlToCopy = window.location.origin + '/';
    try {
      await navigator.clipboard.writeText(urlToCopy);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2200);
    } catch {
      const textarea = document.createElement('textarea');
      textarea.value = urlToCopy;
      textarea.style.position = 'fixed';
      textarea.style.opacity = '0';
      document.body.appendChild(textarea);
      textarea.select();
      document.execCommand('copy');
      document.body.removeChild(textarea);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2200);
    }
  };

  const handleQuickGoogleLogin = async () => {
    setLoginError(null);
    setSigningIn(true);
    try {
      const firebaseAdmin = await import('../lib/firebase');
      const user = await firebaseAdmin.signInAdminWithGoogle();
      if (!firebaseAdmin.isAuthorizedAdminUser(user)) {
        await firebaseAdmin.signOutAdmin();
        setLoginError({
          message: `Accès refusé : seul le compte ${ADMIN_EMAIL} est autorisé.`,
          isNetworkOrFrameIssue: false,
        });
        return;
      }
      setMenuOpen(false);
      onNavigateAdmin();
    } catch (err) {
      try {
        const firebaseAdmin = await import('../lib/firebase');
        setLoginError(firebaseAdmin.formatAuthErrorMessage(err));
      } catch {
        setLoginError({
          message: 'Impossible de charger le service de connexion. Vérifiez votre connexion et réessayez.',
          isNetworkOrFrameIssue: true,
        });
      }
    } finally {
      setSigningIn(false);
    }
  };

  const filteredSites = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return sites.filter((site) => {
      if (selectedCategory !== 'all' && site.category !== selectedCategory) {
        return false;
      }
      if (selectedPricing !== 'all' && site.pricing !== selectedPricing) {
        return false;
      }
      if (!q) return true;
      const haystack = [
        site.name,
        site.description_short,
        site.description_long,
        site.category,
        ...(site.tags || []),
      ]
        .join(' ')
        .toLowerCase();
      return haystack.includes(q);
    });
  }, [sites, searchQuery, selectedCategory, selectedPricing]);

  const matchedSponsors = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return visibleSponsors.filter((site) => {
      if (selectedCategory !== 'all' && site.category !== selectedCategory) return false;
      if (!q) return true;
      return [site.name, site.description, site.category].join(' ').toLowerCase().includes(q);
    });
  }, [visibleSponsors, searchQuery, selectedCategory]);

  const isSearching = Boolean(browseAll || searchQuery.trim() || selectedCategory !== 'all' || selectedPricing !== 'all');

  const pinnedSites = useMemo(
    () => filteredSites.filter((s) => s.pinned),
    [filteredSites]
  );

  const pepiteSites = useMemo(
    () => sections
      ? filteredSites.filter((site) => sections.pepite_site_ids.includes(site.id))
      : pinnedSites,
    [filteredSites, sections, pinnedSites]
  );

  const featuredSite = !isSearching
    ? sections
      ? sites.find((site) => site.id === sections.featured_site_id)
      : pinnedSites[0]
    : undefined;

  const regularSites = useMemo(
    () => filteredSites.filter((site) =>
      sections
        ? !sections.pepite_site_ids.includes(site.id) && site.id !== featuredSite?.id
        : !site.pinned
    ),
    [filteredSites, sections, featuredSite]
  );

  const socialItems = [
    {
      key: 'twitter',
      label: 'X / Twitter',
      url: profile.socials.twitter,
      icon: <XIcon className="w-4 h-4" />,
    },
    {
      key: 'instagram',
      label: 'Instagram',
      url: profile.socials.instagram,
      icon: <Instagram className="w-4 h-4" aria-hidden="true" />,
    },
    {
      key: 'tiktok',
      label: 'TikTok',
      url: profile.socials.tiktok,
      icon: <TikTokIcon className="w-4 h-4" />,
    },
    {
      key: 'youtube',
      label: 'YouTube',
      url: profile.socials.youtube,
      icon: <Youtube className="w-4 h-4" aria-hidden="true" />,
    },
    {
      key: 'github',
      label: 'GitHub',
      url: profile.socials.github,
      icon: <Github className="w-4 h-4" aria-hidden="true" />,
    },
  ].filter((item) => item.url && item.url.trim().length > 0);

  const mailtoHref = profile.contact_email
    ? `mailto:${profile.contact_email.trim()}?subject=${encodeURIComponent('Contact depuis Sitocarré²')}`
    : '#';

  const whatsappNumber = (profile.socials.whatsapp || '').trim();
  const whatsappHref = whatsappNumber ? buildWhatsAppUrl(whatsappNumber) : '#';


function SponsoredCard({ site }: { site: SponsoredSite }) {
  const plan = SPONSOR_PLANS[site.plan];
  const contactLinks = [
    site.contacts.whatsapp ? { label: 'WhatsApp', href: buildWhatsAppUrl(site.contacts.whatsapp), icon: <MessageCircle className="w-3.5 h-3.5" /> } : null,
    site.contacts.email ? { label: 'Email', href: `mailto:${site.contacts.email}`, icon: <Mail className="w-3.5 h-3.5" /> } : null,
    site.contacts.website ? { label: 'Site officiel', href: site.contacts.website, icon: <Link2 className="w-3.5 h-3.5" /> } : null,
    site.contacts.facebook ? { label: 'Facebook', href: site.contacts.facebook, icon: <Facebook className="w-3.5 h-3.5" /> } : null,
    site.contacts.instagram ? { label: 'Instagram', href: site.contacts.instagram, icon: <Instagram className="w-3.5 h-3.5" /> } : null,
    site.contacts.tiktok ? { label: 'TikTok', href: site.contacts.tiktok, icon: <TikTokIcon className="w-3.5 h-3.5" /> } : null,
    site.contacts.telegram ? { label: 'Telegram', href: site.contacts.telegram.startsWith('https://') ? site.contacts.telegram : `https://t.me/${site.contacts.telegram.replace(/^@/, '')}`, icon: <Send className="w-3.5 h-3.5" /> } : null,
    site.contacts.other ? { label: 'Autre contact', href: site.contacts.other, icon: <Link2 className="w-3.5 h-3.5" /> } : null,
  ].filter((item): item is { label: string; href: string; icon: ReactElement } => Boolean(item));
  return (
    <article className="group rounded-2xl border border-[#1F2937]/10 dark:border-white/10 bg-white dark:bg-[#191919] p-4 sm:p-5 space-y-3 shadow-sm transition duration-200 hover:-translate-y-0.5 hover:border-[#579FFF]/50 hover:shadow-md">
      <div className="flex items-start gap-3">
        {site.image_url ? <img src={sanitizeImageSrc(site.image_url)} alt="" className="w-12 h-12 rounded-xl object-cover border border-[#1F1F1F]/10 dark:border-[#E5E5E5]/10" /> : <SiteFavicon url={site.url} name={site.name} size="sm" />}
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="text-[10px] font-bold uppercase tracking-wide text-[#579FFF]">Sponsorisé</span>
            
          </div>
          <h3 className="mt-1 text-sm font-semibold truncate">{site.name}</h3>
          <p className="text-[11px] text-[#1F1F1F]/55 dark:text-[#E5E5E5]/55">{site.category}</p>
        </div>
      </div>
      {site.description && <p className="text-xs leading-relaxed text-[#1F1F1F]/70 dark:text-[#E5E5E5]/70">{site.description}</p>}
      <a href={sanitizeHref(site.url)} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1.5 rounded-lg bg-[#579FFF] px-3 py-2 text-xs font-semibold text-white hover:bg-[#438BE8]">Découvrir le site <ArrowRight className="w-3.5 h-3.5" /></a>
      {contactLinks.length > 0 && <div className="pt-2 border-t border-[#1F1F1F]/10 dark:border-[#E5E5E5]/10 flex flex-wrap gap-2">{contactLinks.map((item) => <a key={item.label} href={sanitizeHref(item.href)} target={item.href.startsWith('mailto:') ? undefined : '_blank'} rel="noopener noreferrer" aria-label={item.label} title={item.label} className="inline-flex items-center gap-1 rounded-lg border border-[#1F1F1F]/10 dark:border-[#E5E5E5]/10 px-2.5 py-1.5 text-[11px] hover:border-[#579FFF] hover:text-[#579FFF]">{item.icon}<span>{item.label}</span></a>)}</div>}
    </article>
  );
}

  return (
    <div className="min-h-screen flex flex-col bg-[#FAFAF8] text-[#1F1F1F] dark:bg-[#121212] dark:text-[#E5E5E5] transition-colors duration-200">
      {/* Top Bar Contract: 3 zones */}
      <header className="w-full border-b border-[#1F1F1F]/10 dark:border-[#E5E5E5]/10 bg-[#FAFAF8]/90 dark:bg-[#121212]/90 backdrop-blur-sm sticky top-0 z-30">
        <div className="max-w-[1180px] mx-auto px-5 sm:px-8 py-3.5 flex items-center justify-between gap-8">
          <a
            href="/"
            className="inline-flex items-center gap-2 font-display text-lg font-bold tracking-tight text-[#1F1F1F] dark:text-[#E5E5E5] whitespace-nowrap shrink-0 hover:text-[#579FFF] transition-colors"
          >
            <img src="/sitocarre-mark.svg" alt="" className="h-9 w-9 object-contain" />
            <span>Sitocarré<sup className="text-[#579FFF] text-[10px]">2</sup></span>
          </a>

          <nav
            aria-label="Navigation principale"
            className="hidden md:flex items-center gap-6 text-sm font-medium text-[#1F1F1F]/70 dark:text-[#E5E5E5]/70"
          >
            <a
              href="#identite"
              className="hover:text-[#579FFF] transition-colors whitespace-nowrap shrink-0"
            >
              Profil
            </a>
            {pinnedSites.length > 0 && (
              <a
                href="#a-la-une"
                className="hover:text-[#579FFF] transition-colors whitespace-nowrap shrink-0"
              >
                À la une
              </a>
            )}
            <a
              href="#catalogue"
              className="hover:text-[#579FFF] transition-colors whitespace-nowrap shrink-0"
            >
              Tous les sites
            </a>
          </nav>

          <div className="shrink-0">
            <button
              type="button"
              onClick={() => setMenuOpen(true)}
              aria-label="Ouvrir le menu contact et options"
              aria-expanded={menuOpen}
              className="inline-flex items-center gap-2 px-4 py-2 rounded-xl border border-[#1F1F1F]/15 dark:border-[#E5E5E5]/15 bg-white dark:bg-[#191919] text-sm font-medium hover:border-[#579FFF] hover:text-[#579FFF] transition-colors cursor-pointer whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#579FFF]"
            >
              <Menu className="w-4 h-4 text-[#579FFF]" aria-hidden="true" />
              <span>Menu</span>
            </button>
          </div>
        </div>
      </header>

      {/* Slide-over Hamburger Drawer (Contact, Socials, Copy URL, Theme, Quick Admin Login) */}
      {menuOpen && (
          <div className="fixed inset-0 z-50 flex justify-end">
            <div
              onClick={() => setMenuOpen(false)}
              className="fixed inset-0 bg-black/45 backdrop-blur-[2px] zack-drawer-backdrop"
              aria-hidden="true"
            />

            <aside
              aria-label="Menu contact et paramètres"
              className="relative z-10 w-full max-w-sm h-full overflow-y-auto bg-[#FAFAF8] dark:bg-[#141414] border-l border-[#1F1F1F]/12 dark:border-[#E5E5E5]/12 p-6 flex flex-col gap-6 zack-drawer-panel"
            >
              <div className="flex items-center justify-between pb-4 border-b border-[#1F1F1F]/10 dark:border-[#E5E5E5]/10">
                <span className="font-display text-lg font-bold">
                  Contact &amp; Options
                </span>
                <button
                  type="button"
                  onClick={() => setMenuOpen(false)}
                  aria-label="Fermer le menu"
                  className="p-2 rounded-xl border border-[#1F1F1F]/12 dark:border-[#E5E5E5]/12 hover:border-[#579FFF] hover:text-[#579FFF] transition-colors cursor-pointer"
                >
                  <X className="w-4 h-4" aria-hidden="true" />
                </button>
              </div>

              {/* Explorer Sitocarré² */}
              <nav aria-label="Explorer Sitocarré²" className="space-y-3 rounded-xl border border-[#579FFF]/20 bg-white dark:bg-[#191919] p-3.5">
                <h2 className="font-display text-sm font-semibold">Explorer Sitocarré²</h2>
                <a href="#a-la-une" onClick={() => { setSearchQuery(''); setSelectedCategory('all'); setSelectedPricing('all'); setMenuOpen(false); }} className="flex items-center gap-2 rounded-lg px-2.5 py-2 text-sm hover:bg-[#579FFF]/8 hover:text-[#579FFF]">
                  <Pin className="w-4 h-4" /> Les pépites du web haïtien
                </a>
                <a href="#pepite-a-decouvrir" onClick={() => { setSearchQuery(''); setSelectedCategory('all'); setSelectedPricing('all'); setMenuOpen(false); }} className="flex items-center gap-2 rounded-lg px-2.5 py-2 text-sm hover:bg-[#579FFF]/8 hover:text-[#579FFF]">
                  <Sparkles className="w-4 h-4" /> La pépite à découvrir
                </a>
                <details className="rounded-lg px-2.5 py-2">
                  <summary className="cursor-pointer text-sm font-medium hover:text-[#579FFF]">Sites essentiels par besoin</summary>
                  <div className="mt-2 grid grid-cols-1 gap-1 border-l border-[#579FFF]/25 pl-3">
                    {(sections?.essential_categories ?? DEFAULT_ESSENTIAL_CATEGORIES).map((category) => (
                      <button
                        key={category}
                        type="button"
                        onClick={() => {
                          setSearchQuery('');
                          setSelectedCategory(category);
                          setSelectedPricing('all');
                          setMenuOpen(false);
                          window.setTimeout(() => document.getElementById('catalogue')?.scrollIntoView({ behavior: 'smooth' }), 0);
                        }}
                        className="text-left rounded-md px-2 py-1.5 text-xs text-[#1F1F1F]/70 dark:text-[#E5E5E5]/70 hover:text-[#579FFF] hover:bg-[#579FFF]/8"
                      >
                        {category}
                      </button>
                    ))}
                  </div>
                </details>
                <a href="#catalogue" onClick={() => { setSearchQuery(''); setSelectedCategory('all'); setSelectedPricing('all'); setMenuOpen(false); }} className="flex items-center gap-2 rounded-lg px-2.5 py-2 text-sm font-semibold hover:bg-[#579FFF]/8 hover:text-[#579FFF]">
                  <Search className="w-4 h-4" /> Tous les sites
                </a>
              </nav>

              {/* Contact Direct */}
              <div className="space-y-3">
                <h2 className="font-display text-sm font-semibold">
                  Contacter Zack
                </h2>
                <a
                  href={mailtoHref}
                  className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-[#579FFF] text-white text-sm font-semibold hover:bg-[#438BE8] transition-colors whitespace-nowrap"
                >
                  <Mail className="w-4 h-4 shrink-0" aria-hidden="true" />
                  <span>Contacter par email</span>
                </a>

                {whatsappNumber && (
                  <a
                    href={whatsappHref}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl border border-[#1F1F1F]/15 dark:border-[#E5E5E5]/15 bg-white dark:bg-[#191919] text-sm font-medium hover:border-[#579FFF] hover:text-[#579FFF] transition-colors whitespace-nowrap"
                  >
                    <MessageCircle
                      className="w-4 h-4 text-[#579FFF] shrink-0"
                      aria-hidden="true"
                    />
                    <span>WhatsApp · {whatsappNumber}</span>
                  </a>
                )}
              </div>

              <details className="rounded-xl border border-[#579FFF]/25 bg-white dark:bg-[#191919] p-3.5" open={sponsorOfferOpen} onToggle={(e) => setSponsorOfferOpen(e.currentTarget.open)}>
                <summary className="cursor-pointer list-none flex items-center justify-between gap-3 text-sm font-semibold text-[#579FFF]">
                  <span>Faites connaître mon projet</span>
                  <ArrowRight className="w-4 h-4" aria-hidden="true" />
                </summary>
                <div className="pt-3">
                  <section aria-labelledby="sponsor-offer-title" className="rounded-2xl border border-[#579FFF]/25 bg-white dark:bg-[#191919] p-5 sm:p-6 space-y-4">
                    <div className="flex flex-wrap items-start justify-between gap-3">
                      <div><h2 id="sponsor-offer-title" className="font-display text-xl sm:text-2xl font-semibold tracking-tight">Faites connaître votre projet</h2><p className="mt-1 text-sm text-[#1F1F1F]/65 dark:text-[#E5E5E5]/65">Référencez votre site de façon permanente, puis choisissez séparément une option de visibilité si vous le souhaitez.</p></div>
                      <span className="text-xs font-semibold text-[#579FFF]">30 jours par forfait</span>
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                      {(Object.keys(SPONSOR_PLANS) as (keyof typeof SPONSOR_PLANS)[]).map((key) => <div key={key} className="rounded-xl border border-[#1F1F1F]/10 dark:border-[#E5E5E5]/10 p-4"><h3 className="text-sm font-semibold">{SPONSOR_PLANS[key].label}</h3><p className="mt-1 text-lg font-bold text-[#579FFF]">{SPONSOR_PLANS[key].price} HTG <span className="text-[10px] font-normal text-[#1F1F1F]/55 dark:text-[#E5E5E5]/55">/ 30 jours</span></p><ul className="mt-2 space-y-1 text-[11px] text-[#1F1F1F]/65 dark:text-[#E5E5E5]/65">{SPONSOR_PLANS[key].benefits.map((benefit) => <li key={benefit}>• {benefit}</li>)}</ul></div>)}
                    </div>
                    <div className="flex flex-wrap items-center justify-between gap-3 border-t border-[#1F1F1F]/10 dark:border-[#E5E5E5]/10 pt-4">
                      <p className="text-xs leading-relaxed text-[#1F1F1F]/55 dark:text-[#E5E5E5]/55 max-w-xl">L’inscription est permanente après acceptation et paiement unique. Zack évalue votre site et vous contacte pour le tarif et les modalités de paiement. Les forfaits ci-dessus concernent uniquement la visibilité supplémentaire et ne sont pas obligatoires pour rester référencé.</p>
                      <button type="button" onClick={onNavigateSubmission} className="inline-flex items-center gap-2 rounded-xl bg-[#579FFF] px-4 py-2.5 text-sm font-semibold text-white hover:bg-[#438BE8]"><Send className="w-4 h-4" /> Faire référencer mon site</button>
                    </div>
                  </section>
                </div>
              </details>

              {/* Réseaux Sociaux */}
              <div className="space-y-3 pt-4 border-t border-[#1F1F1F]/10 dark:border-[#E5E5E5]/10">
                <h2 className="font-display text-sm font-semibold">
                  Réseaux sociaux
                </h2>
                <div className="flex flex-wrap items-center gap-2.5">
                  {socialItems.length > 0 ? (
                    socialItems.map((social) => (
                      <a
                        key={social.key}
                        href={sanitizeHref(social.url)}
                        target="_blank"
                        rel="noopener noreferrer"
                        aria-label={social.label}
                        title={social.label}
                        className="w-11 h-11 rounded-xl border border-[#1F1F1F]/12 dark:border-[#E5E5E5]/12 bg-white dark:bg-[#191919] flex items-center justify-center hover:border-[#579FFF] hover:text-[#579FFF] transition-colors"
                      >
                        {social.icon}
                      </a>
                    ))
                  ) : (
                    <span className="text-xs text-[#1F1F1F]/55 dark:text-[#E5E5E5]/55">
                      Aucun réseau renseigné.
                    </span>
                  )}
                </div>
              </div>

              {/* Partage & Apparence */}
              <div className="space-y-2.5 pt-4 border-t border-[#1F1F1F]/10 dark:border-[#E5E5E5]/10">
                <h2 className="font-display text-sm font-semibold mb-1">
                  Partage &amp; Apparence
                </h2>
                <button
                  type="button"
                  onClick={handleCopySiteUrl}
                  className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl border border-[#1F1F1F]/15 dark:border-[#E5E5E5]/15 bg-white dark:bg-[#191919] text-sm font-medium hover:border-[#579FFF] hover:text-[#579FFF] transition-colors cursor-pointer whitespace-nowrap"
                >
                  {copied ? (
                    <>
                      <Check
                        className="w-4 h-4 text-[#579FFF]"
                        aria-hidden="true"
                      />
                      <span className="text-[#579FFF]">Lien du site copié !</span>
                    </>
                  ) : (
                    <>
                      <Copy className="w-4 h-4" aria-hidden="true" />
                      <span>Copier le lien du site</span>
                    </>
                  )}
                </button>

                <ThemeToggle
                  theme={theme}
                  onToggle={onToggleTheme}
                  variant="full"
                />
              </div>

              {/* Admin Login inside Drawer (hidden when hide_login_prompt is true) */}
              {!profile.hide_login_prompt && (
                <div className="space-y-3 pt-4 border-t border-[#1F1F1F]/10 dark:border-[#E5E5E5]/10 mt-auto">
                  <div className="flex items-center gap-2">
                    <Lock
                      className="w-4 h-4 text-[#579FFF]"
                      aria-hidden="true"
                    />
                    <h2 className="font-display text-sm font-semibold">
                      Espace Administrateur
                    </h2>
                  </div>

                  <div className="flex flex-col gap-2">
                    <button
                      type="button"
                      onClick={handleQuickGoogleLogin}
                      disabled={signingIn}
                      className="w-full px-4 py-2.5 rounded-xl bg-[#1F1F1F] dark:bg-[#E5E5E5] text-[#FAFAF8] dark:text-[#121212] text-sm font-semibold hover:bg-[#579FFF] dark:hover:bg-[#579FFF] dark:hover:text-white transition-colors cursor-pointer"
                    >
                      {signingIn ? 'Connexion...' : 'Connexion Google Admin'}
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setMenuOpen(false);
                        onNavigateAdmin();
                      }}
                      className="w-full px-4 py-2 rounded-xl border border-[#1F1F1F]/15 dark:border-[#E5E5E5]/15 text-xs font-medium hover:border-[#579FFF] hover:text-[#579FFF] transition-colors cursor-pointer"
                    >
                      Ouvrir la page privée
                    </button>
                  </div>

                  {loginError && (
                    <div
                      role="alert"
                      className="p-3 rounded-xl border border-red-500/30 bg-red-500/10 text-xs text-red-600 dark:text-red-400 space-y-2"
                    >
                      <p>{loginError.message}</p>
                      {loginError.isNetworkOrFrameIssue && (
                        <a
                          href={`${window.location.origin}/zack-gestion-prive`}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-block font-semibold underline text-[#579FFF]"
                        >
                          Ouvrir la connexion privée dans un nouvel onglet
                        </a>
                      )}
                    </div>
                  )}
                </div>
              )}
            </aside>
          </div>
        )}

      {/* Main search-first homepage */}
      <main className="flex-1 w-full max-w-[1180px] mx-auto px-5 sm:px-8 pt-12 sm:pt-20 pb-10 space-y-8">
        <section aria-label="Recherche Sitocarré" className="mx-auto w-full max-w-4xl text-center space-y-6 sm:space-y-7 pt-4 sm:pt-8">
          <div className="mx-auto flex items-center justify-center gap-3">
            <img src="/sitocarre-mark.svg" alt="" className="h-14 w-14 sm:h-20 sm:w-20 object-contain" />
            <h1 className="font-display text-4xl sm:text-6xl font-extrabold tracking-tight text-[#1F2937] dark:text-white">SITO<span className="text-[#579FFF]">CARRÉ</span><sup className="text-[#579FFF] text-xl sm:text-2xl align-super">2</sup></h1>
          </div>
          <p className="text-xl sm:text-3xl font-semibold tracking-tight text-[#1F2937] dark:text-white">
            Trouvez plus, explorez mieux.
          </p>
          <p className="mx-auto max-w-2xl text-sm sm:text-base leading-relaxed text-[#64748B] dark:text-[#CBD5E1]">
            Le moteur de recherche des sites haïtiens. Découvrez des ressources utiles, des outils et des projets à explorer.
          </p>
          <div className="flex w-full items-center gap-2">
            <div className="relative min-w-0 flex-1">
              <Search className="w-5 h-5 text-[#1F1F1F]/45 dark:text-[#E5E5E5]/45 absolute left-5 top-1/2 -translate-y-1/2 pointer-events-none" aria-hidden="true" />
              <input
                type="search"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Que recherchez-vous aujourd’hui ?"
                aria-label="Rechercher un site haïtien"
                autoComplete="off"
                className="w-full min-w-0 pl-14 pr-5 py-5 sm:py-6 rounded-full border border-[#1F1F1F]/15 dark:border-[#E5E5E5]/15 bg-white dark:bg-[#191919] text-sm sm:text-lg shadow-md focus:outline-none focus:border-[#579FFF] focus:ring-2 focus:ring-[#579FFF]/20"
              />
            </div>
            <details className="relative shrink-0 text-left">
              <summary
                aria-label="Filtrer par tarif"
                className="flex h-[54px] sm:h-[68px] cursor-pointer list-none items-center justify-center gap-2 rounded-2xl border border-[#1F1F1F]/12 dark:border-[#E5E5E5]/12 bg-white dark:bg-[#191919] px-3 sm:px-4 text-xs sm:text-sm font-semibold shadow-sm hover:border-[#579FFF]/60 hover:bg-[#579FFF]/[0.04] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#579FFF] [&::-webkit-details-marker]:hidden"
              >
                <SlidersHorizontal className="h-4 w-4 text-[#579FFF]" aria-hidden="true" />
                <span>{selectedPricing === 'all' ? 'Tarifs' : PRICING_META[selectedPricing].label}</span>
                <span aria-hidden="true" className="text-[10px] text-[#1F1F1F]/50 dark:text-[#E5E5E5]/50">▾</span>
              </summary>
              <div className="absolute right-0 top-full z-40 mt-2 min-w-[210px] rounded-2xl border border-[#1F1F1F]/10 dark:border-[#E5E5E5]/10 bg-white dark:bg-[#191919] p-1.5 shadow-xl">
                <button type="button" onClick={(e) => { setSelectedPricing('all'); e.currentTarget.closest('details')?.removeAttribute('open'); }} className={`flex w-full items-center rounded-lg px-3 py-2.5 text-left text-sm transition-colors ${selectedPricing === 'all' ? 'bg-[#579FFF]/10 text-[#579FFF] font-semibold' : 'hover:bg-[#579FFF]/8'}`}>Tous les prix</button>
                {(['gratuit', 'freemium', 'payant'] as const).map((tier) => {
                  const meta = PRICING_META[tier];
                  const active = selectedPricing === tier;
                  const helper = tier === 'gratuit' ? 'Accès sans paiement' : tier === 'freemium' ? 'Gratuit avec options payantes' : 'Paiement requis';
                  return <button key={tier} type="button" onClick={(e) => { setSelectedPricing(tier); e.currentTarget.closest('details')?.removeAttribute('open'); }} className={`flex w-full items-center gap-3 rounded-xl px-3 py-2.5 text-left transition-colors ${active ? 'bg-[#579FFF]/10 text-[#579FFF]' : 'text-[#1F1F1F] dark:text-[#E5E5E5] hover:bg-[#64748B]/[0.07]'}`}><span className="min-w-0 flex-1"><span className="block text-sm font-semibold">{meta.label}</span><span className="mt-0.5 block text-[11px] text-[#64748B] dark:text-[#94A3B8]">{helper}</span></span>{active && <Check className="h-4 w-4 shrink-0" aria-hidden="true" />}</button>;
                })}
              </div>
            </details>
          </div>
          <p className="text-xs sm:text-sm text-[#1F1F1F]/50 dark:text-[#E5E5E5]/50">
            Explorez les sites, outils et projets haïtiens.
          </p>
        </section>
        {matchedSponsors.length > 0 && (
          <section id="sites-sponsorises" className="space-y-4">
            <div className="flex flex-wrap items-end justify-between gap-2 px-1">
              <div><h2 className="font-display text-xl sm:text-2xl font-semibold tracking-tight">{isSearching ? 'Sites sponsorisés suggérés' : 'Sites sponsorisés'}</h2><p className="mt-1 text-xs text-[#1F1F1F]/55 dark:text-[#E5E5E5]/55">Des projets mis en avant sur Sitocarré²</p></div>
              <span className="text-[10px] text-[#1F1F1F]/50 dark:text-[#E5E5E5]/50">Contenu sponsorisé</span>
            </div>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">{(isSearching ? matchedSponsors : matchedSponsors.slice(0, 3)).map((site) => <SponsoredCard key={site.id} site={site} />)}</div>
          </section>
        )}



        {isSearching && <section aria-label="Filtres du catalogue" className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[#1F1F1F]/10 dark:border-[#E5E5E5]/10 bg-white dark:bg-[#191919] p-3.5">
          <select value={selectedCategory} onChange={(e) => setSelectedCategory(e.target.value)} aria-label="Filtrer par catégorie" className="min-w-[190px] flex-1 px-3.5 py-2.5 rounded-xl border border-[#1F1F1F]/15 dark:border-[#E5E5E5]/15 bg-[#FAFAF8] dark:bg-[#121212] text-sm focus:outline-none focus:border-[#579FFF]">
            <option value="all">Toutes les catégories</option>
            {FIXED_CATEGORIES.map((cat) => <option key={cat} value={cat}>{cat}</option>)}
          </select>
          <div className="flex items-center gap-3 text-xs text-[#1F1F1F]/60 dark:text-[#E5E5E5]/60 tabular-nums">
            <span>{filteredSites.length} {filteredSites.length > 1 ? 'sites trouvés' : 'site trouvé'}</span>
            {(searchQuery || selectedCategory !== 'all' || selectedPricing !== 'all') && <button type="button" onClick={() => { setSearchQuery(''); setSelectedCategory('all'); setSelectedPricing('all'); }} className="text-[#579FFF] font-medium hover:underline">Réinitialiser</button>}
          </div>
        </section>}

        {isSearching && featuredSite && (
          <section id="pepite-a-decouvrir" className="space-y-4">
            <div className="flex items-center gap-2 px-1">
              <Sparkles className="w-4 h-4 text-[#579FFF]" aria-hidden="true" />
              <div>
                <h2 className="font-display text-xl sm:text-2xl font-semibold tracking-tight">La pépite à découvrir</h2>
                <p className="mt-1 text-xs text-[#1F1F1F]/55 dark:text-[#E5E5E5]/55">Un site sélectionné manuellement par Zack.</p>
              </div>
            </div>
            <div className="rounded-2xl border border-[#579FFF]/25 bg-white dark:bg-[#191919] p-4 sm:p-5 flex flex-col sm:flex-row items-start gap-4">
              <SiteFavicon url={featuredSite.url} name={featuredSite.name} size="lg" />
              <div className="min-w-0 flex-1">
                <p className="text-[10px] font-bold uppercase tracking-wide text-[#579FFF]">{featuredSite.category} · Sélection Zack</p>
                <h3 className="mt-1 font-display text-lg sm:text-xl font-semibold">{featuredSite.name}</h3>
                <p className="mt-2 text-sm leading-relaxed text-[#1F1F1F]/70 dark:text-[#E5E5E5]/70">{featuredSite.description_short || 'Un site choisi par Zack pour vous aider à découvrir une ressource utile.'}</p>
                <button type="button" onClick={() => onNavigateSite(featuredSite.id)} className="mt-3 inline-flex items-center gap-1.5 rounded-lg bg-[#579FFF] px-3 py-2 text-xs font-semibold text-white hover:bg-[#438BE8]">Découvrir la fiche <ArrowRight className="w-3.5 h-3.5" /></button>
              </div>
            </div>
          </section>
        )}

        {/* Section "À la une" (Pinned Sites in 2 Columns) */}
        {isSearching && pepiteSites.some((site) => site.id !== featuredSite?.id) && (
          <section id="a-la-une" className="space-y-4">
            <div className="flex items-center gap-2 px-1">
              <Pin className="w-4 h-4 text-[#579FFF]" aria-hidden="true" />
              <div><h2 className="font-display text-xl sm:text-2xl font-semibold tracking-tight">Les pépites du web haïtien</h2><p className="mt-1 text-xs text-[#1F1F1F]/55 dark:text-[#E5E5E5]/55">Des sites utiles, sélectionnés et présentés par Zack.</p></div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {pepiteSites.filter((site) => isSearching || site.id !== featuredSite?.id).map((site) => (
                <SiteCard key={site.id} site={site} onOpen={onNavigateSite} />
              ))}
            </div>
          </section>
        )}

        {/* Main 2-Column Sites List */}
        {isSearching && <section id="catalogue" className="space-y-4">
          <div className="flex items-baseline justify-between px-1">
            <h2 className="font-display text-xl sm:text-2xl font-semibold tracking-tight">
              {isSearching ? 'Sites ajoutés par Zack' : pepiteSites.length > 0 ? 'Autres sites & outils' : 'Explorer les sites'}
            </h2>
            <span className="text-xs font-medium text-[#1F1F1F]/55 dark:text-[#E5E5E5]/55 tabular-nums">
              {regularSites.length}{' '}
              {regularSites.length > 1 ? 'résultats' : 'résultat'}
            </span>
          </div>

          {loading ? (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {[1, 2, 3, 4].map((skeleton) => (
                <div
                  key={skeleton}
                  className="h-40 rounded-2xl border border-[#1F1F1F]/10 dark:border-[#E5E5E5]/10 bg-white dark:bg-[#191919] p-6 animate-pulse"
                />
              ))}
            </div>
          ) : filteredSites.length === 0 ? (
            <div className="rounded-2xl border border-[#1F1F1F]/10 dark:border-[#E5E5E5]/10 bg-white dark:bg-[#191919] p-8 sm:p-10 text-center space-y-3 shadow-sm">
              <p className="text-base font-semibold tracking-tight">
                Aucun site trouvé
              </p>
              <p className="mx-auto max-w-md text-sm leading-relaxed text-[#1F1F1F]/60 dark:text-[#E5E5E5]/60">Essayez un autre mot-clé ou retirez les filtres pour découvrir les sites disponibles.</p>
              <button
                type="button"
                onClick={() => {
                  setSearchQuery('');
                  setSelectedCategory('all');
                  setSelectedPricing('all');
                }}
                className="inline-flex min-h-11 items-center justify-center rounded-xl bg-[#579FFF] px-5 py-3 text-sm font-semibold text-white shadow-sm hover:bg-[#438BE8] transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#579FFF] focus-visible:ring-offset-2"
              >
                Afficher tous les sites
              </button>
            </div>
          ) : regularSites.length > 0 ? (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {regularSites.map((site) => (
                <SiteCard key={site.id} site={site} onOpen={onNavigateSite} />
              ))}
            </div>
          ) : (
            <div className="rounded-2xl border border-[#1F1F1F]/10 dark:border-[#E5E5E5]/10 bg-white dark:bg-[#191919] p-6 text-center text-xs text-[#1F1F1F]/65 dark:text-[#E5E5E5]/65">
              Tous les résultats correspondants sont affichés dans « À la une » ci-dessus.
            </div>
          )}
        </section>}

        {!isSearching && <section className="mx-auto w-full max-w-3xl rounded-3xl border border-[#579FFF]/20 bg-gradient-to-br from-white to-[#E8EDF2] dark:from-[#191919] dark:to-[#202A38] p-6 sm:p-9 text-center shadow-sm space-y-4">
          <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-[#579FFF]/10 text-[#579FFF]"><Search className="h-6 w-6" /></div>
          <h2 className="font-display text-xl sm:text-2xl font-bold tracking-tight text-[#1F2937] dark:text-white">Tout un web à découvrir</h2>
          <p className="mx-auto max-w-xl text-sm leading-relaxed text-[#64748B] dark:text-[#CBD5E1]">Parcourez notre catalogue et trouvez les sites, services et outils qui correspondent à vos besoins.</p>
          <button type="button" onClick={() => { setBrowseAll(true); window.setTimeout(() => document.getElementById("catalogue")?.scrollIntoView({ behavior: "smooth" }), 0); }} className="inline-flex min-h-11 items-center justify-center gap-2 rounded-full bg-[#579FFF] px-6 py-3 text-sm font-semibold text-white shadow-sm transition hover:bg-[#438BE8] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#579FFF] focus-visible:ring-offset-2">Explorer tous les sites <ArrowRight className="h-4 w-4" /></button>
          <button type="button" onClick={onNavigateSubmission} className="ml-2 inline-flex min-h-11 items-center justify-center rounded-full border border-[#579FFF]/30 px-5 py-3 text-sm font-semibold text-[#357EDB] transition hover:bg-[#579FFF]/10 dark:text-[#8DBBFF]">Faire connaître mon projet</button>
        </section>}
      </main>

      {/* Minimal Footer */}
      <footer className="w-full border-t border-[#1F1F1F]/10 dark:border-[#E5E5E5]/10 mt-auto">
        <div className="max-w-[1180px] mx-auto px-5 sm:px-8 py-5 flex flex-wrap items-center justify-between gap-4 text-xs text-[#1F1F1F]/60 dark:text-[#E5E5E5]/60">
          <span>
            © {new Date().getFullYear()} Sitocarré² · Tous droits réservés
          </span>
          {!profile.hide_login_prompt && (
            <a
              href="/zack-gestion-prive"
              onClick={(e) => {
                e.preventDefault();
                onNavigateAdmin();
              }}
              className="hover:text-[#579FFF] transition-colors whitespace-nowrap"
            >
              Administration
            </a>
          )}
        </div>
      </footer>
    </div>
  );
}
