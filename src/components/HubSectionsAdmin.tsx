import { useEffect, useState } from 'react';
import { Check, Copy, ExternalLink, Save } from 'lucide-react';
import { FIREBASE_CONSOLE_RULES_URL, fetchHubSectionsForAdmin, saveHubSections } from '../lib/firebase';
import { FIRESTORE_RULES_TEXT } from '../lib/firestoreRulesText';
import { DEFAULT_ESSENTIAL_CATEGORIES, FIXED_CATEGORIES, type HubSections, type HubSite } from '../types/hub';

interface HubSectionsAdminProps { sites: HubSite[]; }

function fallbackSections(sites: HubSite[]): HubSections {
  const pinned = sites.filter((site) => site.pinned && !site.id.startsWith('temp-'));
  return { featured_site_id: pinned[0]?.id ?? '', pepite_site_ids: pinned.map((site) => site.id), essential_categories: [...DEFAULT_ESSENTIAL_CATEGORIES] };
}

export function HubSectionsAdmin({ sites }: HubSectionsAdminProps) {
  const [sections, setSections] = useState<HubSections>(() => fallbackSections(sites));
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [hasStoredConfig, setHasStoredConfig] = useState(false);
  const [dirty, setDirty] = useState(false);
  const [message, setMessage] = useState<{ type: 'success' | 'error'; text: string } | null>(null);
  const [rulesCopied, setRulesCopied] = useState(false);

  useEffect(() => {
    let active = true;
    fetchHubSectionsForAdmin().then((config) => {
      if (!active) return;
      setHasStoredConfig(Boolean(config));
      setSections(config ?? fallbackSections(sites));
    }).catch((error) => {
      if (!active) return;
      setHasStoredConfig(false);
      setSections(fallbackSections(sites));
      setMessage({ type: 'error', text: error instanceof Error ? error.message : 'Impossible de lire la configuration des sections.' });
    }).finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, []);

  useEffect(() => {
    if (!hasStoredConfig && !dirty) setSections(fallbackSections(sites));
  }, [sites, hasStoredConfig, dirty]);

  const availableCategories = FIXED_CATEGORIES.filter((category) => category !== 'Autre' && category !== 'Mes projets');
  const validSites = sites.filter((site) => !site.id.startsWith('temp-'));
  const updateSections = (patch: Partial<HubSections>) => {
    setSections((current) => ({ ...current, ...patch }));
    setDirty(true);
    setMessage(null);
  };
  const togglePepiteSite = (siteId: string) => {
    updateSections({ pepite_site_ids: sections.pepite_site_ids.includes(siteId)
      ? sections.pepite_site_ids.filter((id) => id !== siteId)
      : [...sections.pepite_site_ids, siteId] });
  };
  const toggleCategory = (category: string) => {
    updateSections({ essential_categories: sections.essential_categories.includes(category)
      ? sections.essential_categories.filter((item) => item !== category)
      : [...sections.essential_categories, category] });
  };
  const handleCopyRules = async () => {
    try {
      await navigator.clipboard.writeText(FIRESTORE_RULES_TEXT);
      setRulesCopied(true);
      window.setTimeout(() => setRulesCopied(false), 2000);
    } catch { setRulesCopied(false); }
  };
  const handleSave = async () => {
    setSaving(true);
    setMessage(null);
    const validIds = new Set(validSites.map((site) => site.id));
    const cleanSections: HubSections = {
      featured_site_id: validIds.has(sections.featured_site_id) ? sections.featured_site_id : '',
      pepite_site_ids: sections.pepite_site_ids.filter((id) => validIds.has(id)).slice(0, 100),
      essential_categories: sections.essential_categories.filter((category) => availableCategories.includes(category as typeof availableCategories[number])).slice(0, 22),
    };
    try {
      await saveHubSections(cleanSections);
      setSections(cleanSections);
      setHasStoredConfig(true);
      setDirty(false);
      setMessage({ type: 'success', text: 'Les sections de la page d’accueil ont été enregistrées.' });
    } catch (error) {
      setMessage({ type: 'error', text: error instanceof Error ? error.message : 'Impossible d’enregistrer. Vérifiez les règles Firestore de hub_config/sections.' });
    } finally { setSaving(false); }
  };
  const selectedFeatured = validSites.some((site) => site.id === sections.featured_site_id) ? sections.featured_site_id : '';
  const savePart = async (part: 'featured' | 'pepites' | 'categories') => {
    setSaving(true);
    setMessage(null);
    const validIds = new Set(validSites.map((site) => site.id));
    const nextConfig: HubSections = {
      featured_site_id: part === 'featured' ? (validIds.has(sections.featured_site_id) ? sections.featured_site_id : '') : sections.featured_site_id,
      pepite_site_ids: part === 'pepites' ? sections.pepite_site_ids.filter((id) => validIds.has(id)).slice(0, 100) : sections.pepite_site_ids,
      essential_categories: part === 'categories' ? sections.essential_categories.filter((category) => availableCategories.includes(category as typeof availableCategories[number])).slice(0, 22) : sections.essential_categories,
    };
    try {
      await saveHubSections(nextConfig);
      setSections(nextConfig);
      setHasStoredConfig(true);
      setDirty(false);
      const labels = { featured: 'La pépite à découvrir', pepites: 'Les pépites du web haïtien', categories: 'Les sites essentiels par besoin' };
      setMessage({ type: 'success', text: labels[part] + ' : modifications enregistrées.' });
    } catch (error) {
      setMessage({ type: 'error', text: error instanceof Error ? error.message : 'Impossible d’enregistrer cette section. Vérifiez les règles Firestore.' });
    } finally { setSaving(false); }
  };


  return (
    <details className="rounded-xl border border-[#FF6B35]/25 bg-white dark:bg-[#191919] p-3.5">
      <summary className="cursor-pointer list-none flex items-center justify-between gap-3 text-sm font-semibold text-[#FF6B35]">Gestion des sections de la page d’accueil <span className="text-xs opacity-60">Ouvrir</span></summary>
      <div className="pt-4 space-y-5">
        <p className="text-xs leading-relaxed text-[#1F1F1F]/65 dark:text-[#E5E5E5]/65">Choisissez indépendamment la pépite à découvrir, les sites de la sélection et les catégories essentielles. Ces choix ne changent pas le catalogue ni le statut « épinglé ».</p>
        <div className="rounded-xl border border-[#579FFF]/20 p-4 space-y-3">
          <label htmlFor="hub-featured-site" className="block text-sm font-semibold">La pépite à découvrir</label>
          <select id="hub-featured-site" value={selectedFeatured} onChange={(event) => updateSections({ featured_site_id: event.target.value })} disabled={loading || validSites.length === 0} className="w-full rounded-xl border border-[#1F1F1F]/15 dark:border-[#E5E5E5]/15 bg-[#FAFAF8] dark:bg-[#121212] px-3 py-2.5 text-sm focus:outline-none focus:border-[#FF6B35]">
            <option value="">Aucune pépite mise en avant</option>
            {validSites.map((site) => <option key={site.id} value={site.id}>{site.name}</option>)}
          </select>
          <button type="button" onClick={() => void savePart('featured')} disabled={loading || saving} className="rounded-lg bg-[#579FFF] px-3 py-2 text-xs font-semibold text-white disabled:opacity-50">{saving ? 'Enregistrement…' : 'Enregistrer cette pépite'}</button>
        </div>
        <div className="rounded-xl border border-[#579FFF]/20 p-4 space-y-3">
          <div><h3 className="text-sm font-semibold">Les pépites du web haïtien</h3><p className="text-xs text-[#1F1F1F]/55 dark:text-[#E5E5E5]/55">Sélection multiple, indépendante du bouton « Épingler ».</p></div>
          <div className="max-h-64 overflow-y-auto rounded-xl border border-[#1F1F1F]/10 dark:border-[#E5E5E5]/10 p-3 space-y-2">
            {validSites.length === 0 ? <p className="text-xs text-[#1F1F1F]/55 dark:text-[#E5E5E5]/55">Ajoutez d’abord des sites au catalogue.</p> : validSites.map((site) => (
              <label key={site.id} className="flex items-start gap-2.5 text-sm">
                <input type="checkbox" checked={sections.pepite_site_ids.includes(site.id)} onChange={() => togglePepiteSite(site.id)} disabled={loading} className="mt-0.5 accent-[#FF6B35]" />
                <span className="min-w-0"><span className="block font-medium">{site.name}</span><span className="block text-xs text-[#1F1F1F]/55 dark:text-[#E5E5E5]/55">{site.category}</span></span>
              </label>
            ))}
          </div>
          <button type="button" onClick={() => void savePart('pepites')} disabled={loading || saving} className="rounded-lg bg-[#579FFF] px-3 py-2 text-xs font-semibold text-white disabled:opacity-50">{saving ? 'Enregistrement…' : 'Enregistrer cette sélection'}</button>
        </div>
        <div className="rounded-xl border border-[#579FFF]/20 p-4 space-y-3">
          <div><h3 className="text-sm font-semibold">Sites essentiels par besoin</h3><p className="text-xs text-[#1F1F1F]/55 dark:text-[#E5E5E5]/55">Choisissez les catégories visibles dans le menu public.</p></div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 rounded-xl border border-[#1F1F1F]/10 dark:border-[#E5E5E5]/10 p-3">
            {availableCategories.map((category) => <label key={category} className="flex items-center gap-2 text-sm"><input type="checkbox" checked={sections.essential_categories.includes(category)} onChange={() => toggleCategory(category)} disabled={loading} className="accent-[#FF6B35]" /><span>{category}</span></label>)}
          </div>
          <p className="text-xs text-[#1F1F1F]/55 dark:text-[#E5E5E5]/55">{sections.essential_categories.length} catégorie(s) sélectionnée(s).</p>
          <button type="button" onClick={() => void savePart('categories')} disabled={loading || saving} className="rounded-lg bg-[#579FFF] px-3 py-2 text-xs font-semibold text-white disabled:opacity-50">{saving ? 'Enregistrement…' : 'Enregistrer ces catégories'}</button>
        </div>
        {message && <div role="status" className={`rounded-lg border p-3 text-xs space-y-2 ${message.type === 'error' ? 'border-red-500/25 bg-red-500/10 text-red-700 dark:text-red-300' : 'border-emerald-500/25 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300'}`}>
          <p>{message.text}</p>
          {message.type === 'error' && <div className="flex flex-wrap gap-2">
            <button type="button" onClick={handleCopyRules} className="inline-flex items-center gap-1.5 rounded-lg bg-[#FF6B35] px-3 py-2 text-white font-semibold">{rulesCopied ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}{rulesCopied ? 'Règles copiées' : 'Copier les règles mises à jour'}</button>
            <a href={FIREBASE_CONSOLE_RULES_URL} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1.5 rounded-lg border border-current px-3 py-2 font-semibold">Publier dans Firebase <ExternalLink className="w-3.5 h-3.5" /></a>
          </div>}
        </div>}
      </div>
    </details>
  );
}
