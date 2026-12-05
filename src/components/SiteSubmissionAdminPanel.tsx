import { useEffect, useState } from 'react';
import { ArrowLeft, Check, ExternalLink, MessageCircle, RefreshCw, ShieldCheck, X } from 'lucide-react';
import { publishPaidSiteSubmission, subscribeSiteSubmissionsForAdmin, updateSiteSubmissionAdmin } from '../lib/firebase';
import { sanitizeHref } from '../types/hub';
import type { SiteSubmission, SiteSubmissionStatus } from '../types/siteSubmission';

const statusLabels: Record<SiteSubmissionStatus, string> = {
  pending_review: 'À évaluer',
  payment_due: 'Paiement à demander',
  payment_submitted: 'Paiement signalé',
  payment_verified: 'Paiement vérifié',
  published: 'Publié',
  needs_changes: 'Corrections demandées',
  rejected: 'Refusé',
};

const statusStyle = (status: SiteSubmissionStatus) => status === 'published' || status === 'payment_verified'
  ? 'bg-emerald-500/10 text-emerald-700 dark:text-emerald-300'
  : status === 'rejected'
    ? 'bg-red-500/10 text-red-600'
    : 'bg-[#FF6B35]/10 text-[#FF6B35]';

export function SiteSubmissionAdminPanel() {
  const [items, setItems] = useState<SiteSubmission[]>([]);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [notes, setNotes] = useState<Record<string, string>>({});
  const [busyId, setBusyId] = useState<string | null>(null);
  const [error, setError] = useState('');
  const [feedback, setFeedback] = useState('');

  useEffect(() => subscribeSiteSubmissionsForAdmin(setItems, (err) => setError(err instanceof Error ? err.message : 'Impossible de charger les demandes.')), []);

  const selectedItem = items.find((item) => item.id === selectedId) ?? null;
  const run = async (item: SiteSubmission, status: SiteSubmissionStatus, note?: string) => {
    setBusyId(item.id); setError(''); setFeedback('');
    try {
      await updateSiteSubmissionAdmin(item.id, status, note ?? notes[item.id] ?? item.adminNote);
      setFeedback('Demande mise à jour : ' + statusLabels[status]);
    } catch (err) { setError(err instanceof Error ? err.message : 'Action impossible.'); }
    finally { setBusyId(null); }
  };

  const publish = async (item: SiteSubmission) => {
    setBusyId(item.id); setError(''); setFeedback('');
    try {
      const id = await publishPaidSiteSubmission(item);
      setFeedback('Site publié dans le catalogue (référence ' + id + ').');
    } catch (err) { setError(err instanceof Error ? err.message : 'Publication impossible.'); }
    finally { setBusyId(null); }
  };

  return <section className="space-y-4">
    <div className="flex flex-wrap items-center justify-between gap-3">
      <div><h2 className="text-lg font-semibold">Demandes de référencement</h2><p className="text-xs opacity-65">{selectedItem ? 'Fiche détaillée de la demande sélectionnée.' : 'Ouvrez une demande pour consulter les informations et effectuer les actions.'}</p></div>
      <span className="rounded-full bg-[#FF6B35]/10 px-3 py-1.5 text-xs font-semibold text-[#FF6B35]">{items.filter((item) => item.status !== 'published' && item.status !== 'rejected').length} à traiter</span>
    </div>
    {error && <p role="alert" className="rounded-xl bg-red-500/10 p-3 text-sm text-red-600">{error}</p>}
    {feedback && <p role="status" className="rounded-xl bg-emerald-500/10 p-3 text-sm text-emerald-700 dark:text-emerald-300">{feedback}</p>}
    {selectedItem ? <article className="rounded-2xl border border-[#1F1F1F]/10 dark:border-[#E5E5E5]/10 bg-white dark:bg-[#191919] p-4 sm:p-5 space-y-4">
      <button type="button" onClick={() => { setSelectedId(null); setError(''); setFeedback(''); }} className="inline-flex items-center gap-2 rounded-xl border px-3 py-2 text-xs font-medium hover:border-[#FF6B35]"><ArrowLeft className="h-4 w-4"/> Retour aux demandes</button>
      <div className="flex flex-wrap items-start justify-between gap-2"><div><h3 className="text-xl font-semibold">{selectedItem.name}</h3><p className="mt-1 text-xs opacity-60">{selectedItem.category} · {selectedItem.pricing} · {selectedItem.createdAt.getTime() ? selectedItem.createdAt.toLocaleString() : 'Date en cours'}</p></div><span className={`rounded-full px-2.5 py-1 text-xs font-medium ${statusStyle(selectedItem.status)}`}>{statusLabels[selectedItem.status]}</span></div>
      <div className="space-y-2"><h4 className="text-xs font-semibold uppercase tracking-wide opacity-60">Présentation du site</h4><p className="text-sm leading-6 opacity-85">{selectedItem.description_short}</p>{selectedItem.description_long && <p className="text-sm leading-6 opacity-75">{selectedItem.description_long}</p>}</div>
      <div className="rounded-xl bg-[#FAFAF8] dark:bg-[#121212] p-3 space-y-2"><h4 className="text-xs font-semibold uppercase tracking-wide opacity-60">Propriétaire et contact</h4><p className="text-sm">{selectedItem.ownerEmail}</p><p className="text-sm">{selectedItem.ownerPhone}</p><div className="flex flex-wrap gap-2 text-xs"><a href={sanitizeHref(`mailto:${selectedItem.ownerEmail}`)} className="rounded-lg border px-2.5 py-1.5 hover:border-[#FF6B35]">Envoyer un e-mail</a><a href={`https://wa.me/${selectedItem.ownerPhone.replace(/\\D/g,'')}`} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 rounded-lg border px-2.5 py-1.5 hover:border-[#FF6B35]"><MessageCircle className="h-3.5 w-3.5"/> Contacter sur WhatsApp</a></div></div>
      <div className="flex flex-wrap gap-2 text-xs"><a href={sanitizeHref(selectedItem.url)} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 rounded-lg border px-2.5 py-1.5 hover:border-[#FF6B35]"><ExternalLink className="h-3.5 w-3.5"/> Ouvrir le site soumis</a></div>
      {selectedItem.paymentReference && <p className="rounded-lg bg-[#FAFAF8] dark:bg-[#121212] p-3 text-xs"><span className="font-semibold">Référence de paiement :</span> {selectedItem.paymentReference}</p>}
      <label className="block space-y-1"><span className="text-xs font-medium">Note ou message envoyé au client</span><textarea rows={3} value={notes[selectedItem.id] ?? selectedItem.adminNote} onChange={(e) => setNotes((prev) => ({...prev,[selectedItem.id]:e.target.value}))} className="w-full rounded-xl border border-[#1F1F1F]/15 dark:border-[#E5E5E5]/15 bg-[#FAFAF8] dark:bg-[#121212] px-3 py-2 text-sm outline-none focus:border-[#FF6B35]" placeholder="Ex. Site accepté. Merci de régler les frais de référencement…"/></label>
      <div className="flex flex-wrap gap-2 border-t border-[#1F1F1F]/10 dark:border-[#E5E5E5]/10 pt-3">
        {selectedItem.status === 'pending_review' && <><button type="button" disabled={busyId === selectedItem.id} onClick={() => run(selectedItem,'payment_due',notes[selectedItem.id] || 'Votre site a été accepté après évaluation. Zack vous contactera pour communiquer les frais d’inscription et les modalités de paiement.')} className="inline-flex items-center gap-1.5 rounded-xl bg-[#579FFF] px-3 py-2 text-xs font-semibold text-white disabled:opacity-50"><Check className="h-3.5 w-3.5"/> Accepter le site</button><button type="button" disabled={busyId === selectedItem.id} onClick={() => run(selectedItem,'needs_changes')} className="rounded-xl border px-3 py-2 text-xs font-medium">Demander des corrections</button><button type="button" disabled={busyId === selectedItem.id} onClick={() => run(selectedItem,'rejected')} className="inline-flex items-center gap-1.5 rounded-xl border border-red-500/20 px-3 py-2 text-xs text-red-600"><X className="h-3.5 w-3.5"/> Refuser</button></>}
        {(selectedItem.status === 'needs_changes' || selectedItem.status === 'rejected') && <button type="button" disabled={busyId === selectedItem.id} onClick={() => run(selectedItem,'pending_review','Votre demande est de nouveau en cours d’évaluation.')} className="rounded-xl border px-3 py-2 text-xs">Remettre en évaluation</button>}
        {selectedItem.status === 'payment_submitted' && <button type="button" disabled={busyId === selectedItem.id} onClick={() => run(selectedItem,'payment_verified','Paiement vérifié. La publication peut maintenant être effectuée.')} className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-600 px-3 py-2 text-xs font-semibold text-white disabled:opacity-50"><ShieldCheck className="h-3.5 w-3.5"/> Confirmer le paiement</button>}
        {selectedItem.status === 'payment_due' && <button type="button" disabled={busyId === selectedItem.id} onClick={() => run(selectedItem,'payment_verified','Paiement vérifié manuellement.')} className="inline-flex items-center gap-1.5 rounded-xl border px-3 py-2 text-xs font-medium"><ShieldCheck className="h-3.5 w-3.5"/> Paiement vérifié (manuel)</button>}
        {selectedItem.status === 'payment_verified' && <button type="button" disabled={busyId === selectedItem.id} onClick={() => publish(selectedItem)} className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-600 px-3 py-2 text-xs font-semibold text-white disabled:opacity-50"><Check className="h-3.5 w-3.5"/> Publier dans le catalogue</button>}
        {selectedItem.status !== 'published' && <button type="button" disabled={busyId === selectedItem.id} onClick={() => run(selectedItem,selectedItem.status)} className="inline-flex items-center gap-1.5 rounded-xl border px-3 py-2 text-xs"><RefreshCw className="h-3.5 w-3.5"/> Enregistrer la note</button>}
      </div>
    </article> : items.length === 0 ? <div className="rounded-xl border border-dashed border-[#1F1F1F]/20 dark:border-[#E5E5E5]/20 p-8 text-center"><p className="text-sm font-medium">Aucune demande pour le moment</p><p className="mt-1 text-xs opacity-60">Les demandes envoyées par les clients apparaîtront ici.</p></div> :
      <div className="space-y-2">{items.map((item) => <button key={item.id} type="button" onClick={() => { setSelectedId(item.id); setError(''); setFeedback(''); }} className="w-full rounded-2xl border border-[#1F1F1F]/10 dark:border-[#E5E5E5]/10 bg-white dark:bg-[#191919] p-4 text-left transition hover:border-[#579FFF]/60 hover:shadow-sm"><span className="flex flex-wrap items-start justify-between gap-2"><span><span className="block font-semibold">{item.name}</span><span className="mt-1 block text-xs opacity-60">{item.category} · {item.pricing}</span></span><span className={`rounded-full px-2.5 py-1 text-xs font-medium ${statusStyle(item.status)}`}>{statusLabels[item.status]}</span></span><span className="mt-2 block line-clamp-2 text-sm opacity-75">{item.description_short}</span><span className="mt-3 flex items-center justify-between text-xs opacity-55"><span>{item.createdAt.getTime() ? item.createdAt.toLocaleDateString() : 'Date en cours'}</span><span className="font-semibold text-[#579FFF]">Ouvrir la demande →</span></span></button>)}</div>}
  </section>;
}
