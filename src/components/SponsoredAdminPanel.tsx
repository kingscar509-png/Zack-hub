import { useEffect, useState } from 'react';
import { Check, Copy, ExternalLink, Plus, RefreshCw, Save } from 'lucide-react';
import { FIRESTORE_CONSOLE_RULES_URL, fetchSponsoredSitesForAdmin, renewSponsoredSite, saveSponsoredSite } from '../lib/firebase';
import { FIRESTORE_RULES_TEXT } from '../lib/firestoreRulesText';
import {
  EMPTY_SPONSOR_CONTACTS,
  SPONSOR_PLANS,
  type SponsoredSite,
  type SponsorContacts,
  type SponsorPlan,
} from '../types/hub';

const fieldClass = 'w-full min-w-0 px-3 py-2 rounded-lg border border-[#1F1F1F]/15 dark:border-[#E5E5E5]/15 bg-white dark:bg-[#191919] text-sm focus:outline-none focus:border-[#FF6B35]';

type SponsorDraft = {
  name: string; url: string; description: string; image_url: string; category: string;
  plan: SponsorPlan; contacts: SponsorContacts;
};

const emptyDraft = (): SponsorDraft => ({
  name: '', url: 'https://', description: '', image_url: '', category: 'Autre',
  plan: 'essentiel', contacts: { ...EMPTY_SPONSOR_CONTACTS },
});

function contactsFrom(site: SponsoredSite): SponsorContacts {
  return { ...EMPTY_SPONSOR_CONTACTS, ...site.contacts };
}

export function SponsoredAdminPanel() {
  const [items, setItems] = useState<SponsoredSite[]>([]);
  const [draft, setDraft] = useState<SponsorDraft>(emptyDraft);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [feedback, setFeedback] = useState<string | null>(null);
  const [paymentConfirmed, setPaymentConfirmed] = useState(false);
  const [rulesCopied, setRulesCopied] = useState(false);

  const reload = async () => {
    setLoading(true);
    try {
      setItems(await fetchSponsoredSitesForAdmin());
    } catch (error) {
      setFeedback(error instanceof Error ? error.message : 'Impossible de charger les sponsors.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => { void reload(); }, []);

  const updateDraft = (patch: Partial<SponsorDraft>) => setDraft((prev) => ({ ...prev, ...patch }));
  const updateContact = (key: keyof SponsorContacts, value: string) =>
    setDraft((prev) => ({ ...prev, contacts: { ...prev.contacts, [key]: value } }));

  const startEdit = (site: SponsoredSite) => {
    setEditingId(site.id);
    setPaymentConfirmed(false);
    setDraft({
      name: site.name, url: site.url, description: site.description, image_url: site.image_url,
      category: site.category, plan: site.plan, contacts: contactsFrom(site),
    });
    setFeedback(null);
  };

  const cancelEdit = () => { setEditingId(null); setDraft(emptyDraft()); setPaymentConfirmed(false); };

  const save = async () => {
    if (!draft.name.trim() || !/^https?:\/\//i.test(draft.url.trim())) {
      setFeedback('Ajoute un nom et une URL commençant par https:// ou http://.');
      return;
    }
    const existing = items.find((item) => item.id === editingId);
    if (!existing && !paymentConfirmed) {
      setFeedback('Confirme que le paiement a été reçu et que le site a été vérifié avant sa publication.');
      return;
    }
    if (existing && existing.status === 'active') {
      const oldPrice = SPONSOR_PLANS[existing.plan].price;
      const newPrice = SPONSOR_PLANS[draft.plan].price;
      if (newPrice < oldPrice) {
        setFeedback('La réduction de forfait est autorisée uniquement au renouvellement.');
        return;
      }
      if (newPrice > oldPrice && !window.confirm(`Confirme que le supplément de ${newPrice - oldPrice} HTG a été reçu. La date d’expiration restera inchangée.`)) return;
    }
    setBusy(true); setFeedback(null);
    try {
      const now = new Date();
      await saveSponsoredSite({
        ...(editingId ? { id: editingId } : {}),
        ...draft,
        starts_at: existing?.starts_at || now,
        expires_at: existing?.expires_at || new Date(now.getTime() + 30 * 86400000),
      });
      cancelEdit();
      await reload();
      setFeedback('Fiche sponsor enregistrée. Vérifie le paiement et les informations avant de la rendre publique.');
    } catch (error) {
      setFeedback(error instanceof Error ? error.message : 'Erreur lors de l’enregistrement.');
    } finally { setBusy(false); }
  };

  const renew = async (site: SponsoredSite) => {
    const planPrice = SPONSOR_PLANS[site.plan].price;
    if (!window.confirm(`Confirmer que le paiement de ${planPrice} HTG a été reçu, puis renouveler ${site.name} pour 30 jours ?`)) return;
    setBusy(true); setFeedback(null);
    try {
      await renewSponsoredSite(site);
      await reload();
      setFeedback('Renouvellement enregistré pour 30 jours.');
    } catch (error) {
      setFeedback(error instanceof Error ? error.message : 'Erreur de renouvellement.');
    } finally { setBusy(false); }
  };

  const changePlan = async (site: SponsoredSite, nextPlan: SponsorPlan) => {
    const oldPrice = SPONSOR_PLANS[site.plan].price;
    const newPrice = SPONSOR_PLANS[nextPlan].price;
    if (nextPlan === site.plan) return;
    if (site.status === 'active' && newPrice < oldPrice) {
      setFeedback('La réduction de forfait est autorisée uniquement au renouvellement.');
      return;
    }
    const difference = Math.max(0, newPrice - oldPrice);
    if (!window.confirm(site.status === 'active'
      ? `Confirme que le supplément de ${difference} HTG a été reçu pour passer à ${SPONSOR_PLANS[nextPlan].label}. La date d’expiration ne changera pas.`
      : `Changer le forfait expiré vers ${SPONSOR_PLANS[nextPlan].label} ? Il restera masqué jusqu’au renouvellement.`)) return;
    setBusy(true); setFeedback(null);
    try {
      await saveSponsoredSite({
        id: site.id, name: site.name, url: site.url, description: site.description,
        image_url: site.image_url, category: site.category, plan: nextPlan,
        contacts: contactsFrom(site), starts_at: site.starts_at, expires_at: site.expires_at,
      });
      await reload();
      setFeedback('Forfait mis à jour.');
    } catch (error) {
      setFeedback(error instanceof Error ? error.message : 'Erreur de changement de forfait.');
    } finally { setBusy(false); }
  };

  const contactFields: { key: keyof SponsorContacts; label: string; placeholder: string }[] = [
    { key: 'whatsapp', label: 'WhatsApp', placeholder: '+509...' },
    { key: 'email', label: 'Email', placeholder: 'contact@exemple.com' },
    { key: 'website', label: 'Site officiel', placeholder: 'https://...' },
    { key: 'facebook', label: 'Facebook', placeholder: 'Lien du profil / page' },
    { key: 'instagram', label: 'Instagram', placeholder: 'Lien du compte' },
    { key: 'tiktok', label: 'TikTok', placeholder: 'Lien du compte' },
    { key: 'telegram', label: 'Telegram', placeholder: 'Lien ou nom public' },
    { key: 'other', label: 'Autre lien de contact', placeholder: 'https://...' },
  ];

  return (
    <section className="rounded-2xl border border-[#FF6B35]/25 bg-white dark:bg-[#191919] p-5 sm:p-6 space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="font-display text-xl font-semibold">Sites sponsorisés</h2>
          <p className="mt-1 text-xs text-[#1F1F1F]/60 dark:text-[#E5E5E5]/60">Paiements, publication et renouvellements manuels · durée de 30 jours</p>
        </div>
        <button type="button" onClick={cancelEdit} className="inline-flex items-center gap-2 px-3 py-2 rounded-lg border text-sm hover:border-[#FF6B35]">
          <Plus className="w-4 h-4" /> Nouvelle fiche
        </button>
      </div>

      {feedback && <p role="status" className="rounded-lg bg-[#FF6B35]/10 border border-[#FF6B35]/20 p-3 text-sm">{feedback}</p>}
      {feedback && /permission|insufficient/i.test(feedback) && <div className="flex flex-wrap gap-2"><button type="button" onClick={async () => { try { await navigator.clipboard.writeText(FIRESTORE_RULES_TEXT); setRulesCopied(true); } catch { setRulesCopied(false); } }} className="inline-flex items-center gap-1.5 rounded-lg bg-[#FF6B35] px-3 py-2 text-xs font-semibold text-white">{rulesCopied ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}{rulesCopied ? 'Règles copiées' : 'Copier les règles Firebase'}</button><a href={FIRESTORE_CONSOLE_RULES_URL} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1.5 rounded-lg border px-3 py-2 text-xs font-semibold">Ouvrir les règles Firebase <ExternalLink className="w-3.5 h-3.5" /></a></div>}

      <div className="rounded-xl border border-[#1F1F1F]/10 dark:border-[#E5E5E5]/10 p-4 space-y-4">
        <h3 className="font-semibold text-sm">{editingId ? 'Modifier le sponsor' : 'Ajouter un sponsor'}</h3>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <label className="text-xs space-y-1"><span>Nom du projet / site *</span><input className={fieldClass} value={draft.name} onChange={(e) => updateDraft({ name: e.target.value })} /></label>
          <label className="text-xs space-y-1"><span>URL de destination *</span><input className={fieldClass} value={draft.url} onChange={(e) => updateDraft({ url: e.target.value })} placeholder="https://..." /></label>
          <label className="text-xs space-y-1"><span>Catégorie</span><input className={fieldClass} value={draft.category} onChange={(e) => updateDraft({ category: e.target.value })} /></label>
          <label className="text-xs space-y-1"><span>URL du logo / visuel (facultatif)</span><input className={fieldClass} value={draft.image_url} onChange={(e) => updateDraft({ image_url: e.target.value })} placeholder="https://..." /></label>
        </div>
        <label className="block text-xs space-y-1"><span>Description</span><textarea className={fieldClass} rows={3} value={draft.description} onChange={(e) => updateDraft({ description: e.target.value })} /></label>
        <label className="block text-xs space-y-1"><span>Forfait</span><select className={fieldClass} value={draft.plan} onChange={(e) => updateDraft({ plan: e.target.value as SponsorPlan })}>{(Object.keys(SPONSOR_PLANS) as SponsorPlan[]).map((key) => <option key={key} value={key}>{SPONSOR_PLANS[key].label} — {SPONSOR_PLANS[key].price} HTG / 30 jours</option>)}</select></label>
        <div className="space-y-2">
          <h4 className="text-xs font-semibold">Contacts publics du propriétaire (facultatifs)</h4>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            {contactFields.map((field) => <label key={field.key} className="text-xs space-y-1"><span>{field.label}</span><input className={fieldClass} value={draft.contacts[field.key]} onChange={(e) => updateContact(field.key, e.target.value)} placeholder={field.placeholder} /></label>)}
          </div>
          <p className="text-[11px] text-[#1F1F1F]/55 dark:text-[#E5E5E5]/55">Ne renseigne que les coordonnées que le propriétaire accepte de rendre publiques.</p>
        </div>
        {!editingId && <label className="flex items-start gap-2 text-xs"><input type="checkbox" checked={paymentConfirmed} onChange={(e) => setPaymentConfirmed(e.target.checked)} className="mt-0.5" /><span>J’ai reçu le paiement et vérifié le site. La fiche sera publiée dès l’enregistrement.</span></label>}
        <div className="flex flex-wrap gap-2">
          <button type="button" disabled={busy} onClick={() => void save()} className="inline-flex items-center gap-2 rounded-lg bg-[#FF6B35] px-4 py-2 text-sm font-semibold text-white disabled:opacity-60"><Save className="w-4 h-4" />{busy ? 'Enregistrement...' : 'Enregistrer la fiche'}</button>
          {editingId && <button type="button" onClick={cancelEdit} className="rounded-lg border px-4 py-2 text-sm">Annuler</button>}
        </div>
      </div>

      <div className="space-y-3">
        {loading ? <p className="text-sm">Chargement des sponsors...</p> : items.length === 0 ? <p className="text-sm text-[#1F1F1F]/60 dark:text-[#E5E5E5]/60">Aucun sponsor enregistré pour le moment.</p> : items.map((site) => (
          <article key={site.id} className="rounded-xl border border-[#1F1F1F]/10 dark:border-[#E5E5E5]/10 p-4 space-y-3">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div className="min-w-0"><h3 className="font-semibold text-sm">{site.name}</h3><p className="text-xs mt-1">{SPONSOR_PLANS[site.plan].label} · {SPONSOR_PLANS[site.plan].price} HTG · {site.status === 'active' ? 'Actif' : 'Expiré'}</p><p className="text-xs text-[#1F1F1F]/55 dark:text-[#E5E5E5]/55">Expire le {site.expires_at.toLocaleDateString('fr-FR')}</p></div>
              <a href={site.url} target="_blank" rel="noopener noreferrer" className="text-xs text-[#FF6B35] inline-flex items-center gap-1"><ExternalLink className="w-3 h-3" /> Vérifier le site</a>
            </div>
            <div className="flex flex-wrap gap-2">
              <button type="button" disabled={busy} onClick={() => startEdit(site)} className="rounded-lg border px-3 py-1.5 text-xs">Modifier</button>
              <button type="button" disabled={busy} onClick={() => void renew(site)} className="rounded-lg border border-[#FF6B35]/30 px-3 py-1.5 text-xs text-[#FF6B35]"><RefreshCw className="inline w-3 h-3 mr-1" />Renouveler 30 jours</button>
              <select aria-label={`Changer le forfait de ${site.name}`} disabled={busy} value={site.plan} onChange={(e) => void changePlan(site, e.target.value as SponsorPlan)} className="rounded-lg border bg-transparent px-2 py-1.5 text-xs">{(Object.keys(SPONSOR_PLANS) as SponsorPlan[]).map((key) => <option key={key} value={key} disabled={site.status === 'active' && SPONSOR_PLANS[key].price < SPONSOR_PLANS[site.plan].price}>{SPONSOR_PLANS[key].label} — {SPONSOR_PLANS[key].price} HTG</option>)}</select>
            </div>
          </article>
        ))}
      </div>
    </section>
  );
}
