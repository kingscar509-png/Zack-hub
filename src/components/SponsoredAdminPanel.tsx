import { useEffect, useState } from 'react';
import { Check, Copy, ExternalLink, Plus, RefreshCw, Save } from 'lucide-react';
import { FIREBASE_CONSOLE_RULES_URL, fetchSponsoredSitesForAdmin, renewSponsoredSite, saveSponsoredSite } from '../lib/firebase';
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
  const [selectedSponsorId, setSelectedSponsorId] = useState<string | null>(null);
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
    setSelectedSponsorId(site.id);
    setEditingId(site.id);
    setPaymentConfirmed(false);
    setDraft({
      name: site.name, url: site.url, description: site.description, image_url: site.image_url,
      category: site.category, plan: site.plan, contacts: contactsFrom(site),
    });
    setFeedback(null);
  };

  const cancelEdit = () => { setSelectedSponsorId(null); setEditingId(null); setDraft(emptyDraft()); setPaymentConfirmed(false); };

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

  const selectedSponsor = items.find((item) => item.id === selectedSponsorId);
  const isCreating = selectedSponsorId === 'new';
  const showEditor = isCreating || editingId !== null;

  return (
    <section className="rounded-2xl border border-[#579FFF]/25 bg-white dark:bg-[#191919] p-5 sm:p-6 space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="font-display text-xl font-semibold">Visibilité payante</h2>
          <p className="mt-1 text-xs text-[#1F1F1F]/60 dark:text-[#E5E5E5]/60">Chaque sponsor dispose maintenant de sa propre fiche de gestion.</p>
        </div>
        {selectedSponsorId && <button type="button" onClick={cancelEdit} className="rounded-lg border px-3 py-2 text-sm">Retour à la liste</button>}
        {!selectedSponsorId && <button type="button" onClick={() => { setDraft(emptyDraft()); setEditingId(null); setPaymentConfirmed(false); setFeedback(null); setSelectedSponsorId('new'); }} className="inline-flex items-center gap-2 rounded-lg bg-[#579FFF] px-3 py-2 text-sm font-semibold text-white"><Plus className="h-4 w-4" /> Nouvelle fiche</button>}
      </div>

      {feedback && <p role="status" className="rounded-lg border border-[#579FFF]/20 bg-[#579FFF]/10 p-3 text-sm">{feedback}</p>}
      {feedback && /permission|insufficient/i.test(feedback) && <div className="flex flex-wrap gap-2"><button type="button" onClick={async () => { try { await navigator.clipboard.writeText(FIRESTORE_RULES_TEXT); setRulesCopied(true); } catch { setRulesCopied(false); } }} className="inline-flex items-center gap-1.5 rounded-lg bg-[#579FFF] px-3 py-2 text-xs font-semibold text-white">{rulesCopied ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}{rulesCopied ? 'Règles copiées' : 'Copier les règles Firebase'}</button><a href={FIREBASE_CONSOLE_RULES_URL} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1.5 rounded-lg border px-3 py-2 text-xs font-semibold">Ouvrir les règles Firebase <ExternalLink className="h-3.5 w-3.5" /></a></div>}

      {loading ? <p className="py-8 text-center text-sm">Chargement des sponsors...</p> : null}

      {!loading && !selectedSponsorId && (
        <div className="space-y-3">
          <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
            <div className="rounded-xl bg-[#579FFF]/[0.08] p-3"><p className="text-xs opacity-65">Total sponsors</p><p className="mt-1 text-xl font-bold">{items.length}</p></div>
            <div className="rounded-xl bg-[#579FFF]/[0.08] p-3"><p className="text-xs opacity-65">Actifs</p><p className="mt-1 text-xl font-bold">{items.filter((item) => item.status === 'active').length}</p></div>
            <div className="rounded-xl bg-[#579FFF]/[0.08] p-3 col-span-2 sm:col-span-1"><p className="text-xs opacity-65">Expirés</p><p className="mt-1 text-xl font-bold">{items.filter((item) => item.status !== 'active').length}</p></div>
          </div>
          {items.length === 0 ? <div className="rounded-xl border border-dashed p-8 text-center text-sm opacity-65">Aucun sponsor enregistré. Crée une première fiche pour commencer.</div> : items.map((site) => (
            <article key={site.id} className="flex flex-col sm:flex-row sm:items-center gap-3 rounded-xl border border-[#1F1F1F]/10 dark:border-[#E5E5E5]/10 p-4">
              <div className="min-w-0 flex-1">
                <h3 className="font-semibold text-sm">{site.name}</h3>
                <p className="mt-1 text-xs opacity-65">{SPONSOR_PLANS[site.plan].label} · {SPONSOR_PLANS[site.plan].price} HTG / 30 jours</p>
                <p className="mt-1 text-xs opacity-55">{site.status === 'active' ? 'Actif' : 'Expiré'} · Expiration : {site.expires_at.toLocaleDateString('fr-FR')}</p>
              </div>
              <button type="button" onClick={() => setSelectedSponsorId(site.id)} className="inline-flex items-center justify-center gap-2 rounded-lg bg-[#579FFF] px-4 py-2.5 text-xs font-semibold text-white">Ouvrir la fiche <ExternalLink className="h-3.5 w-3.5" /></button>
            </article>
          ))}
        </div>
      )}

      {!loading && selectedSponsorId && !showEditor && selectedSponsor && (
        <div className="space-y-4">
          <div className="rounded-2xl border border-[#579FFF]/25 bg-[#579FFF]/[0.05] p-5 space-y-3">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div><p className="text-xs font-semibold uppercase tracking-wide text-[#579FFF]">Fiche sponsor individuelle</p><h3 className="mt-1 text-xl font-bold">{selectedSponsor.name}</h3><p className="mt-1 text-xs opacity-65">{selectedSponsor.category}</p></div>
              <span className={`rounded-full px-3 py-1 text-xs font-semibold ${selectedSponsor.status === 'active' ? 'bg-emerald-500/10 text-emerald-600' : 'bg-amber-500/10 text-amber-600'}`}>{selectedSponsor.status === 'active' ? 'Actif' : 'Expiré'}</span>
            </div>
            <p className="text-sm leading-relaxed">{selectedSponsor.description || 'Aucune description renseignée.'}</p>
            <a href={selectedSponsor.url} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-2 text-sm font-medium text-[#579FFF] break-all">Visiter le site <ExternalLink className="h-4 w-4 shrink-0" /></a>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div className="rounded-xl border p-4"><p className="text-xs opacity-60">Forfait</p><p className="mt-1 font-semibold">{SPONSOR_PLANS[selectedSponsor.plan].label}</p><p className="text-xs opacity-60">{SPONSOR_PLANS[selectedSponsor.plan].price} HTG / 30 jours</p></div>
            <div className="rounded-xl border p-4"><p className="text-xs opacity-60">Période</p><p className="mt-1 text-sm font-semibold">Début : {selectedSponsor.starts_at.toLocaleDateString('fr-FR')}</p><p className="text-sm">Fin : {selectedSponsor.expires_at.toLocaleDateString('fr-FR')}</p></div>
          </div>
          <div className="rounded-xl border p-4 space-y-2"><h4 className="text-sm font-semibold">Coordonnées publiques du propriétaire</h4>{contactFields.map((field) => selectedSponsor.contacts?.[field.key] ? <p key={field.key} className="text-xs"><span className="font-medium">{field.label} :</span> {selectedSponsor.contacts[field.key]}</p> : null)}{!contactFields.some((field) => selectedSponsor.contacts?.[field.key]) && <p className="text-xs opacity-60">Aucun contact renseigné.</p>}</div>
          <div className="flex flex-wrap gap-2">
            <button type="button" disabled={busy} onClick={() => startEdit(selectedSponsor)} className="rounded-lg bg-[#579FFF] px-4 py-2.5 text-sm font-semibold text-white">Modifier cette fiche</button>
            <button type="button" disabled={busy} onClick={() => void renew(selectedSponsor)} className="inline-flex items-center gap-2 rounded-lg border border-[#579FFF]/40 px-4 py-2.5 text-sm font-semibold text-[#579FFF]"><RefreshCw className="h-4 w-4" /> Renouveler 30 jours</button>
            <label className="flex items-center gap-2 rounded-lg border px-3 py-2 text-xs">Changer le forfait<select disabled={busy} value={selectedSponsor.plan} onChange={(e) => void changePlan(selectedSponsor, e.target.value as SponsorPlan)} className="max-w-[170px] bg-transparent text-xs">{(Object.keys(SPONSOR_PLANS) as SponsorPlan[]).map((key) => <option key={key} value={key} disabled={selectedSponsor.status === 'active' && SPONSOR_PLANS[key].price < SPONSOR_PLANS[selectedSponsor.plan].price}>{SPONSOR_PLANS[key].label}</option>)}</select></label>
          </div>
        </div>
      )}

      {!loading && selectedSponsorId && !showEditor && !selectedSponsor && <p className="text-sm">Cette fiche sponsor n’existe plus. Retourne à la liste pour actualiser.</p>}

      {!loading && showEditor && (
        <div className="rounded-2xl border border-[#579FFF]/25 p-4 sm:p-5 space-y-4">
          <div><p className="text-xs font-semibold uppercase tracking-wide text-[#579FFF]">{isCreating ? 'Nouvelle fiche' : 'Modification'}</p><h3 className="mt-1 text-lg font-semibold">{isCreating ? 'Ajouter un sponsor' : 'Modifier la fiche de ce sponsor'}</h3></div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <label className="space-y-1 text-xs"><span>Nom du projet / site *</span><input className={fieldClass} value={draft.name} onChange={(e) => updateDraft({ name: e.target.value })} /></label>
            <label className="space-y-1 text-xs"><span>URL de destination *</span><input className={fieldClass} value={draft.url} onChange={(e) => updateDraft({ url: e.target.value })} placeholder="https://..." /></label>
            <label className="space-y-1 text-xs"><span>Catégorie</span><input className={fieldClass} value={draft.category} onChange={(e) => updateDraft({ category: e.target.value })} /></label>
            <label className="space-y-1 text-xs"><span>URL du logo / visuel</span><input className={fieldClass} value={draft.image_url} onChange={(e) => updateDraft({ image_url: e.target.value })} placeholder="https://..." /></label>
          </div>
          <label className="block space-y-1 text-xs"><span>Description</span><textarea className={fieldClass} rows={3} value={draft.description} onChange={(e) => updateDraft({ description: e.target.value })} /></label>
          <label className="block space-y-1 text-xs"><span>Forfait</span><select className={fieldClass} value={draft.plan} onChange={(e) => updateDraft({ plan: e.target.value as SponsorPlan })}>{(Object.keys(SPONSOR_PLANS) as SponsorPlan[]).map((key) => <option key={key} value={key}>{SPONSOR_PLANS[key].label} — {SPONSOR_PLANS[key].price} HTG / 30 jours</option>)}</select></label>
          <div className="space-y-2"><h4 className="text-xs font-semibold">Contacts publics du propriétaire</h4><div className="grid grid-cols-1 sm:grid-cols-2 gap-3">{contactFields.map((field) => <label key={field.key} className="space-y-1 text-xs"><span>{field.label}</span><input className={fieldClass} value={draft.contacts[field.key]} onChange={(e) => updateContact(field.key, e.target.value)} placeholder={field.placeholder} /></label>)}</div><p className="text-[11px] opacity-60">Ne renseigne que les coordonnées que le propriétaire accepte de rendre publiques.</p></div>
          {isCreating && <label className="flex items-start gap-2 text-xs"><input type="checkbox" checked={paymentConfirmed} onChange={(e) => setPaymentConfirmed(e.target.checked)} className="mt-0.5" /><span>J’ai reçu le paiement et vérifié le site. La fiche sera publiée dès l’enregistrement.</span></label>}
          <div className="flex flex-wrap gap-2"><button type="button" disabled={busy} onClick={() => void save()} className="inline-flex items-center gap-2 rounded-lg bg-[#579FFF] px-4 py-2.5 text-sm font-semibold text-white disabled:opacity-60"><Save className="h-4 w-4" />{busy ? 'Enregistrement...' : 'Enregistrer cette fiche'}</button><button type="button" onClick={() => { if (editingId) { setEditingId(null); setDraft(emptyDraft()); setPaymentConfirmed(false); } else cancelEdit(); }} className="rounded-lg border px-4 py-2.5 text-sm">Annuler</button></div>
        </div>
      )}
    </section>
  );
}
