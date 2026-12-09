import { useEffect, useRef, useState, type ChangeEvent } from 'react';
import { onAuthStateChanged, type User } from 'firebase/auth';
import {
  ArrowDown,
  ArrowLeft,
  ArrowUp,
  Check,
  Copy,
  ClipboardList,
  ExternalLink,
  Eye,
  EyeOff,
  Lock,
  LogOut,
  LayoutDashboard,
  Globe,
  Megaphone,
  UserRound,
  Settings,
  Layers,
  Pin,
  Plus,
  Save,
  Search,
  ShieldAlert,
  Sparkles,
  Trash2,
  Upload,
} from 'lucide-react';
import {
  auth,
  FIREBASE_CONSOLE_RULES_URL,
  formatAuthErrorMessage,
  isAuthorizedAdminUser,
  migrateLegacyLinksToSites,
  saveHubDataToFirebase,
  signInAdminWithGoogle,
  signOutAdmin,
} from '../lib/firebase';
import { FIRESTORE_RULES_TEXT } from '../lib/firestoreRulesText';
import {
  ADMIN_EMAIL,
  buildWhatsAppUrl,
  FIXED_CATEGORIES,
  PRICING_META,
  sanitizeImageSrc,
  type HubSite,
  type ProfileData,
  type SitePricing,
} from '../types/hub';
import { SiteFavicon } from './SiteFavicon';
import { SponsoredAdminPanel } from './SponsoredAdminPanel';
import { HubSectionsAdmin } from './HubSectionsAdmin';
import { SiteSubmissionAdminPanel } from './SiteSubmissionAdminPanel';
import { ThemeToggle } from './ThemeToggle';

interface AdminPageProps {
  initialProfile: ProfileData;
  initialSites: HubSite[];
  theme: 'light' | 'dark';
  onToggleTheme: () => void;
  onNavigateHome: () => void;
}

function parseTagsInput(raw: string): string[] {
  return raw
    .split(',')
    .map((tag) => tag.trim().slice(0, 50))
    .filter(Boolean)
    .slice(0, 15);
}

async function compressProfilePhotoFile(file: File): Promise<string> {
  if (!file.type.startsWith('image/')) {
    throw new Error('Veuillez choisir un fichier image (JPG, PNG ou WebP).');
  }

  const dataUrl = await new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        resolve(reader.result);
      } else {
        reject(new Error('Impossible de lire ce fichier image.'));
      }
    };
    reader.onerror = () => reject(new Error('Erreur de lecture du fichier.'));
    reader.readAsDataURL(file);
  });

  const img = await new Promise<HTMLImageElement>((resolve, reject) => {
    const image = new Image();
    image.onload = () => resolve(image);
    image.onerror = () => reject(new Error('Format image non pris en charge.'));
    image.src = dataUrl;
  });

  const size = 200;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    throw new Error('Traitement image indisponible dans ce navigateur.');
  }

  const minSide = Math.min(img.width, img.height);
  const sx = Math.max(0, (img.width - minSide) / 2);
  const sy = Math.max(0, (img.height - minSide) / 2);
  ctx.drawImage(img, sx, sy, minSide, minSide, 0, 0, size, size);

  let compressed = canvas.toDataURL('image/jpeg', 0.78);
  if (compressed.length > 95000) {
    compressed = canvas.toDataURL('image/jpeg', 0.58);
  }
  if (compressed.length > 110000) {
    throw new Error(
      'Image trop lourde après compression. Essayez une photo plus simple.'
    );
  }
  return compressed;
}

export function AdminPage({
  initialProfile,
  initialSites,
  theme,
  onToggleTheme,
  onNavigateHome,
}: AdminPageProps) {
  const [user, setUser] = useState<User | null>(null);
  const [authLoading, setAuthLoading] = useState(true);
  const [signingIn, setSigningIn] = useState(false);
  const [authError, setAuthError] = useState<{
    message: string;
    isNetworkOrFrameIssue: boolean;
  } | null>(null);

  const [profile, setProfile] = useState<ProfileData>(initialProfile);
  const [sites, setSites] = useState<HubSite[]>(initialSites);
  const [siteSearchQuery, setSiteSearchQuery] = useState('');
  const [expandedSiteIds, setExpandedSiteIds] = useState<string[]>([]);
  const [tagsDraft, setTagsDraft] = useState<Record<string, string>>({});
  const [deletedSiteIds, setDeletedSiteIds] = useState<string[]>([]);
  const [saving, setSaving] = useState(false);
  const [photoUploading, setPhotoUploading] = useState(false);
  const [photoError, setPhotoError] = useState<string | null>(null);
  const [migrationBanner, setMigrationBanner] = useState<string | null>(null);
  const [saveFeedback, setSaveFeedback] = useState<{
    type: 'success' | 'error';
    text: string;
    isPermissionError?: boolean;
  } | null>(null);

  const [rulesCopied, setRulesCopied] = useState(false);
  const [adminSection, setAdminSection] = useState('overview');
  const [selectedAdminSiteId, setSelectedAdminSiteId] = useState<string | null>(null);
  const photoInputRef = useRef<HTMLInputElement | null>(null);
  const migratedForUidRef = useRef<string | null>(null);

  useEffect(() => {
    setProfile(initialProfile);
  }, [initialProfile]);

  useEffect(() => {
    setSites(initialSites);
    setTagsDraft((prev) => {
      const next: Record<string, string> = {};
      for (const site of initialSites) {
        next[site.id] =
          prev[site.id] !== undefined ? prev[site.id] : site.tags.join(', ');
      }
      return next;
    });
  }, [initialSites]);

  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, (currentUser) => {
      setUser(currentUser);
      setAuthLoading(false);
    });
    return () => unsubscribe();
  }, []);

  const isAuthorized = isAuthorizedAdminUser(user);

  useEffect(() => {
    if (!isAuthorized || !user) return;
    if (migratedForUidRef.current === user.uid) return;
    migratedForUidRef.current = user.uid;

    migrateLegacyLinksToSites().then(({ migratedCount, error }) => {
      if (!error && migratedCount > 0) {
        setMigrationBanner(
          `${migratedCount} ancien(s) lien(s) migré(s) automatiquement vers la nouvelle collection « sites ».`
        );
      }
    });
  }, [isAuthorized, user]);

  const handleGoogleSignIn = async () => {
    setAuthError(null);
    setSigningIn(true);
    try {
      await signInAdminWithGoogle();
    } catch (err) {
      setAuthError(formatAuthErrorMessage(err));
    } finally {
      setSigningIn(false);
    }
  };

  const handleSignOut = async () => {
    await signOutAdmin();
    setSaveFeedback(null);
    setMigrationBanner(null);
  };

  const handlePhotoFileChange = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;

    setPhotoError(null);
    setPhotoUploading(true);
    try {
      const dataUrl = await compressProfilePhotoFile(file);
      setProfile((prev) => ({ ...prev, photo_url: dataUrl }));
    } catch (err) {
      setPhotoError(
        err instanceof Error
          ? err.message
          : 'Impossible d’importer cette image.'
      );
    } finally {
      setPhotoUploading(false);
    }
  };

  const handleAddSite = () => {
    const tempId = `temp-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
    const nextOrder = sites.length + 1;
    setSites((prev) => [
      ...prev,
      {
        id: tempId,
        name: 'Nouveau site',
        url: 'https://',
        description_short: 'Courte description du site.',
        description_long:
          'Description détaillée du site, ses points forts et son utilité.',
        category: 'Outils',
        pricing: 'gratuit',
        tags: [],
        pinned: false,
        is_mine: false,
        order: nextOrder,
        owner_contacts: { whatsapp: '', email: '', website: '', facebook: '', instagram: '', tiktok: '', telegram: '', other: '' },
      },
    ]);
    setTagsDraft((prev) => ({ ...prev, [tempId]: '' }));
    setExpandedSiteIds((prev) => [...prev, tempId]);
    setSelectedAdminSiteId(tempId);
  };

  const handleUpdateSite = (id: string, patch: Partial<HubSite>) => {
    setSites((prev) =>
      prev.map((item) => (item.id === id ? { ...item, ...patch } : item))
    );
  };

  const handleTagsTextChange = (id: string, rawText: string) => {
    setTagsDraft((prev) => ({ ...prev, [id]: rawText }));
    handleUpdateSite(id, { tags: parseTagsInput(rawText) });
  };

  const handleMoveSite = (index: number, direction: -1 | 1) => {
    const target = index + direction;
    if (target < 0 || target >= sites.length) return;
    setSites((prev) => {
      const next = [...prev];
      const [moved] = next.splice(index, 1);
      next.splice(target, 0, moved);
      return next.map((item, idx) => ({ ...item, order: idx + 1 }));
    });
  };

  const handleDeleteSite = (id: string) => {
    if (selectedAdminSiteId === id) setSelectedAdminSiteId(null);
    setSites((prev) =>
      prev
        .filter((item) => item.id !== id)
        .map((item, idx) => ({ ...item, order: idx + 1 }))
    );
    if (!id.startsWith('temp-')) {
      setDeletedSiteIds((prev) => [...prev, id]);
    }
  };

  const handleSave = async () => {
    setSaveFeedback(null);

    if (!profile.name.trim()) {
      setSaveFeedback({ type: 'error', text: 'Le nom ne peut pas être vide.' });
      return;
    }

    for (const s of sites) {
      if (!s.name.trim() || !s.url.trim()) {
        setSaveFeedback({
          type: 'error',
          text: 'Chaque site doit contenir un nom et une URL valide.',
        });
        return;
      }
    }

    setSaving(true);
    const { error, isPermissionError } = await saveHubDataToFirebase(
      profile,
      sites,
      deletedSiteIds
    );
    setSaving(false);

    if (error) {
      setSaveFeedback({
        type: 'error',
        text: isPermissionError
          ? 'Firebase bloque l’écriture car les règles de sécurité (firestore.rules) ne sont pas encore à jour sur votre projet.'
          : error,
        isPermissionError,
      });
      return;
    }

    setDeletedSiteIds([]);
    setSaveFeedback({
      type: 'success',
      text: 'Toutes vos modifications ont été enregistrées en direct dans la base de données.',
    });
  };

  const handleCopyRules = async () => {
    try {
      await navigator.clipboard.writeText(FIRESTORE_RULES_TEXT);
      setRulesCopied(true);
      window.setTimeout(() => setRulesCopied(false), 2500);
    } catch {
      setRulesCopied(false);
    }
  };

  const filteredAdminSites = sites.filter((site) => {
    if (selectedAdminSiteId) return site.id === selectedAdminSiteId;
    const query = siteSearchQuery.trim().toLowerCase();
    if (!query) return true;
    return [site.name, site.url, site.category, site.description_short, site.description_long, ...(site.tags || [])]
      .join(' ').toLowerCase().includes(query);
  });

  const filteredAdminSitesWithIndex = filteredAdminSites.map((site) => ({
    site,
    index: sites.findIndex((item) => item.id === site.id),
  }));

  const currentUrl =
    typeof window !== 'undefined' ? window.location.href : '/zack-gestion-prive';

  return (
    <div className="min-h-screen flex flex-col bg-[#FAFAF8] text-[#1F1F1F] dark:bg-[#121212] dark:text-[#E5E5E5] transition-colors duration-200">
      {/* Top Bar */}
      <header className="w-full border-b border-[#1F1F1F]/10 dark:border-[#E5E5E5]/10 bg-[#FAFAF8]/90 dark:bg-[#121212]/90 backdrop-blur-sm">
        <div className="max-w-[1180px] mx-auto px-5 sm:px-8 py-4 flex items-center justify-between gap-6">
          <div className="flex items-center gap-4 min-w-0">
            <a
              href="/"
              onClick={(e) => {
                e.preventDefault();
                onNavigateHome();
              }}
              className="inline-flex items-center gap-1.5 text-sm font-medium text-[#1F1F1F]/70 dark:text-[#E5E5E5]/70 hover:text-[#FF6B35] transition-colors whitespace-nowrap shrink-0"
            >
              <ArrowLeft className="w-4 h-4" aria-hidden="true" />
              <span>Retour au site</span>
            </a>
            <span
              className="text-[#1F1F1F]/20 dark:text-[#E5E5E5]/20"
              aria-hidden="true"
            >
              /
            </span>
            <span className="font-display text-base sm:text-lg font-bold tracking-tight truncate">
              Sitocarré² · Admin
            </span>
          </div>

          <div className="flex items-center gap-3 shrink-0">
            <ThemeToggle theme={theme} onToggle={onToggleTheme} variant="compact" />
          </div>
        </div>
      </header>

      <main className="flex-1 w-full max-w-[1180px] mx-auto px-5 sm:px-8 py-8 sm:py-10">
        {authLoading ? (
          <div className="max-w-md mx-auto mt-16 rounded-2xl border border-[#1F1F1F]/10 dark:border-[#E5E5E5]/10 bg-white dark:bg-[#191919] p-8 text-center">
            <p className="text-sm text-[#1F1F1F]/70 dark:text-[#E5E5E5]/70">
              Vérification de votre session en cours...
            </p>
          </div>
        ) : !user ? (
          /* Google Sign-In Screen */
          <div className="max-w-md mx-auto mt-8 sm:mt-14 rounded-2xl border border-[#1F1F1F]/10 dark:border-[#E5E5E5]/10 bg-white dark:bg-[#191919] p-6 sm:p-8 space-y-5">
            <div className="w-11 h-11 rounded-xl bg-[#FF6B35]/12 text-[#FF6B35] flex items-center justify-center">
              <Lock className="w-5 h-5" aria-hidden="true" />
            </div>

            <div>
              <h1 className="font-display text-2xl font-bold tracking-tight">
                Connexion administrateur
              </h1>
              <p className="mt-2 text-sm text-[#1F1F1F]/70 dark:text-[#E5E5E5]/70">
                Connectez-vous en un clic avec votre compte Google{' '}
                <strong className="font-semibold text-[#1F1F1F] dark:text-[#E5E5E5]">
                  {ADMIN_EMAIL}
                </strong>
                . Tout autre compte sera automatiquement refusé.
              </p>
            </div>

            <button
              type="button"
              onClick={handleGoogleSignIn}
              disabled={signingIn}
              className="w-full inline-flex items-center justify-center gap-2.5 px-5 py-3 rounded-xl bg-[#FF6B35] text-white text-sm font-semibold hover:bg-[#e85c29] disabled:opacity-60 transition-colors cursor-pointer"
            >
              <span>
                {signingIn
                  ? 'Ouverture de Google...'
                  : 'Se connecter avec Google'}
              </span>
            </button>

            {authError && (
              <div
                role="alert"
                className="p-3.5 rounded-xl text-xs leading-relaxed border border-red-500/30 bg-red-500/10 text-red-700 dark:text-red-300 space-y-2.5"
              >
                <p>{authError.message}</p>
                {authError.isNetworkOrFrameIssue && (
                  <a
                    href={currentUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#FF6B35] text-white font-semibold hover:bg-[#e85c29] transition-colors"
                  >
                    <span>Ouvrir dans un nouvel onglet</span>
                    <ExternalLink className="w-3.5 h-3.5" aria-hidden="true" />
                  </a>
                )}
              </div>
            )}
          </div>
        ) : !isAuthorized ? (
          /* Unauthorized Google Account Guard */
          <div className="max-w-md mx-auto mt-12 rounded-2xl border border-red-500/30 bg-white dark:bg-[#191919] p-6 sm:p-8 text-center space-y-4">
            <div className="w-12 h-12 rounded-xl bg-red-500/10 text-red-600 dark:text-red-400 flex items-center justify-center mx-auto">
              <ShieldAlert className="w-6 h-6" aria-hidden="true" />
            </div>
            <h1 className="font-display text-2xl font-bold">Accès refusé</h1>
            <p className="text-sm text-[#1F1F1F]/75 dark:text-[#E5E5E5]/75">
              Vous êtes connecté avec <strong>{user.email}</strong>. Seul le compte{' '}
              <strong>{ADMIN_EMAIL}</strong> est autorisé à modifier Sitocarré².
            </p>
            <button
              type="button"
              onClick={handleSignOut}
              className="inline-flex items-center justify-center gap-2 px-5 py-2.5 rounded-xl bg-[#FF6B35] text-white text-sm font-semibold hover:bg-[#e85c29] cursor-pointer"
            >
              <LogOut className="w-4 h-4" aria-hidden="true" />
              <span>Déconnexion</span>
            </button>
          </div>
        ) : (
          /* Authenticated Admin Editor */
          <div className="space-y-6">
            {/* Top Toolbar */}
            <div className="rounded-2xl border border-[#1F1F1F]/10 dark:border-[#E5E5E5]/10 bg-white dark:bg-[#191919] p-5 sm:p-6 flex flex-wrap items-center justify-between gap-4">
              <div>
                <h1 className="font-display text-2xl font-bold tracking-tight">
                  Administration Sitocarré²
                </h1>
                <p className="text-xs text-[#1F1F1F]/65 dark:text-[#E5E5E5]/65 mt-0.5">
                  Connecté en tant que {user.email}
                </p>
              </div>

              <div className="flex flex-wrap items-center gap-3">
                <button
                  type="button"
                  onClick={handleSave}
                  disabled={saving}
                  className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-[#FF6B35] text-white text-sm font-semibold hover:bg-[#e85c29] disabled:opacity-60 transition-colors cursor-pointer whitespace-nowrap"
                >
                  <Save className="w-4 h-4" aria-hidden="true" />
                  <span>{saving ? 'Sauvegarde...' : 'Sauvegarder'}</span>
                </button>

                <button
                  type="button"
                  onClick={handleSignOut}
                  className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl border border-[#1F1F1F]/15 dark:border-[#E5E5E5]/15 text-sm font-medium hover:border-[#FF6B35] hover:text-[#FF6B35] transition-colors cursor-pointer whitespace-nowrap"
                >
                  <LogOut className="w-4 h-4" aria-hidden="true" />
                  <span>Déconnexion</span>
                </button>
              </div>
            </div>

            {adminSection === 'overview' ? (
              <section className="rounded-2xl border border-[#1F1F1F]/10 dark:border-[#E5E5E5]/10 bg-white dark:bg-[#191919] p-4 sm:p-5 space-y-4">
                <div className="flex items-center gap-2 text-sm font-semibold"><LayoutDashboard className="w-4 h-4 text-[#579FFF]" />Centre de gestion</div>
                <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-3">
                  {[
                    { id: 'catalog', label: 'Catalogue', description: 'Ajouter et modifier les sites', icon: Layers },
                    { id: 'requests', label: 'Demandes de référencement', description: 'Examiner et traiter les demandes', icon: ClipboardList },
                    { id: 'sections', label: 'Accueil public', description: 'Organiser les sections et les pépites', icon: Globe },
                    { id: 'sponsors', label: 'Visibilité payante', description: 'Gérer les sponsorisations', icon: Megaphone },
                    { id: 'profile', label: 'Profil', description: 'Identité et présentation de Sitocarré²', icon: UserRound },
                    { id: 'contacts', label: 'Contacts', description: 'E-mail, WhatsApp et réseaux sociaux', icon: Globe },
                    { id: 'security', label: 'Sécurité', description: 'Accès administrateur et protections', icon: Settings },
                  ].map((item) => {
                    const Icon = item.icon;
                    return (
                      <button key={item.id} type="button" onClick={() => setAdminSection(item.id)} className="min-h-[116px] flex flex-col items-start justify-between gap-3 rounded-2xl border border-[#1F1F1F]/10 dark:border-[#E5E5E5]/10 bg-[#FAFAF8] dark:bg-[#121212] p-4 text-left transition-all hover:border-[#579FFF]/70 hover:shadow-sm">
                        <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-[#579FFF]/12 text-[#579FFF]"><Icon className="h-4 w-4" /></span>
                        <span><span className="block text-sm font-semibold">{item.label}</span><span className="mt-1 block text-xs leading-relaxed opacity-60">{item.description}</span></span>
                      </button>
                    );
                  })}
                </div>
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 pt-1">
                  <div className="rounded-xl bg-[#FAFAF8] dark:bg-[#121212] p-3"><p className="text-xs opacity-60">Sites référencés</p><p className="mt-1 text-xl font-bold">{sites.length}</p></div>
                  <div className="rounded-xl bg-[#FAFAF8] dark:bg-[#121212] p-3"><p className="text-xs opacity-60">Sites épinglés</p><p className="mt-1 text-xl font-bold">{sites.filter((site) => site.pinned).length}</p></div>
                  <div className="rounded-xl bg-[#FAFAF8] dark:bg-[#121212] p-3"><p className="text-xs opacity-60">Mes projets</p><p className="mt-1 text-xl font-bold">{sites.filter((site) => site.is_mine).length}</p></div>
                  <div className="rounded-xl bg-[#FAFAF8] dark:bg-[#121212] p-3"><p className="text-xs opacity-60">Compte admin</p><p className="mt-1 text-sm font-bold truncate">Sécurisé</p></div>
                </div>
              </section>
            ) : (
              <div className="space-y-4">
                <button type="button" onClick={() => setAdminSection('overview')} className="inline-flex items-center gap-2 rounded-xl border border-[#1F1F1F]/10 dark:border-[#E5E5E5]/10 px-3.5 py-2 text-sm font-medium transition-colors hover:border-[#579FFF] hover:text-[#579FFF]">
                  <ArrowLeft className="h-4 w-4" /> Retour au centre de gestion
                </button>
                <div className="rounded-2xl border border-[#1F1F1F]/10 dark:border-[#E5E5E5]/10 bg-white dark:bg-[#191919] px-5 py-4">
                  <p className="text-xs font-medium uppercase tracking-wide text-[#579FFF]">Sitocarré² · Administration</p>
                  <h2 className="mt-1 text-xl font-bold">{({catalog:'Catalogue',requests:'Demandes de référencement',sections:'Accueil public',sponsors:'Visibilité payante',profile:'Profil',contacts:'Contacts',security:'Sécurité'})[adminSection] || 'Gestion'}</h2>
                  <p className="mt-1 text-xs opacity-60">Espace de gestion dédié · Vos modifications restent disponibles dans cette session.</p>
                </div>
              </div>
            )}
            {migrationBanner && (
              <div
                role="status"
                className="p-4 rounded-xl text-sm border border-[#FF6B35]/30 bg-[#FF6B35]/10 text-[#1F1F1F] dark:text-[#E5E5E5]"
              >
                {migrationBanner}
              </div>
            )}

            {saveFeedback && (
              <div
                role="status"
                className={`p-4 rounded-xl text-sm border space-y-3 ${
                  saveFeedback.type === 'error'
                    ? 'border-red-500/30 bg-red-500/10 text-red-700 dark:text-red-300'
                    : 'border-[#FF6B35]/30 bg-[#FF6B35]/10 text-[#1F1F1F] dark:text-[#E5E5E5]'
                }`}
              >
                <p>{saveFeedback.text}</p>
                {saveFeedback.isPermissionError && (
                  <div className="flex flex-wrap items-center gap-2.5 pt-1">
                    <button
                      type="button"
                      onClick={handleCopyRules}
                      className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-[#FF6B35] text-white text-xs font-semibold hover:bg-[#e85c29] cursor-pointer"
                    >
                      {rulesCopied ? (
                        <>
                          <Check className="w-3.5 h-3.5" aria-hidden="true" />
                          <span>Règles copiées !</span>
                        </>
                      ) : (
                        <>
                          <Copy className="w-3.5 h-3.5" aria-hidden="true" />
                          <span>1. Copier les règles</span>
                        </>
                      )}
                    </button>
                    <a
                      href={FIREBASE_CONSOLE_RULES_URL}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-current text-xs font-semibold hover:opacity-80"
                    >
                      <span>2. Coller &amp; Publier dans Firebase</span>
                      <ExternalLink className="w-3.5 h-3.5" aria-hidden="true" />
                    </a>
                  </div>
                )}
              </div>
            )}

            {adminSection === 'requests' && <div className="rounded-2xl border border-[#1F1F1F]/10 dark:border-[#E5E5E5]/10 bg-white dark:bg-[#191919] p-4 sm:p-5"><SiteSubmissionAdminPanel /></div>}

            {adminSection === 'sections' && <div className="rounded-2xl border border-[#1F1F1F]/10 dark:border-[#E5E5E5]/10 bg-white dark:bg-[#191919] p-3.5"><HubSectionsAdmin sites={sites} /></div>}

            {adminSection === 'sponsors' && <details open className="rounded-xl border border-[#FF6B35]/20 bg-white dark:bg-[#191919] p-3.5">
              <summary className="cursor-pointer list-none flex items-center justify-between gap-3 text-sm font-semibold text-[#FF6B35]">Gestion des sites sponsorisés <span className="text-xs opacity-60">Ouvrir</span></summary>
              <div className="pt-3"><SponsoredAdminPanel /></div>
            </details>}

            {adminSection === 'security' && <details open className="rounded-xl border border-[#1F1F1F]/10 dark:border-[#E5E5E5]/10 bg-white dark:bg-[#191919] p-3.5">
              <summary className="cursor-pointer list-none text-sm font-semibold text-[#FF6B35]">Sécurité et accès administrateur</summary>
              <div className="pt-3 space-y-4">
                <section className="rounded-xl border border-[#FF6B35]/20 bg-[#FF6B35]/[0.04] p-4 space-y-3">
                  <h3 className="text-sm font-semibold">Activer les demandes de référencement</h3>
                  <p className="text-xs leading-5 opacity-75">Avant le premier test client, activez le fournisseur « E-mail / Mot de passe » dans Firebase Authentication, puis publiez les nouvelles règles Firestore ci-dessous. Sans ces deux étapes, la création de compte ou l’envoi des demandes sera bloqué.</p>
                  <div className="flex flex-wrap gap-2">
                    <button type="button" onClick={handleCopyRules} className="inline-flex items-center gap-2 rounded-xl bg-[#FF6B35] px-3.5 py-2.5 text-xs font-semibold text-white hover:bg-[#e85c29]">
                      {rulesCopied ? <Check className="h-3.5 w-3.5"/> : <Copy className="h-3.5 w-3.5"/>}
                      {rulesCopied ? 'Règles copiées !' : 'Copier les règles Firestore'}
                    </button>
                    <a href={FIREBASE_CONSOLE_RULES_URL} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-2 rounded-xl border border-current px-3.5 py-2.5 text-xs font-semibold hover:border-[#FF6B35] hover:text-[#FF6B35]">
                      Ouvrir Firebase Rules <ExternalLink className="h-3.5 w-3.5"/>
                    </a>
                  </div>
                  <p className="text-[11px] leading-5 opacity-65">Dans Firebase : collez le texte copié dans l’éditeur Rules, puis cliquez sur Publier. Cette étape est manuelle ; le déploiement du site ne publie pas automatiquement les règles de la base.</p>
                </section>
            <section className="rounded-2xl border border-[#1F1F1F]/10 dark:border-[#E5E5E5]/10 bg-white dark:bg-[#191919] p-5 sm:p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
              <div className="flex items-start gap-3.5">
                <div className="w-10 h-10 rounded-xl bg-[#FAFAF8] dark:bg-[#121212] border border-[#1F1F1F]/10 dark:border-[#E5E5E5]/10 flex items-center justify-center text-[#FF6B35] shrink-0">
                  {profile.hide_login_prompt ? (
                    <EyeOff className="w-5 h-5" aria-hidden="true" />
                  ) : (
                    <Eye className="w-5 h-5" aria-hidden="true" />
                  )}
                </div>
                <div>
                  <h2 className="font-display text-base font-semibold">
                    Visibilité de la connexion sur le site public
                  </h2>
                  <p className="mt-1 text-xs leading-relaxed text-[#1F1F1F]/70 dark:text-[#E5E5E5]/70">
                    {profile.hide_login_prompt
                      ? 'Masquée : la boîte de connexion dans le menu est cachée aux visiteurs. Accédez à la page privée /zack-gestion-prive pour revenir ici.'
                      : 'Visible : le bouton de connexion apparaît dans le menu. Activez le masquage et cliquez sur Sauvegarder pour protéger l’accès.'}
                  </p>
                </div>
              </div>

              <button
                type="button"
                role="switch"
                aria-checked={profile.hide_login_prompt}
                onClick={() =>
                  setProfile({
                    ...profile,
                    hide_login_prompt: !profile.hide_login_prompt,
                  })
                }
                className={`px-4 py-2.5 rounded-xl text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                  profile.hide_login_prompt
                    ? 'bg-[#FF6B35] text-white hover:bg-[#e85c29]'
                    : 'border border-[#1F1F1F]/15 dark:border-[#E5E5E5]/15 bg-[#FAFAF8] dark:bg-[#121212] hover:border-[#FF6B35]'
                }`}
              >
                {profile.hide_login_prompt
                  ? 'Connexion masquée (Cliquer pour afficher)'
                  : 'Masquer la page de connexion'}
              </button>
            </section>
              </div>
            </details>}

            {/* Structured 2-column Admin Workspace */}
            {(adminSection === 'profile' || adminSection === 'catalog') && <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
              {/* Left: Profile & Socials */}
              {adminSection === 'profile' && <section className="lg:col-span-5 rounded-2xl border border-[#1F1F1F]/10 dark:border-[#E5E5E5]/10 bg-white dark:bg-[#191919] p-6 space-y-5">
                <h2 className="font-display text-lg font-semibold">
                  Profil &amp; Coordonnées
                </h2>

                <div className="space-y-3">
                  <div className="flex items-center gap-4">
                    <img
                      src={sanitizeImageSrc(profile.photo_url)}
                      alt="Aperçu profil"
                      referrerPolicy="no-referrer"
                      className="w-16 h-16 rounded-full object-cover border border-[#1F1F1F]/15 dark:border-[#E5E5E5]/15 shrink-0"
                    />
                    <div className="flex-1 min-w-0 space-y-2">
                      <input
                        ref={photoInputRef}
                        type="file"
                        accept="image/*"
                        onChange={handlePhotoFileChange}
                        className="sr-only"
                      />
                      <button
                        type="button"
                        onClick={() => photoInputRef.current?.click()}
                        disabled={photoUploading}
                        className="inline-flex items-center gap-2 px-3.5 py-2 rounded-xl border border-[#1F1F1F]/15 dark:border-[#E5E5E5]/15 bg-[#FAFAF8] dark:bg-[#121212] text-xs font-semibold hover:border-[#FF6B35] hover:text-[#FF6B35] transition-colors cursor-pointer"
                      >
                        <Upload className="w-3.5 h-3.5 text-[#FF6B35]" aria-hidden="true" />
                        <span>
                          {photoUploading
                            ? 'Optimisation...'
                            : 'Importer une photo'}
                        </span>
                      </button>
                      <p className="text-[11px] text-[#1F1F1F]/55 dark:text-[#E5E5E5]/55">
                        JPG, PNG ou WebP recadré et compressé automatiquement.
                      </p>
                    </div>
                  </div>

                  {photoError && (
                    <p className="text-xs text-red-600 dark:text-red-400">
                      {photoError}
                    </p>
                  )}

                  <div>
                    <label className="block text-xs font-medium text-[#1F1F1F]/70 dark:text-[#E5E5E5]/70 mb-1">
                      Ou URL de la photo
                    </label>
                    <input
                      type="url"
                      value={
                        profile.photo_url.startsWith('data:image/')
                          ? ''
                          : profile.photo_url
                      }
                      onChange={(e) =>
                        setProfile({ ...profile, photo_url: e.target.value })
                      }
                      placeholder={
                        profile.photo_url.startsWith('data:image/')
                          ? 'Photo importée depuis votre appareil'
                          : 'https://...'
                      }
                      className="w-full px-3.5 py-2 rounded-xl border border-[#1F1F1F]/15 dark:border-[#E5E5E5]/15 bg-[#FAFAF8] dark:bg-[#121212] text-sm focus:outline-none focus:border-[#FF6B35]"
                    />
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-medium text-[#1F1F1F]/70 dark:text-[#E5E5E5]/70 mb-1">
                    Nom
                  </label>
                  <input
                    type="text"
                    value={profile.name}
                    onChange={(e) => setProfile({ ...profile, name: e.target.value })}
                    className="w-full px-3.5 py-2 rounded-xl border border-[#1F1F1F]/15 dark:border-[#E5E5E5]/15 bg-[#FAFAF8] dark:bg-[#121212] text-sm focus:outline-none focus:border-[#FF6B35]"
                  />
                </div>

                <div>
                  <label className="block text-xs font-medium text-[#1F1F1F]/70 dark:text-[#E5E5E5]/70 mb-1">
                    Bio (accroche)
                  </label>
                  <textarea
                    rows={2}
                    value={profile.bio}
                    onChange={(e) => setProfile({ ...profile, bio: e.target.value })}
                    className="w-full px-3.5 py-2 rounded-xl border border-[#1F1F1F]/15 dark:border-[#E5E5E5]/15 bg-[#FAFAF8] dark:bg-[#121212] text-sm focus:outline-none focus:border-[#FF6B35]"
                  />
                </div>

                <div>
                  <label className="block text-xs font-medium text-[#1F1F1F]/70 dark:text-[#E5E5E5]/70 mb-1">
                    Description
                  </label>
                  <textarea
                    rows={4}
                    value={profile.description}
                    onChange={(e) =>
                      setProfile({ ...profile, description: e.target.value })
                    }
                    className="w-full px-3.5 py-2 rounded-xl border border-[#1F1F1F]/15 dark:border-[#E5E5E5]/15 bg-[#FAFAF8] dark:bg-[#121212] text-sm focus:outline-none focus:border-[#FF6B35]"
                  />
                </div>

              </section>}
              {/* Catalogue management */}
              {adminSection === 'catalog' && <details open className="lg:col-span-7 rounded-xl border border-[#1F1F1F]/10 dark:border-[#E5E5E5]/10 bg-white dark:bg-[#191919] p-3.5">
                <summary className="cursor-pointer list-none flex items-center justify-between gap-3 text-sm font-semibold text-[#FF6B35]">Gestion du catalogue ({sites.length}) <span className="text-xs opacity-60">Ouvrir</span></summary>
                <div className="pt-3">
              <section className="lg:col-span-7 rounded-2xl border border-[#1F1F1F]/10 dark:border-[#E5E5E5]/10 bg-white dark:bg-[#191919] p-6 space-y-5">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <h2 className="font-display text-lg font-semibold">
                      Sites du hub ({sites.length})
                    </h2>
                    <p className="text-xs text-[#1F1F1F]/65 dark:text-[#E5E5E5]/65">
                      Ajoutez, épinglez, catégorisez et ordonnez les sites de votre annuaire.
                    </p>
                  </div>

                  <button
                    type="button"
                    onClick={handleAddSite}
                    className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-[#FAFAF8] dark:bg-[#121212] border border-[#1F1F1F]/15 dark:border-[#E5E5E5]/15 text-sm font-medium hover:border-[#FF6B35] hover:text-[#FF6B35] transition-colors cursor-pointer"
                  >
                    <Plus className="w-4 h-4 text-[#FF6B35]" aria-hidden="true" />
                    <span>Ajouter un site</span>
                  </button>
                </div>

                {sites.length === 0 ? (
                  <div className="rounded-xl border border-dashed border-[#1F1F1F]/20 dark:border-[#E5E5E5]/20 p-8 text-center text-sm text-[#1F1F1F]/65 dark:text-[#E5E5E5]/65">
                    Aucun site pour l’instant. Cliquez sur « Ajouter un site » pour commencer.
                  </div>
                ) : (
                  <div className="space-y-3">
                    {selectedAdminSiteId && (
                      <button type="button" onClick={() => setSelectedAdminSiteId(null)} className="inline-flex items-center gap-2 rounded-xl border border-[#1F1F1F]/10 dark:border-[#E5E5E5]/10 px-3.5 py-2 text-sm font-medium hover:border-[#579FFF] hover:text-[#579FFF]">
                        <ArrowLeft className="h-4 w-4" /> Retour à la liste des sites
                      </button>
                    )}
                    <div className="relative">
                      <Search className="w-4 h-4 text-[#1F1F1F]/45 dark:text-[#E5E5E5]/45 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" aria-hidden="true" />
                      <input type="search" value={siteSearchQuery} onChange={(e) => setSiteSearchQuery(e.target.value)} placeholder="Rechercher un site par nom, catégorie ou mot-clé..." aria-label="Rechercher dans les sites de l’administration" className="w-full pl-10 pr-4 py-2.5 rounded-xl border border-[#1F1F1F]/15 dark:border-[#E5E5E5]/15 bg-white dark:bg-[#191919] text-sm focus:outline-none focus:border-[#FF6B35]" />
                    </div>
                    <p className="text-xs text-[#1F1F1F]/55 dark:text-[#E5E5E5]/55">{filteredAdminSites.length} résultat(s)</p>
                    {filteredAdminSites.length === 0 ? (
                      <div className="rounded-xl border border-dashed border-[#1F1F1F]/20 dark:border-[#E5E5E5]/20 p-6 text-center text-sm text-[#1F1F1F]/60 dark:text-[#E5E5E5]/60">Aucun site ne correspond à cette recherche.</div>
                    ) : filteredAdminSitesWithIndex.map(({ site, index }) => (
                      <div
                        key={site.id}
                        className="rounded-xl border border-[#1F1F1F]/12 dark:border-[#E5E5E5]/12 bg-[#FAFAF8] dark:bg-[#121212] p-4 sm:p-5 space-y-3.5"
                      >
                        <button type="button" onClick={() => { setSelectedAdminSiteId(site.id); setExpandedSiteIds((prev) => prev.includes(site.id) ? prev : [...prev, site.id]); }} aria-expanded={expandedSiteIds.includes(site.id)} className="w-full flex items-center gap-3 text-left">
                          <SiteFavicon url={site.url} name={site.name} size="sm" />
                          <span className="min-w-0 flex-1"><span className="block text-sm font-semibold truncate">{site.name}</span><span className="block mt-0.5 text-[11px] text-[#1F1F1F]/55 dark:text-[#E5E5E5]/55 truncate">{site.category}</span></span>
                          <span className="text-xs font-medium text-[#FF6B35]">Ouvrir la fiche</span>
                        </button>
                        {expandedSiteIds.includes(site.id) && (
                          <div className="space-y-3.5 pt-3 border-t border-[#1F1F1F]/10 dark:border-[#E5E5E5]/10">
                        {/* Card Top Actions */}
                        <div className="flex flex-wrap items-center justify-between gap-3">
                          <div className="flex items-center gap-2.5 min-w-0">
                            <SiteFavicon url={site.url} name={site.name} size="sm" />
                            <span className="text-xs font-medium text-[#1F1F1F]/60 dark:text-[#E5E5E5]/60 tabular-nums">
                              Site #{index + 1}
                            </span>
                          </div>

                          <div className="flex flex-wrap items-center gap-1.5">
                            <button
                              type="button"
                              onClick={() =>
                                handleUpdateSite(site.id, { pinned: !site.pinned })
                              }
                              className={`inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs font-medium border transition-colors cursor-pointer ${
                                site.pinned
                                  ? 'bg-[#FF6B35] text-white border-[#FF6B35]'
                                  : 'bg-white dark:bg-[#191919] border-[#1F1F1F]/12 dark:border-[#E5E5E5]/12 hover:border-[#FF6B35]'
                              }`}
                            >
                              <Pin className="w-3.5 h-3.5" aria-hidden="true" />
                              <span>{site.pinned ? 'Épinglé' : 'Épingler'}</span>
                            </button>

                            <button
                              type="button"
                              onClick={() =>
                                handleUpdateSite(site.id, {
                                  admin_discover: !site.admin_discover,
                                  is_mine: site.admin_discover ? site.is_mine : false,
                                })
                              }
                              aria-pressed={Boolean(site.admin_discover)}
                              className={`inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs font-medium border transition-colors cursor-pointer ${
                                site.admin_discover
                                  ? 'bg-[#579FFF] text-white border-[#579FFF]'
                                  : 'bg-white dark:bg-[#191919] border-[#1F1F1F]/12 dark:border-[#E5E5E5]/12 hover:border-[#579FFF]'
                              }`}
                            >
                              <Sparkles className="w-3.5 h-3.5" aria-hidden="true" />
                              <span>{site.admin_discover ? 'Retirer de À découvrir' : 'Ajouter à À découvrir · Gratuit'}</span>
                            </button>

                            <button
                              type="button"
                              onClick={() =>
                                handleUpdateSite(site.id, { is_mine: !site.is_mine, paid_listing: site.is_mine ? site.paid_listing : false })
                              }
                              className={`inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs font-medium border transition-colors cursor-pointer ${
                                site.is_mine
                                  ? 'bg-[#1F1F1F] text-white dark:bg-[#E5E5E5] dark:text-[#121212] border-transparent'
                                  : 'bg-white dark:bg-[#191919] border-[#1F1F1F]/12 dark:border-[#E5E5E5]/12 hover:border-[#FF6B35]'
                              }`}
                            >
                              <Sparkles className="w-3.5 h-3.5" aria-hidden="true" />
                              <span>
                                {site.is_mine ? 'Mon projet' : 'Marquer comme mes projets'}
                              </span>
                            </button>

                            <button
                              type="button"
                              onClick={() => handleMoveSite(index, -1)}
                              disabled={index === 0}
                              aria-label="Monter ce site"
                              className="p-2 rounded-lg border border-[#1F1F1F]/10 dark:border-[#E5E5E5]/10 bg-white dark:bg-[#191919] hover:border-[#FF6B35] disabled:opacity-35 cursor-pointer"
                            >
                              <ArrowUp className="w-3.5 h-3.5" aria-hidden="true" />
                            </button>
                            <button
                              type="button"
                              onClick={() => handleMoveSite(index, 1)}
                              disabled={index === sites.length - 1}
                              aria-label="Descendre ce site"
                              className="p-2 rounded-lg border border-[#1F1F1F]/10 dark:border-[#E5E5E5]/10 bg-white dark:bg-[#191919] hover:border-[#FF6B35] disabled:opacity-35 cursor-pointer"
                            >
                              <ArrowDown className="w-3.5 h-3.5" aria-hidden="true" />
                            </button>
                            <button
                              type="button"
                              onClick={() => handleDeleteSite(site.id)}
                              aria-label="Supprimer ce site"
                              className="p-2 rounded-lg border border-red-500/20 text-red-600 dark:text-red-400 hover:bg-red-500/10 cursor-pointer"
                            >
                              <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                            </button>
                          </div>
                        </div>

                        {/* Name + URL */}
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                          <div>
                            <label className="block text-xs text-[#1F1F1F]/65 dark:text-[#E5E5E5]/65 mb-1">
                              Nom du site
                            </label>
                            <input
                              type="text"
                              value={site.name}
                              onChange={(e) =>
                                handleUpdateSite(site.id, { name: e.target.value })
                              }
                              className="w-full px-3 py-2 rounded-lg border border-[#1F1F1F]/15 dark:border-[#E5E5E5]/15 bg-white dark:bg-[#191919] text-sm focus:outline-none focus:border-[#FF6B35]"
                            />
                          </div>

                          <div>
                            <label className="block text-xs text-[#1F1F1F]/65 dark:text-[#E5E5E5]/65 mb-1">
                              URL de destination
                            </label>
                            <input
                              type="url"
                              value={site.url}
                              onChange={(e) =>
                                handleUpdateSite(site.id, { url: e.target.value })
                              }
                              placeholder="https://..."
                              className="w-full px-3 py-2 rounded-lg border border-[#1F1F1F]/15 dark:border-[#E5E5E5]/15 bg-white dark:bg-[#191919] text-sm focus:outline-none focus:border-[#FF6B35]"
                            />
                          </div>
                        </div>

                        {/* Category + Pricing + Order */}
                        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                          <div>
                            <label className="block text-xs text-[#1F1F1F]/65 dark:text-[#E5E5E5]/65 mb-1">
                              Catégorie
                            </label>
                            <select
                              value={site.category}
                              onChange={(e) =>
                                handleUpdateSite(site.id, { category: e.target.value })
                              }
                              className="w-full px-3 py-2 rounded-lg border border-[#1F1F1F]/15 dark:border-[#E5E5E5]/15 bg-white dark:bg-[#191919] text-sm focus:outline-none focus:border-[#FF6B35]"
                            >
                              {FIXED_CATEGORIES.map((category) => (
                                <option key={category} value={category}>
                                  {category}
                                </option>
                              ))}
                            </select>
                          </div>

                          <div>
                            <label className="block text-xs text-[#1F1F1F]/65 dark:text-[#E5E5E5]/65 mb-1">
                              Tarif
                            </label>
                            <select
                              value={site.pricing}
                              onChange={(e) =>
                                handleUpdateSite(site.id, {
                                  pricing: e.target.value as SitePricing,
                                })
                              }
                              className="w-full px-3 py-2 rounded-lg border border-[#1F1F1F]/15 dark:border-[#E5E5E5]/15 bg-white dark:bg-[#191919] text-sm focus:outline-none focus:border-[#FF6B35]"
                            >
                              {(['gratuit', 'freemium', 'payant'] as const).map(
                                (key) => (
                                  <option key={key} value={key}>
                                    {PRICING_META[key].label}
                                  </option>
                                )
                              )}
                            </select>
                          </div>

                          <div>
                            <label className="block text-xs text-[#1F1F1F]/65 dark:text-[#E5E5E5]/65 mb-1">
                              Ordre
                            </label>
                            <input
                              type="number"
                              min={0}
                              max={1000}
                              value={site.order}
                              onChange={(e) =>
                                handleUpdateSite(site.id, {
                                  order: Number(e.target.value) || 0,
                                })
                              }
                              className="w-full px-3 py-2 rounded-lg border border-[#1F1F1F]/15 dark:border-[#E5E5E5]/15 bg-white dark:bg-[#191919] text-sm focus:outline-none focus:border-[#FF6B35]"
                            />
                          </div>
                        </div>

                        {/* Tags */}
                        <div>
                          <label className="block text-xs text-[#1F1F1F]/65 dark:text-[#E5E5E5]/65 mb-1">
                            Tags (séparés par des virgules)
                          </label>
                          <input
                            type="text"
                            value={tagsDraft[site.id] ?? site.tags.join(', ')}
                            onChange={(e) =>
                              handleTagsTextChange(site.id, e.target.value)
                            }
                            placeholder="ia, gratuit, productivité"
                            className="w-full px-3 py-2 rounded-lg border border-[#1F1F1F]/15 dark:border-[#E5E5E5]/15 bg-white dark:bg-[#191919] text-sm focus:outline-none focus:border-[#FF6B35]"
                          />
                        </div>

                        {/* Contacts du propriétaire */}
                        <div className="rounded-xl border border-[#FF6B35]/20 p-3.5 space-y-3">
                          <h3 className="text-xs font-semibold text-[#FF6B35]">Contacts du propriétaire (facultatif)</h3>
                          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                            {([
                              ['whatsapp', 'WhatsApp', 'Numéro avec indicatif'],
                              ['email', 'Email', 'adresse@email.com'],
                              ['website', 'Site du propriétaire', 'https://...'],
                              ['facebook', 'Facebook', 'https://...'],
                              ['instagram', 'Instagram', 'https://...'],
                              ['tiktok', 'TikTok', 'https://...'],
                              ['telegram', 'Telegram', 'https://t.me/... ou @nom'],
                              ['other', 'Autre contact', 'Lien ou contact'],
                            ] as const).map(([field, label, placeholder]) => (
                              <div key={field}>
                                <label className="block text-xs text-[#1F1F1F]/65 dark:text-[#E5E5E5]/65 mb-1">{label}</label>
                                <input
                                  type="text"
                                  value={site.owner_contacts?.[field] || ''}
                                  onChange={(e) => handleUpdateSite(site.id, {
                                    owner_contacts: { ...(site.owner_contacts || { whatsapp: '', email: '', website: '', facebook: '', instagram: '', tiktok: '', telegram: '', other: '' }), [field]: e.target.value },
                                  })}
                                  placeholder={placeholder}
                                  className="w-full px-3 py-2 rounded-lg border border-[#1F1F1F]/15 dark:border-[#E5E5E5]/15 bg-white dark:bg-[#191919] text-sm focus:outline-none focus:border-[#FF6B35]"
                                />
                              </div>
                            ))}
                          </div>
                          <p className="text-[11px] text-[#1F1F1F]/55 dark:text-[#E5E5E5]/55">Seuls les contacts renseignés seront visibles sur la fiche publique.</p>
                        </div>

                        {/* Descriptions */}
                        <div>
                          <label className="block text-xs text-[#1F1F1F]/65 dark:text-[#E5E5E5]/65 mb-1">
                            Description courte (carte)
                          </label>
                          <textarea
                            rows={2}
                            value={site.description_short}
                            onChange={(e) =>
                              handleUpdateSite(site.id, {
                                description_short: e.target.value,
                              })
                            }
                            className="w-full px-3 py-2 rounded-lg border border-[#1F1F1F]/15 dark:border-[#E5E5E5]/15 bg-white dark:bg-[#191919] text-sm focus:outline-none focus:border-[#FF6B35]"
                          />
                        </div>

                        <div>
                          <label className="block text-xs text-[#1F1F1F]/65 dark:text-[#E5E5E5]/65 mb-1">
                            Description longue (page détail /site/:id)
                          </label>
                          <textarea
                            rows={3}
                            value={site.description_long}
                            onChange={(e) =>
                              handleUpdateSite(site.id, {
                                description_long: e.target.value,
                              })
                            }
                            className="w-full px-3 py-2 rounded-lg border border-[#1F1F1F]/15 dark:border-[#E5E5E5]/15 bg-white dark:bg-[#191919] text-sm focus:outline-none focus:border-[#FF6B35]"
                          />
                        </div>
                          </div>
                        )}
                      </div>
                    ))}
                  </div>
                )}
              </section>
                </div>
              </details>}
            </div>}
            {adminSection === 'contacts' && <section className="rounded-2xl border border-[#1F1F1F]/10 dark:border-[#E5E5E5]/10 bg-white dark:bg-[#191919] p-5 sm:p-6 space-y-5">
              <div><h2 className="font-display text-lg font-semibold">Coordonnées et réseaux sociaux</h2><p className="mt-1 text-xs opacity-65">Ces informations sont gérées séparément du profil de présentation.</p></div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <label className="space-y-1 text-xs"><span>Email de contact public</span><input type="email" value={profile.contact_email} onChange={(e) => setProfile({ ...profile, contact_email: e.target.value })} className="w-full rounded-xl border border-[#1F1F1F]/15 dark:border-[#E5E5E5]/15 bg-[#FAFAF8] dark:bg-[#121212] px-3.5 py-2.5 text-sm" /></label>
                <label className="space-y-1 text-xs"><span>WhatsApp de contact direct</span><input type="tel" value={profile.socials.whatsapp} onChange={(e) => setProfile({ ...profile, socials: { ...profile.socials, whatsapp: e.target.value } })} placeholder="+509..." className="w-full rounded-xl border border-[#1F1F1F]/15 dark:border-[#E5E5E5]/15 bg-[#FAFAF8] dark:bg-[#121212] px-3.5 py-2.5 text-sm" />{profile.socials.whatsapp.trim() && <span className="block opacity-60">Lien : {buildWhatsAppUrl(profile.socials.whatsapp)}</span>}</label>
              </div>
              <div className="border-t border-[#1F1F1F]/10 dark:border-[#E5E5E5]/10 pt-4 space-y-3"><h3 className="text-sm font-semibold">Réseaux sociaux</h3>
                {([['tiktok','TikTok'],['instagram','Instagram'],['twitter','X / Twitter'],['youtube','YouTube'],['github','GitHub']] as const).map(([key,label]) => <label key={key} className="block space-y-1 text-xs"><span>{label}</span><input type="url" value={profile.socials[key]} onChange={(e) => setProfile({ ...profile, socials: { ...profile.socials, [key]: e.target.value } })} placeholder="https://..." className="w-full rounded-xl border border-[#1F1F1F]/15 dark:border-[#E5E5E5]/15 bg-[#FAFAF8] dark:bg-[#121212] px-3.5 py-2.5 text-sm" /></label>)}
              </div>
            </section>}
          </div>
        )}
      </main>
    </div>
  );
}
