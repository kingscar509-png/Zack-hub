import { useEffect, useState } from 'react';
import { ArrowLeft, ExternalLink, Pin, Sparkles } from 'lucide-react';
import { fetchSiteById, fetchSponsoredSiteById } from '../lib/firebasePublic';
import {
  buildWhatsAppUrl,
  extractDomainLabel,
  PRICING_META,
  sanitizeHref,
  type HubSite,
} from '../types/hub';
import { SiteFavicon } from './SiteFavicon';
import { ThemeToggle } from './ThemeToggle';

interface SiteDetailPageProps {
  siteId: string;
  fallbackSite?: HubSite | null;
  theme: 'light' | 'dark';
  onToggleTheme: () => void;
  onNavigateHome: () => void;
}

export function SiteDetailPage({
  siteId,
  fallbackSite = null,
  theme,
  onToggleTheme,
  onNavigateHome,
}: SiteDetailPageProps) {
  const [site, setSite] = useState<HubSite | null>(fallbackSite);
  const [loading, setLoading] = useState(!fallbackSite);
  const [error, setError] = useState<string | null>(null);
  const [isSponsored, setIsSponsored] = useState(false);

  useEffect(() => {
    let active = true;
    const sponsoredRoute = siteId.startsWith('sponsor-');
    const recordId = sponsoredRoute ? siteId.slice('sponsor-'.length) : siteId;
    setIsSponsored(sponsoredRoute);
    setSite(sponsoredRoute ? null : fallbackSite);
    setLoading(true);
    setError(null);

    const loadSite = async () => {
      try {
        if (sponsoredRoute) {
          const found = await fetchSponsoredSiteById(recordId);
          if (!active) return;
          if (!found) {
            setSite(null);
          } else {
            setSite({
              id: `sponsor-${found.id}`,
              name: found.name,
              url: found.url,
              description_short: found.description,
              description_long: found.description,
              category: found.category,
              pricing: 'gratuit',
              tags: [],
              pinned: false,
              is_mine: false,
              order: 0,
              owner_contacts: { ...found.contacts },
            });
          }
        } else {
          const found = await fetchSiteById(siteId);
          if (!active) return;
          setSite(found || fallbackSite);
        }
      } catch {
        if (!active) return;
        if (!sponsoredRoute && fallbackSite) {
          setSite(fallbackSite);
        } else {
          setError('Impossible de charger les détails de ce site.');
        }
      } finally {
        if (active) setLoading(false);
      }
    };

    void loadSite();
    return () => {
      active = false;
    };
  }, [siteId, fallbackSite]);

  const pricingInfo = site ? PRICING_META[site.pricing] || PRICING_META.gratuit : null;

  return (
    <div className="min-h-screen flex flex-col bg-[#FFFFFF] text-[#1F2937] dark:bg-[#0B0D12] dark:text-[#E8EDF2] transition-colors duration-200">
      <header className="w-full border-b border-[#1F2937]/10 dark:border-white/10 bg-white/85 dark:bg-[#0B0D12]/90 backdrop-blur-sm">
        <div className="max-w-5xl mx-auto px-5 sm:px-8 py-4 flex items-center justify-between gap-6">
          <a
            href="/"
            onClick={(e) => {
              e.preventDefault();
              onNavigateHome();
            }}
            className="inline-flex items-center gap-2 text-sm font-semibold text-[#1F2937] dark:text-[#E8EDF2] hover:text-[#579FFF] transition-colors whitespace-nowrap"
          >
            <ArrowLeft className="w-4 h-4" aria-hidden="true" />
            <img src="/sitocarre-mark.svg" alt="" className="h-7 w-7 object-contain" />\n            <span>Retour à Sitocarré<sup className="text-[#579FFF]">2</sup></span>
          </a>

          <ThemeToggle theme={theme} onToggle={onToggleTheme} variant="compact" />
        </div>
      </header>

      <main className="flex-1 w-full max-w-5xl mx-auto px-5 sm:px-8 py-8 sm:py-12">
        {loading ? (
          <div className="rounded-3xl border border-[#1F2937]/10 dark:border-white/10 bg-white dark:bg-[#151922] p-8 space-y-4 animate-pulse shadow-xl shadow-black/5">
            <div className="h-14 w-14 rounded-2xl bg-[#1F1F1F]/10 dark:bg-[#E5E5E5]/10" />
            <div className="h-8 w-2/3 rounded-lg bg-[#1F1F1F]/10 dark:bg-[#E5E5E5]/10" />
            <div className="h-24 w-full rounded-lg bg-[#1F1F1F]/10 dark:bg-[#E5E5E5]/10" />
          </div>
        ) : error || !site ? (
          <div className="rounded-3xl border border-[#1F2937]/10 dark:border-white/10 bg-white dark:bg-[#151922] p-8 text-center space-y-4 shadow-xl shadow-black/5">
            <h1 className="font-display text-2xl font-bold">
              {error ? 'Erreur de chargement' : 'Site introuvable'}
            </h1>
            <p className="text-sm text-[#64748B] dark:text-[#CBD5E1]">
              {error || 'Ce site n’existe plus ou l’identifiant est incorrect.'}
            </p>
            <button
              type="button"
              onClick={onNavigateHome}
              className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-[#579FFF] text-white text-sm font-semibold hover:bg-[#438BE8] cursor-pointer"
            >
              <ArrowLeft className="w-4 h-4" aria-hidden="true" />
              <span>Retour</span>
            </button>
          </div>
        ) : (
          <article className="rounded-3xl border border-[#1F2937]/10 dark:border-white/10 bg-white dark:bg-[#151922] p-5 sm:p-9 lg:p-11 space-y-7 shadow-xl shadow-black/10">
            <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-5 pb-6 border-b border-[#1F2937]/10 dark:border-white/10">
              <div className="flex items-start gap-4 min-w-0">
                <SiteFavicon url={site.url} name={site.name} size="lg" />
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2 text-xs text-[#64748B] dark:text-[#94A3B8]">
                    <span>{site.category}</span>
                    <span aria-hidden="true">·</span>
                    <span className="truncate">{extractDomainLabel(site.url)}</span>
                    {site.pinned && (
                      <>
                        <span aria-hidden="true">·</span>
                        <span className="inline-flex items-center gap-1 font-medium text-[#579FFF]">
                          <Pin className="w-3 h-3" aria-hidden="true" />
                          À la une
                        </span>
                      </>
                    )}
                    {site.is_mine && (
                      <>
                        <span aria-hidden="true">·</span>
                        <span className="inline-flex items-center gap-1 font-medium text-[#579FFF]">
                          <Sparkles className="w-3 h-3" aria-hidden="true" />
                          Projet de Sitocarré
                        </span>
                      </>
                    )}
                  </div>

                  <h1 className="mt-1.5 font-display text-2xl sm:text-4xl font-bold tracking-tight text-balance">
                    {site.name}
                  </h1>
                </div>
              </div>

              {isSponsored ? (
                <span className="inline-flex items-center rounded-xl border border-[#579FFF]/25 bg-[#579FFF]/10 px-3 py-1.5 text-xs font-semibold text-[#357EDB] dark:text-[#8DBBFF] whitespace-nowrap shrink-0">
                  Sponsorisé
                </span>
              ) : pricingInfo && (
                <span
                  className={`inline-flex items-center rounded-xl border px-3 py-1.5 text-xs font-semibold whitespace-nowrap shrink-0 ${pricingInfo.badgeClass}`}
                >
                  {pricingInfo.label}
                </span>
              )}
            </div>

            {site.description_short && (
              <p className="text-base sm:text-lg font-medium leading-relaxed text-[#1F2937] dark:text-[#E8EDF2] rounded-2xl bg-[#E8EDF2]/55 dark:bg-white/[0.035] p-4 sm:p-5">
                {site.description_short}
              </p>
            )}

            {site.description_long && (
              <div className="text-sm sm:text-base leading-8 text-[#334155] dark:text-[#CBD5E1] whitespace-pre-line">
                {site.description_long}
              </div>
            )}

            {site.tags && site.tags.length > 0 && (
              <div className="pt-2">
                <h2 className="text-xs font-semibold uppercase tracking-wider text-[#64748B] dark:text-[#94A3B8] mb-3">
                  Mots-clés
                </h2>
                <div className="flex flex-wrap items-center gap-2 text-xs font-medium text-[#1F1F1F]/75 dark:text-[#E5E5E5]/75">
                  {site.tags.map((tag, idx) => (
                    <span key={`${tag}-${idx}`} className="rounded-full border border-[#579FFF]/20 bg-[#579FFF]/[0.08] px-3 py-1.5 text-[#357EDB] dark:text-[#9CC5FF]">#{tag}</span>
                  ))}
                </div>
              </div>
            )}

            {site.owner_contacts && Object.values(site.owner_contacts).some((value) => Boolean(value?.trim())) && (
              <section className="pt-6 border-t border-[#1F1F1F]/10 dark:border-white/10 space-y-4">
                <h2 className="text-sm font-semibold tracking-tight">Contacter le propriétaire</h2>
                <div className="flex flex-wrap gap-2">
                  {site.owner_contacts.whatsapp.trim() && <a href={buildWhatsAppUrl(site.owner_contacts.whatsapp)} target="_blank" rel="noopener noreferrer" className="rounded-xl border border-[#1F2937]/15 dark:border-white/15 bg-transparent px-4 py-2.5 text-xs font-semibold transition-all hover:border-[#579FFF] hover:bg-[#579FFF]/10 hover:text-[#579FFF]">WhatsApp</a>}
                  {site.owner_contacts.email.trim() && <a href={`mailto:${site.owner_contacts.email.trim()}`} className="rounded-xl border border-[#1F2937]/15 dark:border-white/15 bg-transparent px-4 py-2.5 text-xs font-semibold transition-all hover:border-[#579FFF] hover:bg-[#579FFF]/10 hover:text-[#579FFF]">Email</a>}
                  {site.owner_contacts.website.trim() && <a href={sanitizeHref(site.owner_contacts.website)} target="_blank" rel="noopener noreferrer" className="rounded-xl border border-[#1F2937]/15 dark:border-white/15 bg-transparent px-4 py-2.5 text-xs font-semibold transition-all hover:border-[#579FFF] hover:bg-[#579FFF]/10 hover:text-[#579FFF]">Site du propriétaire</a>}
                  {site.owner_contacts.facebook.trim() && <a href={sanitizeHref(site.owner_contacts.facebook)} target="_blank" rel="noopener noreferrer" className="rounded-xl border border-[#1F2937]/15 dark:border-white/15 bg-transparent px-4 py-2.5 text-xs font-semibold transition-all hover:border-[#579FFF] hover:bg-[#579FFF]/10 hover:text-[#579FFF]">Facebook</a>}
                  {site.owner_contacts.instagram.trim() && <a href={sanitizeHref(site.owner_contacts.instagram)} target="_blank" rel="noopener noreferrer" className="rounded-xl border border-[#1F2937]/15 dark:border-white/15 bg-transparent px-4 py-2.5 text-xs font-semibold transition-all hover:border-[#579FFF] hover:bg-[#579FFF]/10 hover:text-[#579FFF]">Instagram</a>}
                  {site.owner_contacts.tiktok.trim() && <a href={sanitizeHref(site.owner_contacts.tiktok)} target="_blank" rel="noopener noreferrer" className="rounded-xl border border-[#1F2937]/15 dark:border-white/15 bg-transparent px-4 py-2.5 text-xs font-semibold transition-all hover:border-[#579FFF] hover:bg-[#579FFF]/10 hover:text-[#579FFF]">TikTok</a>}
                  {site.owner_contacts.telegram.trim() && <a href={sanitizeHref(site.owner_contacts.telegram.startsWith('https://') ? site.owner_contacts.telegram : `https://t.me/${site.owner_contacts.telegram.replace(/^@/, '')}`)} target="_blank" rel="noopener noreferrer" className="rounded-xl border border-[#1F2937]/15 dark:border-white/15 bg-transparent px-4 py-2.5 text-xs font-semibold transition-all hover:border-[#579FFF] hover:bg-[#579FFF]/10 hover:text-[#579FFF]">Telegram</a>}
                  {site.owner_contacts.other.trim() && <a href={sanitizeHref(site.owner_contacts.other)} target="_blank" rel="noopener noreferrer" className="rounded-xl border border-[#1F2937]/15 dark:border-white/15 bg-transparent px-4 py-2.5 text-xs font-semibold transition-all hover:border-[#579FFF] hover:bg-[#579FFF]/10 hover:text-[#579FFF]">Autre contact</a>}
                </div>
              </section>
            )}

            <div className="pt-6 border-t border-[#1F1F1F]/10 dark:border-white/10 flex flex-col-reverse sm:flex-row sm:items-center sm:justify-between gap-3">
              <button
                type="button"
                onClick={onNavigateHome}
                className="inline-flex items-center gap-2 px-5 py-3 rounded-xl border border-[#1F2937]/15 dark:border-white/15 text-sm font-semibold hover:border-[#579FFF] hover:bg-[#579FFF]/10 hover:text-[#579FFF] transition-all cursor-pointer"
              >
                <ArrowLeft className="w-4 h-4" aria-hidden="true" />
                <span>Retour</span>
              </button>

              <a
                href={sanitizeHref(site.url)}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-2 px-6 py-3.5 rounded-xl bg-[#579FFF] text-white text-sm font-semibold shadow-lg shadow-[#579FFF]/20 hover:bg-[#438BE8] hover:shadow-xl transition-all whitespace-nowrap"
              >
                <span>Visiter le site</span>
                <ExternalLink className="w-4 h-4" aria-hidden="true" />
              </a>
            </div>
          </article>
        )}
      </main>
    </div>
  );
}
