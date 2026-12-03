import { useEffect, useState } from 'react';
import { Check, ExternalLink, MessageCircle, RefreshCw, ShieldCheck, X } from 'lucide-react';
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
  const [notes, setNotes] = useState<Record<string, string>>({});
  const [busyId, setBusyId] = useState<string | null>(null);
  const [error, setError] = useState('');
  const [feedback, setFeedback] = useState('');

  useEffect(() => subscribeSiteSubmissionsForAdmin(setItems, (err) => setError(err instanceof Error ? err.message : 'Impossible de charger les demandes.')), []);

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
    <div className="flex flex-wrap items-center justify-between gap-3"><div><h2 className="text-lg font-semibold">Demandes de référencement</h2><p className="text-xs opacity-65">Évaluer les sites, contacter les propriétaires, vérifier le paiement et publier.</p></div><span className="rounded-full bg-[#FF6B35]/10 px-3 py-1.5 text-xs font-semibold text-[#FF6B35]">{items.filter((item) => item.status !== 'published' && item.status !== 'rejected').length} à traiter</span></div>
    {error && <p role="alert" className="rounded-xl bg-red-500/10 p-3 text-sm text-red-600">{error}</p>}
    {feedback && <p role="status" className="rounded-xl bg-emerald-500/10 p-3 text-sm text-emerald-700 dark:text-emerald-300">{feedback}</p>}
    {items.length === 0 ? <div className="rounded-xl border border-dashed border-[#1F1F1F]/20 dark:border-[#E5E5E5]/20 p-8 text-center"><p className="text-sm font-medium">Aucune demande pour le moment</p><p className="mt-1 text-xs opacity-60">Les demandes envoyées par les clients apparaîtront ici.</p></div> :
      <div className="space-y-3">{items.map((item) => <article key={item.id} className="rounded-2xl border border-[#1F1F1F]/10 dark:border-[#E5E5E5]/10 bg-white dark:bg-[#191919] p-4 sm:p-5 space-y-3">
        <div className="flex flex-wrap items-start justify-between gap-2"><div><h3 className="font-semibold">{item.name}</h3><p className="mt-1 text-xs opacity-60">{item.category} · {item.pricing} · {item.createdAt.getTime() ? item.createdAt.toLocaleString() : 'Date en cours'}</p></div><span className={`rounded-full px-2.5 py-1 text-xs font-medium ${statusStyle(item.status)}`}>{statusLabels[item.status]}</span></div>
        <p className="text-sm leading-5 opacity-80">{item.description_short}</p>
        {item.description_long && <details><summary className="cursor-pointer text-xs font-medium text-[#FF6B35]">Description complète</summary><p className="mt-2 text-sm opacity-75">{item.description_long}</p></details>}
        <div className="flex flex-wrap gap-2 text-xs"><a href={sanitizeHref(item.url)} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 rounded-lg border px-2.5 py-1.5 hover:border-[#FF6B35]"><ExternalLink className="h-3.5 w-3.5"/> Ouvrir le site</a><a href={sanitizeHref(`mailto:${item.ownerEmail}`)} className="rounded-lg border px-2.5 py-1.5 hover:border-[#FF6B35]">{item.ownerEmail}</a><a href={`https://wa.me/${item.ownerPhone.replace(/\D/g,'')}`} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 rounded-lg border px-2.5 py-1.5 hover:border-[#FF6B35]"><MessageCircle className="h-3.5 w-3.5"/> {item.ownerPhone}</a></div>
        {item.paymentReference && <p className="rounded-lg bg-[#FAFAF8] dark:bg-[#121212] p-2.5 text-xs"><span className="font-semibold">Référence de paiement :</span> {item.paymentReference}</p>}
        <label className="block space-y-1"><span className="text-xs font-medium">Note ou message envoyé au client</span><textarea rows={2} value={notes[item.id] ?? item.adminNote} onChange={(e) => setNotes((prev) => ({...prev,[item.id]:e.target.value}))} className="w-full rounded-xl border border-[#1F1F1F]/15 dark:border-[#E5E5E5]/15 bg-[#FAFAF8] dark:bg-[#121212] px-3 py-2 text-sm outline-none focus:border-[#FF6B35]" placeholder="Ex. Site accepté. Merci de régler les frais de référencement…"/></label>
        <div className="flex flex-wrap gap-2">
          {item.status === 'pending_review' && <><button type="button" disabled={busyId === item.id} onClick={() => run(item,'payment_due',notes[item.id] || 'Votre site a été accepté après évaluation. Zack vous contactera pour communiquer les frais d’inscription et les modalités de paiement.')} className="inline-flex items-center gap-1.5 rounded-xl bg-[#FF6B35] px-3 py-2 text-xs font-semibold text-white disabled:opacity-50"><Check className="h-3.5 w-3.5"/> Accepter le site</button><button type="button" disabled={busyId === item.id} onClick={() => run(item,'needs_changes')} className="rounded-xl border px-3 py-2 text-xs font-medium">Demander des corrections</button><button type="button" disabled={busyId === item.id} onClick={() => run(item,'rejected')} className="inline-flex items-center gap-1.5 rounded-xl border border-red-500/20 px-3 py-2 text-xs text-red-600"><X className="h-3.5 w-3.5"/> Refuser</button></>}
          {(item.status === 'needs_changes' || item.status === 'rejected') && <button type="button" disabled={busyId === item.id} onClick={() => run(item,'pending_review','Votre demande est de nouveau en cours d’évaluation.')} className="rounded-xl border px-3 py-2 text-xs">Remettre en évaluation</button>}
          {item.status === 'payment_submitted' && <button type="button" disabled={busyId === item.id} onClick={() => run(item,'payment_verified','Paiement vérifié. La publication peut maintenant être effectuée.')} className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-600 px-3 py-2 text-xs font-semibold text-white disabled:opacity-50"><ShieldCheck className="h-3.5 w-3.5"/> Confirmer le paiement</button>}
          {item.status === 'payment_due' && <button type="button" disabled={busyId === item.id} onClick={() => run(item,'payment_verified','Paiement vérifié manuellement.')} className="inline-flex items-center gap-1.5 rounded-xl border px-3 py-2 text-xs font-medium"><ShieldCheck className="h-3.5 w-3.5"/> Paiement vérifié (manuel)</button>}
          {item.status === 'payment_verified' && <button type="button" disabled={busyId === item.id} onClick={() => publish(item)} className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-600 px-3 py-2 text-xs font-semibold text-white disabled:opacity-50"><Check className="h-3.5 w-3.5"/> Publier dans le catalogue</button>}
          {item.status !== 'published' && <button type="button" disabled={busyId === item.id} onClick={() => run(item,item.status)} className="inline-flex items-center gap-1.5 rounded-xl border px-3 py-2 text-xs"><RefreshCw className="h-3.5 w-3.5"/> Enregistrer la note</button>}
        </div>
      </article>)}</div>}
  </section>;
}