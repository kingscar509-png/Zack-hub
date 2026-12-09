import { useEffect, useRef, useState, type FormEvent } from 'react';
import { onAuthStateChanged, type User } from 'firebase/auth';
import { ArrowLeft, ExternalLink, LockKeyhole, MailCheck, Send, Pencil, Trash2, X, ClipboardList, Globe, Plus, Megaphone, Eye, EyeOff, AlertCircle, CheckCircle2 } from 'lucide-react';
import { auth, createSiteApplicant, refreshApplicantVerification, sendApplicantVerificationAgain, signInSiteApplicant, resetSiteApplicantPassword, signOutAdmin, submitSiteListing, subscribeMySiteSubmissions, submitSitePaymentReference, updateMySiteSubmission, deleteMySiteSubmission } from '../lib/firebase';
import { FIXED_CATEGORIES, sanitizeHref } from '../types/hub';
import type { SiteSubmission } from '../types/siteSubmission';
import { createSitePublicationPayment, type SitePaymentMethod } from '../lib/tranzakPayments';

type TranzakCardError = { message?: string };
type TranzakCardSdk = {
  mount: (options: { containerId: string; clientSecret: string; publishableKey: string }) => void;
  confirm: (options: { onSuccess: (paymentIntent: unknown) => void; onError: (error: TranzakCardError) => void }) => void;
};
declare global { interface Window { TranzakCard?: TranzakCardSdk } }

interface SiteSubmissionPageProps {
  initialTab: 'requests' | 'new';
  onNavigateHome: () => void;
}

const fieldClass = 'w-full rounded-xl border border-[#1F1F1F]/15 dark:border-[#E5E5E5]/15 bg-white dark:bg-[#191919] px-3.5 py-2.5 text-sm outline-none focus:border-[#579FFF]';
const initialContacts = { phone: '', whatsapp: '', email: '', facebook: '', instagram: '', tiktok: '', other: '' };

function statusLabel(status: SiteSubmission['status']): string {
  const labels: Record<SiteSubmission['status'], string> = {
    pending_review: 'En attente d’évaluation',
    payment_due: 'Site accepté — paiement demandé',
    payment_submitted: 'Paiement signalé — vérification en cours',
    payment_verified: 'Paiement vérifié',
    published: 'Publié sur Sitocarré²',
    needs_changes: 'Modifications demandées',
    rejected: 'Demande refusée',
  };
  return labels[status];
}

export function SiteSubmissionPage({ initialTab, onNavigateHome }: SiteSubmissionPageProps) {
  const [user, setUser] = useState<User | null>(auth.currentUser);
  const [emailVerified, setEmailVerified] = useState<boolean>(Boolean(auth.currentUser?.emailVerified));
  const [mode, setMode] = useState<'signup' | 'login'>('signup');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [showConfirmPassword, setShowConfirmPassword] = useState(false);
  const [accountPhone, setAccountPhone] = useState('');
  const [ownerPhone, setOwnerPhone] = useState('');
  const [name, setName] = useState('');
  const [url, setUrl] = useState('');
  const [category, setCategory] = useState<string>(FIXED_CATEGORIES[0] || 'Autre');
  const [shortDescription, setShortDescription] = useState('');
  const [longDescription, setLongDescription] = useState('');
  const [pricing, setPricing] = useState<'gratuit' | 'freemium' | 'payant'>('gratuit');
  const [tags, setTags] = useState('');
  const [contacts, setContacts] = useState(initialContacts);
  const [items, setItems] = useState<SiteSubmission[]>([]);
  const [activeTab, setActiveTab] = useState<'requests' | 'sites' | 'new'>(initialTab);
  const [paymentRefs, setPaymentRefs] = useState<Record<string, string>>({});
  const [paymentPanelId, setPaymentPanelId] = useState<string | null>(null);
  const [paymentAttemptKeys, setPaymentAttemptKeys] = useState<Record<string, string>>({});
  const [cardCheckout, setCardCheckout] = useState<{ targetId: string; clientSecret: string; publishableKey: string } | null>(null);
  const [cardReady, setCardReady] = useState(false);
  const [cardConfirming, setCardConfirming] = useState(false);
  const cardMountedRef = useRef<string | null>(null);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');

  useEffect(() => {
    if (!cardCheckout) {
      cardMountedRef.current = null;
      setCardReady(false);
      return;
    }
    let cancelled = false;
    const fail = () => {
      if (!cancelled) setError('Impossible de charger le formulaire sécurisé Tranzak. Vérifiez votre connexion puis réessayez.');
    };
    const mountWidget = () => {
      if (cancelled || !window.TranzakCard || cardMountedRef.current === cardCheckout.targetId) return;
      const container = document.getElementById('tranzak-card-element');
      if (!container) return;
      container.innerHTML = '';
      window.TranzakCard.mount({
        containerId: 'tranzak-card-element',
        clientSecret: cardCheckout.clientSecret,
        publishableKey: cardCheckout.publishableKey,
      });
      cardMountedRef.current = cardCheckout.targetId;
      setCardReady(true);
    };
    const scriptUrl = 'https://api.tranzak.co/js/tranzak-card.js';
    let script = document.querySelector<HTMLScriptElement>('script[data-tranzak-card-sdk="true"]');
    if (window.TranzakCard) {
      mountWidget();
    } else if (script) {
      script.addEventListener('load', mountWidget);
      script.addEventListener('error', fail);
    } else {
      script = document.createElement('script');
      script.src = scriptUrl;
      script.async = true;
      script.dataset.tranzakCardSdk = 'true';
      script.onload = mountWidget;
      script.onerror = fail;
      document.body.appendChild(script);
    }
    return () => {
      cancelled = true;
      if (script) {
        script.removeEventListener('load', mountWidget);
        script.removeEventListener('error', fail);
      }
    };
  }, [cardCheckout]);

  useEffect(() => onAuthStateChanged(auth, (nextUser) => { setUser(nextUser); setEmailVerified(Boolean(nextUser?.emailVerified)); }), []);
  useEffect(() => {
    if (!user || !emailVerified) {
      setItems([]);
      return;
    }
    return subscribeMySiteSubmissions(user.uid, setItems, (err) => setError(err instanceof Error ? err.message : 'Impossible de charger vos demandes.'));
  }, [user, emailVerified]);

  const handlePasswordReset = async () => {
    setError(''); setMessage('');
    const normalizedEmail = email.trim();
    if (!normalizedEmail) {
      setError('Saisissez votre adresse e-mail pour recevoir le lien de réinitialisation.');
      return;
    }
    setBusy(true);
    try {
      await resetSiteApplicantPassword(normalizedEmail);
      setMessage('Si cette adresse est associée à un compte, un e-mail de réinitialisation vient d’être envoyé. Consultez votre boîte de réception et vos courriers indésirables.');
    } catch (err) {
      const authCode = err && typeof err === 'object' && 'code' in err
        ? String((err as { code?: unknown }).code || '')
        : '';
      if (authCode === 'auth/invalid-email') {
        setError('Cette adresse e-mail n’est pas valide. Vérifiez-la puis réessayez.');
      } else if (authCode === 'auth/too-many-requests') {
        setError('Trop de demandes ont été effectuées. Patientez quelques minutes avant de réessayer.');
      } else if (authCode === 'auth/network-request-failed') {
        setError('Connexion impossible. Vérifiez votre accès à Internet puis réessayez.');
      } else {
        setError('Impossible d’envoyer le lien pour le moment. Réessayez dans quelques instants.');
      }
    } finally {
      setBusy(false);
    }
  };

  const handleAccount = async (event: FormEvent) => {
    event.preventDefault();
    setBusy(true); setError(''); setMessage('');
    try {
      if (mode === 'signup') {
        if (password !== confirmPassword) throw new Error('Les deux mots de passe ne correspondent pas.');
        if (password.length < 8) throw new Error('Le mot de passe doit contenir au moins 8 caractères.');
        if (accountPhone.trim().length < 5) throw new Error('Saisissez un numéro de téléphone valide.');
        await createSiteApplicant(email, password);
        setOwnerPhone(accountPhone.trim());
        setMessage('Compte créé ! Un e-mail de vérification vient de vous être envoyé. Confirmez votre adresse, puis revenez ici et appuyez sur « J’ai vérifié mon e-mail ».');
      } else {
        await signInSiteApplicant(email, password);
        setUser(auth.currentUser);
        setEmailVerified(Boolean(auth.currentUser?.emailVerified));
        setMessage('Connexion réussie. Vérifiez l’état de votre adresse e-mail pour continuer.');
      }
    } catch (err) {
      const authCode = err && typeof err === 'object' && 'code' in err
        ? String((err as { code?: unknown }).code || '')
        : '';
      if (authCode === 'auth/email-already-in-use') {
        setMode('login');
        setError('Cette adresse e-mail possède déjà un compte Sitocarré. Le formulaire est passé en mode connexion : saisissez le mot de passe de ce compte. Si vous ne vous souvenez plus du mot de passe, contactez-nous pour obtenir de l’aide.');
      } else if (authCode === 'auth/invalid-credential' || authCode === 'auth/wrong-password' || authCode === 'auth/user-not-found') {
        setError('Adresse e-mail ou mot de passe incorrect. Vérifiez vos informations et réessayez.');
      } else if (authCode === 'auth/invalid-email') {
        setError('Cette adresse e-mail n’est pas valide. Vérifiez-la puis réessayez.');
      } else if (authCode === 'auth/weak-password') {
        setError('Choisissez un mot de passe contenant au moins 8 caractères.');
      } else if (authCode === 'auth/network-request-failed') {
        setError('Connexion impossible à Firebase. Vérifiez votre connexion Internet puis réessayez.');
      } else if (authCode === 'auth/too-many-requests') {
        setError('Trop de tentatives ont été effectuées. Patientez quelques minutes avant de réessayer.');
      } else {
        setError('Une erreur est survenue. Vérifiez votre connexion et réessayez dans quelques instants.');
      }
    } finally { setBusy(false); }
  };

  const verifyEmail = async () => {
    setBusy(true); setError(''); setMessage('');
    try {
      const verified = await refreshApplicantVerification();
      setUser(auth.currentUser);
      setEmailVerified(verified);
      if (verified) setMessage('Adresse e-mail vérifiée. Vous pouvez maintenant envoyer votre demande.');
      else setMessage('La vérification n’est pas encore confirmée. Ouvrez le lien reçu par e-mail, puis réessayez.');
    } catch (err) { setError(err instanceof Error ? err.message : 'Vérification impossible.'); }
    finally { setBusy(false); }
  };

  const handleSubmitRequest = async (event: FormEvent) => {
    event.preventDefault();
    setBusy(true); setError(''); setMessage('');
    try {
      if (!ownerPhone.trim()) throw new Error('Ajoutez votre numéro de téléphone pour que Zack puisse vous contacter.');
      if (!name.trim() || !url.trim() || !shortDescription.trim()) throw new Error('Complétez le nom, le lien et la description courte.');
      const payload = {
        ownerPhone, name, url, description_short: shortDescription, description_long: longDescription,
        category, pricing, tags: tags.split(',').map((tag) => tag.trim()).filter(Boolean).slice(0,15),
        contacts: { ...contacts, phone: ownerPhone },
      };
      if (editingId) {
        await updateMySiteSubmission(editingId, payload);
        setMessage('Votre demande a été modifiée avec succès.');
        setEditingId(null);
        setActiveTab('requests');
      } else {
        const requestId = await submitSiteListing(payload);
        setMessage('Demande envoyée ! Elle est en attente d’évaluation. Zack vous contactera après examen du site. Référence : ' + requestId);
        setActiveTab('requests');
      }
      setName(''); setUrl(''); setShortDescription(''); setLongDescription(''); setTags(''); setContacts(initialContacts);
    } catch (err) { setError(err instanceof Error ? err.message : 'Impossible d’envoyer la demande.'); }
    finally { setBusy(false); }
  };

  const startEditing = (item: SiteSubmission) => {
    setEditingId(item.id);
    setName(item.name); setUrl(item.url); setCategory(item.category);
    setPricing(item.pricing); setShortDescription(item.description_short);
    setLongDescription(item.description_long); setTags(item.tags.join(', '));
    setOwnerPhone(item.ownerPhone); setContacts(item.contacts);
    setError(''); setMessage('Vous modifiez la demande « ' + item.name + ' ».');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const cancelEditing = () => {
    setEditingId(null); setName(''); setUrl(''); setShortDescription('');
    setLongDescription(''); setTags(''); setContacts(initialContacts);
    setMessage('Modification annulée.');
  };

  const handleDeleteRequest = async (item: SiteSubmission) => {
    if (!window.confirm('Supprimer définitivement la demande « ' + item.name + ' » ?')) return;
    setBusy(true); setError(''); setMessage('');
    try {
      await deleteMySiteSubmission(item.id);
      if (editingId === item.id) cancelEditing();
      setMessage('La demande a été supprimée.');
    } catch (err) { setError(err instanceof Error ? err.message : 'Suppression impossible.'); }
    finally { setBusy(false); }
  };

  const handleStartPayment = async (item: SiteSubmission, paymentMethod: SitePaymentMethod) => {
    setBusy(true); setError(''); setMessage('');
    try {
      const attemptKey = `${item.id}:${paymentMethod}`;
      const idempotencyKey = paymentAttemptKeys[attemptKey] || `sitepub-${item.id}-${paymentMethod}-${crypto.randomUUID()}`;
      if (!paymentAttemptKeys[attemptKey]) {
        setPaymentAttemptKeys((prev) => ({ ...prev, [attemptKey]: idempotencyKey }));
      }
      const payment = await createSitePublicationPayment(
        item.id,
        paymentMethod,
        user?.displayName || user?.email || item.ownerEmail || 'Client Sitocarré',
        item.ownerPhone,
        idempotencyKey
      );
      if (paymentMethod === 'card' && payment.card) {
        setCardCheckout({
          targetId: item.id,
          clientSecret: payment.card.client_secret,
          publishableKey: payment.card.publishable_key,
        });
        setMessage('Le formulaire sécurisé Visa/Mastercard est prêt. Les informations de carte sont saisies directement dans le widget Tranzak.');
      } else if (payment.payment_url) {
        window.location.assign(payment.payment_url);
      } else {
        throw new Error('Tranzak n’a pas fourni de page de paiement.');
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Impossible de préparer le paiement.');
    } finally {
      setBusy(false);
    }
  };

  const handleConfirmCardPayment = () => {
    if (!window.TranzakCard || !cardReady) {
      setError('Le formulaire de carte n’est pas encore prêt. Patientez quelques secondes.');
      return;
    }
    setCardConfirming(true); setError(''); setMessage('');
    window.TranzakCard.confirm({
      onSuccess: () => {
        setCardConfirming(false);
        setCardCheckout(null);
        setMessage('Votre demande de paiement par carte a été transmise. La confirmation définitive dépend du retour sécurisé de Tranzak et sera vérifiée avant la publication.');
      },
      onError: (err) => {
        setCardConfirming(false);
        setError(err?.message || 'Le paiement par carte n’a pas été accepté. Vous pouvez réessayer ou choisir un autre moyen de paiement.');
      },
    });
  };

  const handlePaymentReference = async (item: SiteSubmission) => {
    setBusy(true); setError(''); setMessage('');
    try {
      await submitSitePaymentReference(item.id, paymentRefs[item.id] || '');
      setMessage('Votre référence de paiement a été transmise. Zack vérifiera le paiement avant la publication.');
      setPaymentRefs((prev) => ({ ...prev, [item.id]: '' }));
    } catch (err) { setError(err instanceof Error ? err.message : 'Impossible de transmettre la référence.'); }
    finally { setBusy(false); }
  };

  return (
    <main className="min-h-screen bg-[#FAFAF8] dark:bg-[#121212] text-[#1F1F1F] dark:text-[#E5E5E5]">
      <header className="mx-auto flex max-w-5xl items-center justify-between px-4 py-4">
        <button type="button" onClick={onNavigateHome} className="inline-flex items-center gap-2 text-sm font-medium hover:text-[#579FFF]"><ArrowLeft className="h-4 w-4"/> Retour à Sitocarré²</button>
        <span className="text-sm font-bold">Sitocarré<sup className="text-[#579FFF]">2</sup> <span className="text-[#579FFF]">/ Référencement</span></span>
      </header>
      <div className={`mx-auto grid ${initialTab === 'new' ? 'max-w-5xl lg:grid-cols-[0.8fr_1.2fr]' : 'max-w-3xl'} gap-5 px-4 pb-12`}>
        {initialTab === 'new' && <section className="rounded-2xl border border-[#1F1F1F]/10 dark:border-[#E5E5E5]/10 bg-white dark:bg-[#191919] p-5 sm:p-6 h-fit space-y-4">
          <div className="flex items-center gap-2 text-[#579FFF]"><LockKeyhole className="h-5 w-5"/><h1 className="text-xl font-semibold">Fais connaître ton projet</h1></div>
          <p className="text-sm leading-6 opacity-75">Soumets ton site pour qu’il soit évalué et ajouté au catalogue Sitocarré².</p>
          <div className="rounded-xl border border-[#579FFF]/25 bg-[#579FFF]/[0.07] p-4 text-sm leading-6">
            <p className="text-xs font-semibold uppercase tracking-wide text-[#579FFF]">Tarif unique de référencement</p>
            <p className="mt-1 text-3xl font-bold tracking-tight">5,00 $ <span className="text-sm font-medium opacity-70">USD</span></p>
            <p className="mt-1 text-xs opacity-65">Paiement unique · Aucun renouvellement</p>
            <div className="my-3 border-t border-[#579FFF]/15" />
            <p className="font-semibold">Référencement permanent</p>
            <p className="mt-1 opacity-75">Après acceptation et paiement, ton site reste référencé sans abonnement de renouvellement. Les options de visibilité supplémentaire sont proposées séparément, après sa publication.</p>
          </div>
          <ol className="space-y-3 text-sm">
            {['Créer un compte et vérifier votre e-mail','Envoyer les informations du site','Attendre l’évaluation de votre site','Régler les 5,00 $ USD après acceptation','Publication après vérification du paiement'].map((step, i) => <li key={step} className="flex gap-3"><span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-[#579FFF]/10 text-xs font-bold text-[#579FFF]">{i+1}</span><span className="opacity-80">{step}</span></li>)}
          </ol>
          <p className="text-xs opacity-60">Le référencement coûte 5,00 $ USD, en paiement unique. Le paiement sera demandé uniquement après l’acceptation de votre site. Aucun paiement n’est demandé lors de l’envoi de la demande.</p>
        </section>}

        <div className="space-y-5">
          {error && <div role="alert" className="flex items-start gap-3 rounded-2xl border border-red-500/20 bg-white dark:bg-[#191919] p-4 shadow-sm"><span className="mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-red-500/10 text-red-600"><AlertCircle className="h-5 w-5"/></span><div className="min-w-0 flex-1"><p className="text-sm font-semibold text-red-600">Vérification nécessaire</p><p className="mt-1 text-sm leading-6 text-[#1F1F1F]/75 dark:text-[#E5E5E5]/75">{error}</p></div><button type="button" onClick={() => setError('')} aria-label="Fermer le message" className="rounded-lg p-1 opacity-50 hover:opacity-100"><X className="h-4 w-4"/></button></div>}
          {message && <div role="status" className="flex items-start gap-3 rounded-2xl border border-[#579FFF]/20 bg-white dark:bg-[#191919] p-4 shadow-sm"><span className="mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-[#579FFF]/10 text-[#579FFF]"><CheckCircle2 className="h-5 w-5"/></span><div className="min-w-0 flex-1"><p className="text-sm font-semibold text-[#579FFF]">Information</p><p className="mt-1 text-sm leading-6 opacity-80">{message}</p></div><button type="button" onClick={() => setMessage('')} aria-label="Fermer le message" className="rounded-lg p-1 opacity-50 hover:opacity-100"><X className="h-4 w-4"/></button></div>}

          {!user && <section className="rounded-2xl border border-[#1F1F1F]/10 dark:border-[#E5E5E5]/10 bg-white dark:bg-[#191919] p-5 sm:p-6 space-y-4">
            <div className="flex gap-2 rounded-xl bg-[#FAFAF8] dark:bg-[#121212] p-1">
              <button type="button" onClick={() => setMode('signup')} className={`flex-1 rounded-lg px-3 py-2 text-sm font-medium ${mode === 'signup' ? 'bg-white dark:bg-[#191919] shadow-sm text-[#579FFF]' : 'opacity-65'}`}>Créer un compte</button>
              <button type="button" onClick={() => setMode('login')} className={`flex-1 rounded-lg px-3 py-2 text-sm font-medium ${mode === 'login' ? 'bg-white dark:bg-[#191919] shadow-sm text-[#579FFF]' : 'opacity-65'}`}>J’ai déjà un compte</button>
            </div>
            <form onSubmit={handleAccount} className="space-y-3">
              <label className="block space-y-1"><span className="text-xs font-medium">Adresse e-mail</span><input required type="email" autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} className={fieldClass} placeholder="vous@exemple.com"/></label>
              {mode === 'login' && <div className="flex justify-end"><button type="button" disabled={busy} onClick={handlePasswordReset} className="text-xs font-medium text-[#579FFF] hover:underline disabled:opacity-50">Mot de passe oublié ?</button></div>}
              <label className="block space-y-1"><span className="text-xs font-medium">Mot de passe</span><span className="relative block"><input required type={showPassword ? 'text' : 'password'} minLength={mode === 'signup' ? 8 : undefined} autoComplete={mode === 'signup' ? 'new-password' : 'current-password'} value={password} onChange={(e) => setPassword(e.target.value)} className={`${fieldClass} pr-12`} placeholder={mode === 'signup' ? '8 caractères minimum' : 'Votre mot de passe'}/><button type="button" onClick={() => setShowPassword((visible) => !visible)} aria-label={showPassword ? 'Masquer le mot de passe' : 'Afficher le mot de passe'} aria-pressed={showPassword} className="absolute inset-y-0 right-0 flex w-11 items-center justify-center rounded-r-xl text-[#1F1F1F]/50 transition hover:text-[#579FFF] dark:text-[#E5E5E5]/50 dark:hover:text-[#579FFF]"><span className="sr-only">{showPassword ? 'Masquer' : 'Afficher'} le mot de passe</span>{showPassword ? <EyeOff className="h-4 w-4"/> : <Eye className="h-4 w-4"/>}</button></span></label>
              {mode === 'signup' && <label className="block space-y-1"><span className="text-xs font-medium">Confirmer le mot de passe</span><span className="relative block"><input required type={showConfirmPassword ? 'text' : 'password'} minLength={8} autoComplete="new-password" value={confirmPassword} onChange={(e) => setConfirmPassword(e.target.value)} className={`${fieldClass} pr-12`} placeholder="Saisissez à nouveau le mot de passe"/><button type="button" onClick={() => setShowConfirmPassword((visible) => !visible)} aria-label={showConfirmPassword ? 'Masquer le mot de passe' : 'Afficher le mot de passe'} aria-pressed={showConfirmPassword} className="absolute inset-y-0 right-0 flex w-11 items-center justify-center rounded-r-xl text-[#1F1F1F]/50 transition hover:text-[#579FFF] dark:text-[#E5E5E5]/50 dark:hover:text-[#579FFF]"><span className="sr-only">{showConfirmPassword ? 'Masquer' : 'Afficher'} le mot de passe</span>{showConfirmPassword ? <EyeOff className="h-4 w-4"/> : <Eye className="h-4 w-4"/>}</button></span></label>}
              {mode === 'signup' && <label className="block space-y-1"><span className="text-xs font-medium">Numéro de téléphone</span><input required type="tel" value={accountPhone} onChange={(e) => setAccountPhone(e.target.value)} className={fieldClass} placeholder="+509 ..."/></label>}
              <button disabled={busy} className="inline-flex w-full items-center justify-center gap-2 rounded-xl bg-[#579FFF] px-4 py-3 text-sm font-semibold text-white disabled:opacity-50">{busy ? 'Veuillez patienter…' : mode === 'signup' ? 'Créer mon compte' : 'Me connecter'}<ArrowLeft className="h-4 w-4 rotate-180"/></button>{editingId && <button type="button" onClick={cancelEditing} className="inline-flex w-full items-center justify-center gap-2 rounded-xl border px-4 py-3 text-sm"><X className="h-4 w-4"/> Annuler la modification</button>}
            </form>
          </section>}

          {user && !emailVerified && <section className="rounded-2xl border border-[#1F1F1F]/10 dark:border-[#E5E5E5]/10 bg-white dark:bg-[#191919] p-5 space-y-3">
            <div className="flex items-center gap-2 font-semibold"><MailCheck className="h-5 w-5 text-[#579FFF]"/> Vérifiez votre e-mail</div>
            <p className="text-sm opacity-75">Un lien de confirmation a été envoyé à {user.email}. Ouvrez-le, puis actualisez la vérification ici.</p>
            <div className="flex flex-wrap gap-2"><button type="button" disabled={busy} onClick={verifyEmail} className="rounded-xl bg-[#579FFF] px-4 py-2.5 text-sm font-semibold text-white">J’ai vérifié mon e-mail</button><button type="button" disabled={busy} onClick={() => sendApplicantVerificationAgain().then(() => setMessage('E-mail de vérification renvoyé.')).catch((err) => setError(err.message))} className="rounded-xl border px-4 py-2.5 text-sm">Renvoyer le lien</button></div>
          </section>}

          {user && emailVerified && <>
          <section className="rounded-2xl border border-[#1F1F1F]/10 dark:border-[#E5E5E5]/10 bg-white dark:bg-[#191919] p-3 space-y-3">
            <div className="flex items-center justify-between gap-3 px-2"><div><h2 className="font-semibold">Mon espace client</h2><p className="text-xs opacity-60">Gérez vos demandes et vos sites référencés.</p></div><button type="button" onClick={() => signOutAdmin().then(() => { setUser(null); setEmailVerified(false); })} className="text-xs underline opacity-65">Déconnexion</button></div>
            <div className="grid grid-cols-3 gap-2">
              <button type="button" onClick={() => setActiveTab('requests')} className={`flex flex-col items-center gap-1 rounded-xl px-2 py-3 text-xs font-semibold ${activeTab === 'requests' ? 'bg-[#579FFF] text-white' : 'bg-[#579FFF]/[0.08] text-current'}`}><ClipboardList className="h-4 w-4"/>Mes demandes</button>
              <button type="button" onClick={() => setActiveTab('sites')} className={`flex flex-col items-center gap-1 rounded-xl px-2 py-3 text-xs font-semibold ${activeTab === 'sites' ? 'bg-[#579FFF] text-white' : 'bg-[#579FFF]/[0.08] text-current'}`}><Globe className="h-4 w-4"/>Mes sites</button>
              <button type="button" onClick={() => { setActiveTab('new'); setEditingId(null); }} className={`flex flex-col items-center gap-1 rounded-xl px-2 py-3 text-xs font-semibold ${activeTab === 'new' ? 'bg-[#579FFF] text-white' : 'bg-[#579FFF]/[0.08] text-current'}`}><Plus className="h-4 w-4"/>Nouvelle demande</button>
            </div>
          </section>
          {activeTab === 'new' && <section className="rounded-2xl border border-[#1F1F1F]/10 dark:border-[#E5E5E5]/10 bg-white dark:bg-[#191919] p-5 sm:p-6 space-y-4">
            <div className="flex items-center justify-between gap-3"><h2 className="text-lg font-semibold">{editingId ? "Modifier ma demande" : "Informations du site"}</h2><button type="button" onClick={() => signOutAdmin().then(() => { setUser(null); setEmailVerified(false); })} className="text-xs underline opacity-65">Déconnexion</button></div>
            <p className="text-xs opacity-65">Connecté : {user.email} · e-mail vérifié</p>
            <form onSubmit={handleSubmitRequest} className="space-y-3">
              <label className="block space-y-1"><span className="text-xs font-medium">Nom du site ou projet *</span><input required maxLength={120} value={name} onChange={(e) => setName(e.target.value)} className={fieldClass} placeholder="Nom de votre projet"/></label>
              <label className="block space-y-1"><span className="text-xs font-medium">Lien du site (HTTPS) *</span><input required type="url" pattern="https://.*" value={url} onChange={(e) => setUrl(e.target.value)} className={fieldClass} placeholder="https://monsite.com"/></label>
              <div className="grid gap-3 sm:grid-cols-2">
                <label className="block space-y-1"><span className="text-xs font-medium">Catégorie *</span><select value={category} onChange={(e) => setCategory(e.target.value)} className={fieldClass}>{FIXED_CATEGORIES.map((item) => <option key={item} value={item}>{item}</option>)}</select></label>
                <label className="block space-y-1"><span className="text-xs font-medium">Modèle de prix du site</span><select value={pricing} onChange={(e) => setPricing(e.target.value as typeof pricing)} className={fieldClass}><option value="gratuit">Gratuit</option><option value="freemium">Freemium</option><option value="payant">Payant</option></select></label>
              </div>
              <label className="block space-y-1"><span className="text-xs font-medium">Description courte *</span><textarea required maxLength={300} rows={2} value={shortDescription} onChange={(e) => setShortDescription(e.target.value)} className={fieldClass} placeholder="Présentez votre site en quelques phrases"/></label>
              <label className="block space-y-1"><span className="text-xs font-medium">Description complète</span><textarea maxLength={3000} rows={4} value={longDescription} onChange={(e) => setLongDescription(e.target.value)} className={fieldClass} placeholder="Fonctionnalités, public cible, services…"/></label>
              <label className="block space-y-1"><span className="text-xs font-medium">Tags (séparés par des virgules)</span><input value={tags} onChange={(e) => setTags(e.target.value)} className={fieldClass} placeholder="outil, éducation, commerce"/></label>
              <label className="block space-y-1"><span className="text-xs font-medium">Téléphone pour vous contacter *</span><input required type="tel" value={ownerPhone} onChange={(e) => setOwnerPhone(e.target.value)} className={fieldClass} placeholder="+509 ..."/></label>
              <details className="rounded-xl border border-[#1F1F1F]/10 dark:border-[#E5E5E5]/10 p-3"><summary className="cursor-pointer text-sm font-medium">Contacts à afficher sur la fiche (facultatif)</summary><div className="mt-3 grid gap-3 sm:grid-cols-2">{(['whatsapp','email','facebook','instagram','tiktok','other'] as const).map((key) => <label key={key} className="block space-y-1"><span className="text-xs capitalize">{key === 'other' ? 'Autre contact' : key}</span><input value={contacts[key]} onChange={(e) => setContacts((prev) => ({...prev,[key]:e.target.value}))} className={fieldClass} placeholder={key === 'email' ? 'contact@exemple.com' : 'https://…'}/></label>)}</div></details>
              <button disabled={busy} className="inline-flex w-full items-center justify-center gap-2 rounded-xl bg-[#579FFF] px-4 py-3 text-sm font-semibold text-white disabled:opacity-50"><Send className="h-4 w-4"/>{busy ? "Veuillez patienter…" : editingId ? "Enregistrer les modifications" : "Envoyer ma demande"}</button>{editingId && <button type="button" onClick={cancelEditing} className="inline-flex w-full items-center justify-center gap-2 rounded-xl border px-4 py-3 text-sm"><X className="h-4 w-4"/> Annuler la modification</button>}
            </form>
          </section>}
          {activeTab === 'requests' && <section className="rounded-2xl border border-[#1F1F1F]/10 dark:border-[#E5E5E5]/10 bg-white dark:bg-[#191919] p-5 space-y-3"><h2 className="font-semibold">Mes demandes</h2>{items.length === 0 ? <p className="text-sm opacity-65">Tu n’as pas encore envoyé de demande. Utilise « Nouvelle demande » pour commencer.</p> : items.map((item) => <details key={item.id} className="rounded-xl border border-[#1F1F1F]/10 dark:border-[#E5E5E5]/10 p-3 space-y-2"><summary className="flex cursor-pointer list-none flex-wrap items-center justify-between gap-2"><span className="text-sm font-semibold">{item.name}</span><span className="rounded-full bg-[#579FFF]/10 px-2.5 py-1 text-xs text-[#579FFF]">{statusLabel(item.status)}</span></summary><div className="mt-3 space-y-3"><a href={sanitizeHref(item.url)} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 text-xs text-[#579FFF]">Ouvrir le site <ExternalLink className="h-3 w-3"/></a><p className="text-sm">{item.description_short}</p>{item.description_long && <p className="text-xs opacity-70">{item.description_long}</p>}<p className="text-xs opacity-65">Catégorie : {item.category} · Offre : {item.pricing}</p><p className="text-xs opacity-65">Téléphone : {item.ownerPhone}</p>{item.status === 'payment_due' ? <p className="rounded-lg bg-[#579FFF]/[0.07] p-3 text-sm">Votre site a été accepté après évaluation ! Vous pouvez maintenant régler les frais uniques de référencement permanent de 5,00 USD via Tranzak. La publication sera déclenchée après confirmation sécurisée du paiement.</p> : item.adminNote && <p className="rounded-lg bg-[#579FFF]/[0.07] p-3 text-sm">Message de Sitocarré : {item.adminNote}</p>}{['pending_review','needs_changes'].includes(item.status) && <div className="flex flex-wrap gap-2"><button type="button" onClick={() => { startEditing(item); setActiveTab('new'); }} className="inline-flex items-center gap-1.5 rounded-lg bg-[#579FFF] px-3 py-2 text-xs font-semibold text-white"><Pencil className="h-3.5 w-3.5"/> Modifier</button><button type="button" disabled={busy} onClick={() => handleDeleteRequest(item)} className="inline-flex items-center gap-1.5 rounded-lg border border-red-500/30 px-3 py-2 text-xs text-red-600"><Trash2 className="h-3.5 w-3.5"/> Supprimer</button></div>}{item.status === 'payment_due' && <div className="space-y-3 rounded-xl border border-[#579FFF]/20 bg-[#579FFF]/[0.05] p-3">
  <p className="text-sm font-semibold">Frais de référencement permanent : 5,00 USD</p>
  <button type="button" disabled={busy} onClick={() => setPaymentPanelId((current) => current === item.id ? null : item.id)} className="w-full rounded-xl bg-[#579FFF] px-4 py-3 text-sm font-semibold text-white disabled:opacity-50">
    {paymentPanelId === item.id ? 'Masquer les moyens de paiement' : 'Payer 5 USD avec Tranzak'}
  </button>
  {paymentPanelId === item.id && <>
    <p className="text-xs opacity-70">Choisissez votre moyen de paiement sécurisé. MonCash et NatCash peuvent être proposés en gourdes selon les modalités Tranzak. Les cartes Visa et Mastercard sont proposées selon la disponibilité Tranzak.</p>
    <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
      <button type="button" disabled={busy} onClick={() => handleStartPayment(item, 'moncash')} className="rounded-lg border border-[#579FFF]/25 bg-white dark:bg-[#191919] px-3 py-3 text-sm font-semibold disabled:opacity-50">Payer avec MonCash</button>
      <button type="button" disabled={busy} onClick={() => handleStartPayment(item, 'natcash')} className="rounded-lg border border-[#579FFF]/25 bg-white dark:bg-[#191919] px-3 py-3 text-sm font-semibold disabled:opacity-50">Payer avec NatCash</button>
      <button type="button" disabled={busy} onClick={() => handleStartPayment(item, 'card')} className="rounded-lg border border-[#579FFF]/25 bg-white dark:bg-[#191919] px-3 py-3 text-sm font-semibold disabled:opacity-50">Visa / Mastercard</button>
    </div>
  </>}
  {cardCheckout?.targetId === item.id && <div className="space-y-3 rounded-lg border border-[#579FFF]/20 bg-white dark:bg-[#191919] p-3">
    <p className="text-sm font-semibold">Paiement sécurisé par carte</p>
    <div id="tranzak-card-element" className="min-h-14"/>
    <button type="button" disabled={!cardReady || cardConfirming} onClick={handleConfirmCardPayment} className="w-full rounded-xl bg-[#579FFF] px-3 py-2.5 text-sm font-semibold text-white disabled:opacity-50">{cardConfirming ? 'Vérification en cours…' : 'Confirmer le paiement par carte'}</button>
    <p className="text-[11px] opacity-60">Les données de carte sont saisies dans le composant sécurisé Tranzak et ne transitent pas par Sitocarré.</p>
  </div>}
</div>}}</div></details>)}</section>}
          {activeTab === 'sites' && <section className="rounded-2xl border border-[#1F1F1F]/10 dark:border-[#E5E5E5]/10 bg-white dark:bg-[#191919] p-5 space-y-4"><div><h2 className="font-semibold">Mes sites</h2><p className="mt-1 text-xs opacity-65">Retrouve ici les sites acceptés et publiés sur Sitocarré².</p></div>{items.filter((item) => item.status === 'published' && item.publishedSiteId).length === 0 ? <div className="rounded-xl bg-[#579FFF]/[0.06] p-4 text-sm"><p className="font-medium">Aucun site publié pour le moment.</p><p className="mt-1 text-xs opacity-65">Lorsqu’une demande sera acceptée, payée et publiée, ton site apparaîtra automatiquement ici.</p></div> : items.filter((item) => item.status === 'published' && item.publishedSiteId).map((item) => <article key={item.id} className="rounded-xl border border-[#1F1F1F]/10 dark:border-[#E5E5E5]/10 p-4 space-y-3"><div className="flex items-start justify-between gap-3"><div className="min-w-0"><h3 className="font-semibold">{item.name}</h3><p className="mt-1 text-xs opacity-65">{item.category} · {item.pricing}</p></div><span className="shrink-0 rounded-full bg-emerald-500/10 px-2.5 py-1 text-xs text-emerald-600">Publié</span></div><p className="text-sm opacity-80">{item.description_short}</p>{item.description_long && <details className="text-sm"><summary className="cursor-pointer text-[#579FFF]">Voir tous les détails</summary><p className="mt-2 whitespace-pre-wrap opacity-75">{item.description_long}</p></details>}<div className="flex flex-wrap gap-2">{item.tags.map((tag) => <span key={tag} className="rounded-full bg-[#579FFF]/10 px-2.5 py-1 text-xs text-[#579FFF]">#{tag}</span>)}</div><a href={sanitizeHref(item.url)} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 text-sm font-medium text-[#579FFF]">Voir mon site <ExternalLink className="h-3.5 w-3.5"/></a><div className="rounded-xl bg-[#579FFF]/[0.07] p-4 space-y-2"><div className="flex items-center gap-2"><Megaphone className="h-4 w-4 text-[#579FFF]"/><p className="text-sm font-semibold">Développer la visibilité de mon site</p></div><p className="text-xs leading-5 opacity-70">Découvre bientôt les options sponsorisées pour mettre ton site davantage en avant dans les résultats et sur l’accueil de Sitocarré².</p><div className="grid gap-2 sm:grid-cols-3">{[{name:'Essentiel',desc:'Une présence sponsorisée'},{name:'Visibilité+',desc:'Une meilleure mise en avant'},{name:'Premium',desc:'La priorité de visibilité'}].map((plan) => <div key={plan.name} className="rounded-lg border border-[#579FFF]/15 bg-white/50 dark:bg-black/10 p-3"><p className="text-xs font-semibold">{plan.name}</p><p className="mt-1 text-[11px] opacity-65">{plan.desc}</p></div>)}</div><p className="text-[11px] opacity-55">Les tarifs et la demande de sponsoring seront activés dans une prochaine étape.</p></div></article>)}</section>}
          </>}


        </div>
      </div>
    </main>
  );
}