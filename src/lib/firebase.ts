import { getApp, getApps, initializeApp } from 'firebase/app';
import {
  browserLocalPersistence,
  browserPopupRedirectResolver,
  getAuth,
  GoogleAuthProvider,
  indexedDBLocalPersistence,
  initializeAuth,
  signInWithPopup,
  signOut,
  createUserWithEmailAndPassword,
  signInWithEmailAndPassword,
  sendEmailVerification,
  sendPasswordResetEmail,
  reload,
  type Auth,
  type User,
} from 'firebase/auth';
import {
  collection,
  addDoc,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  getFirestore,
  initializeFirestore,
  persistentLocalCache,
  persistentMultipleTabManager,
  onSnapshot,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  Timestamp,
  where,
  updateDoc,
  writeBatch,
  type Firestore,
  type Unsubscribe,
} from 'firebase/firestore';
import firebaseConfig from '../../firebase-applet-config.json';
import {
  ADMIN_EMAIL,
  DEFAULT_PROFILE,
  FIXED_CATEGORIES,
  type HubSite,
  type ProfileData,
  type SitePricing,
  type SponsoredSite,
  type SponsorPlan,
  type SponsorContacts,
  type HubSections,
  normalizeHubSections,
  EMPTY_SPONSOR_CONTACTS,
} from '../types/hub';
import type { SiteSubmission, SiteSubmissionContacts, SiteSubmissionStatus } from '../types/siteSubmission';

const app = getApps().length === 0 ? initializeApp(firebaseConfig) : getApp();

let firestoreInstance: Firestore;
try {
  firestoreInstance = initializeFirestore(
    app,
    {
      // Use the standard transport unless the network requires long polling.
      experimentalAutoDetectLongPolling: true,
      // Keep the public catalog available on repeat visits and weak connections.
      localCache: persistentLocalCache({
        tabManager: persistentMultipleTabManager(),
      }),
    },
    firebaseConfig.firestoreDatabaseId
  );
} catch {
  firestoreInstance = getFirestore(app, firebaseConfig.firestoreDatabaseId);
}

let authInstance: Auth;
try {
  authInstance = initializeAuth(app, {
    persistence: [indexedDBLocalPersistence, browserLocalPersistence],
    popupRedirectResolver: browserPopupRedirectResolver,
  });
} catch {
  authInstance = getAuth(app);
}

export const db = firestoreInstance;
export const auth = authInstance;

export const FIREBASE_CONSOLE_RULES_URL = `https://console.firebase.google.com/project/${firebaseConfig.projectId}/firestore/databases/${firebaseConfig.firestoreDatabaseId}/rules`;

const googleProvider = new GoogleAuthProvider();
googleProvider.setCustomParameters({
  login_hint: ADMIN_EMAIL,
  prompt: 'select_account',
});

export enum OperationType {
  CREATE = 'create',
  UPDATE = 'update',
  DELETE = 'delete',
  LIST = 'list',
  GET = 'get',
  WRITE = 'write',
}

export interface FirestoreErrorInfo {
  error: string;
  operationType: OperationType;
  path: string | null;
  authInfo: {
    userId?: string | null;
    email?: string | null;
    emailVerified?: boolean | null;
    isAnonymous?: boolean | null;
    tenantId?: string | null;
    providerInfo?: {
      providerId?: string | null;
      email?: string | null;
    }[];
  };
}

export function handleFirestoreError(
  error: unknown,
  operationType: OperationType,
  path: string | null
): never {
  const errInfo: FirestoreErrorInfo = {
    error: error instanceof Error ? error.message : String(error),
    authInfo: {
      userId: auth.currentUser?.uid,
      email: auth.currentUser?.email,
      emailVerified: auth.currentUser?.emailVerified,
      isAnonymous: auth.currentUser?.isAnonymous,
      tenantId: auth.currentUser?.tenantId,
      providerInfo:
        auth.currentUser?.providerData?.map((provider) => ({
          providerId: provider.providerId,
          email: provider.email,
        })) || [],
    },
    operationType,
    path,
  };
  console.error('Firestore Error: ', JSON.stringify(errInfo));
  throw new Error(JSON.stringify(errInfo));
}

export function isAuthorizedAdminUser(user?: User | null): boolean {
  if (!user) return false;
  return (
    user.emailVerified === true &&
    (user.email || '').trim().toLowerCase() === ADMIN_EMAIL
  );
}

export function formatAuthErrorMessage(err: unknown): {
  message: string;
  isNetworkOrFrameIssue: boolean;
} {
  const raw = err instanceof Error ? err.message : String(err);
  const lower = raw.toLowerCase();

  if (lower.includes('auth/network-request-failed')) {
    return {
      message:
        'Erreur réseau lors de la connexion Google (auth/network-request-failed). Cela arrive souvent si un bloqueur de pub/traqueur bloque Firebase ou si le site est ouvert dans un aperçu intégré : essayez d’ouvrir la page dans un nouvel onglet ou désactivez le bloqueur pour ce site.',
      isNetworkOrFrameIssue: true,
    };
  }
  if (lower.includes('auth/popup-blocked')) {
    return {
      message:
        'La fenêtre de connexion Google a été bloquée par votre navigateur. Autorisez les pop-ups pour ce site ou ouvrez la page dans un nouvel onglet.',
      isNetworkOrFrameIssue: true,
    };
  }
  if (lower.includes('auth/popup-closed-by-user')) {
    return {
      message: 'Fenêtre de connexion fermée avant la fin.',
      isNetworkOrFrameIssue: false,
    };
  }
  if (lower.includes('auth/unauthorized-domain')) {
    return {
      message:
        'Domaine non autorisé dans Firebase Auth. Ouvrez le site via son URL partagée ou ajoutez ce domaine dans Authentication → Settings → Authorized domains.',
      isNetworkOrFrameIssue: true,
    };
  }

  return {
    message: raw || 'Impossible de finaliser la connexion Google.',
    isNetworkOrFrameIssue: false,
  };
}

export async function signInAdminWithGoogle(): Promise<User> {
  const result = await signInWithPopup(auth, googleProvider);
  return result.user;
}

export async function signOutAdmin(): Promise<void> {
  await signOut(auth);
}

function clampString(value: string, maxLen: number): string {
  return (value || '').trim().slice(0, maxLen);
}

function normalizePricing(value: unknown): SitePricing {
  if (value === 'freemium' || value === 'payant' || value === 'gratuit') {
    return value;
  }
  return 'gratuit';
}

function normalizeCategory(value: unknown): string {
  if (typeof value === 'string' && FIXED_CATEGORIES.includes(value as never)) {
    return value;
  }
  return 'Autre';
}

function normalizeTags(value: unknown): string[] {
  if (!Array.isArray(value)) return [];
  return value
    .filter((t): t is string => typeof t === 'string')
    .map((t) => t.trim().slice(0, 50))
    .filter(Boolean)
    .slice(0, 15);
}

function mapDocToSite(id: string, data: Record<string, unknown>, idx: number): HubSite {
  return {
    id,
    name: typeof data.name === 'string' ? data.name : 'Sans titre',
    url: typeof data.url === 'string' ? data.url : '#',
    description_short:
      typeof data.description_short === 'string' ? data.description_short : '',
    description_long:
      typeof data.description_long === 'string'
        ? data.description_long
        : typeof data.description_short === 'string'
          ? data.description_short
          : '',
    category: normalizeCategory(data.category),
    pricing: normalizePricing(data.pricing),
    tags: normalizeTags(data.tags),
    pinned: Boolean(data.pinned),
    is_mine: Boolean(data.is_mine),
    paid_listing: Boolean(data.paid_listing),
    admin_discover: Boolean(data.admin_discover),
    order: typeof data.order === 'number' ? data.order : idx + 1,
    owner_contacts: normalizeSiteOwnerContacts(data.owner_contacts),
  };
}

function normalizeSiteOwnerContacts(value: unknown): import('../types/hub').SiteOwnerContacts {
  const raw = value && typeof value === 'object' ? value as Record<string, unknown> : {};
  return {
    whatsapp: typeof raw.whatsapp === 'string' ? raw.whatsapp : '',
    email: typeof raw.email === 'string' ? raw.email : '',
    website: typeof raw.website === 'string' ? raw.website : '',
    facebook: typeof raw.facebook === 'string' ? raw.facebook : '',
    instagram: typeof raw.instagram === 'string' ? raw.instagram : '',
    tiktok: typeof raw.tiktok === 'string' ? raw.tiktok : '',
    telegram: typeof raw.telegram === 'string' ? raw.telegram : '',
    other: typeof raw.other === 'string' ? raw.other : '',
  };
}

export function subscribeHubProfile(
  onData: (profile: ProfileData) => void,
  onError?: (err: unknown) => void
): Unsubscribe {
  const profilePath = 'profile/main';
  return onSnapshot(
    doc(db, 'profile', 'main'),
    (snap) => {
      if (!snap.exists()) {
        onData(DEFAULT_PROFILE);
        return;
      }
      const data = snap.data();
      onData({
        id: 1,
        photo_url:
          typeof data.photo_url === 'string' && data.photo_url.trim()
            ? data.photo_url
            : DEFAULT_PROFILE.photo_url,
        name:
          typeof data.name === 'string' && data.name.trim()
            ? data.name
            : DEFAULT_PROFILE.name,
        bio: typeof data.bio === 'string' ? data.bio : DEFAULT_PROFILE.bio,
        description:
          typeof data.description === 'string'
            ? data.description
            : DEFAULT_PROFILE.description,
        contact_email:
          typeof data.contact_email === 'string'
            ? data.contact_email
            : DEFAULT_PROFILE.contact_email,
        hide_login_prompt: Boolean(data.hide_login_prompt),
        socials: {
          twitter:
            typeof data.socials?.twitter === 'string'
              ? data.socials.twitter
              : '',
          instagram:
            typeof data.socials?.instagram === 'string'
              ? data.socials.instagram
              : '',
          youtube:
            typeof data.socials?.youtube === 'string'
              ? data.socials.youtube
              : '',
          github:
            typeof data.socials?.github === 'string' ? data.socials.github : '',
          tiktok:
            typeof data.socials?.tiktok === 'string' ? data.socials.tiktok : '',
          whatsapp:
            typeof data.socials?.whatsapp === 'string'
              ? data.socials.whatsapp
              : '',
        },
      });
    },
    (error) => {
      if (onError) {
        onError(error);
      } else {
        handleFirestoreError(error, OperationType.GET, profilePath);
      }
    }
  );
}

export function subscribeHubSites(
  onData: (sites: HubSite[]) => void,
  onError?: (err: unknown) => void
): Unsubscribe {
  const sitesPath = 'sites';
  const sitesQuery = query(collection(db, sitesPath), orderBy('order', 'asc'));

  return onSnapshot(
    sitesQuery,
    (snapshot) => {
      if (snapshot.empty) {
        onData([]);
        return;
      }
      const items: HubSite[] = snapshot.docs.map((docSnap, idx) =>
        mapDocToSite(docSnap.id, docSnap.data(), idx)
      );
      onData(items);
    },
    (error) => {
      if (onError) {
        onError(error);
      } else {
        handleFirestoreError(error, OperationType.LIST, sitesPath);
      }
    }
  );
}

export async function fetchSiteById(siteId: string): Promise<HubSite | null> {
  if (!siteId) return null;

  if (siteId.startsWith('temp-')) {
    return null;
  }

  try {
    const snap = await getDoc(doc(db, 'sites', siteId));
    if (!snap.exists()) {
      return null;
    }
    return mapDocToSite(snap.id, snap.data(), 0);
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, `sites/${siteId}`);
  }
}

export async function migrateLegacyLinksToSites(): Promise<{
  migratedCount: number;
  error: string | null;
}> {
  if (!isAuthorizedAdminUser(auth.currentUser)) {
    return { migratedCount: 0, error: null };
  }

  try {
    const legacySnap = await getDocs(collection(db, 'links'));
    if (legacySnap.empty) {
      return { migratedCount: 0, error: null };
    }

    let migratedCount = 0;
    for (let i = 0; i < legacySnap.docs.length; i += 1) {
      const legacyDoc = legacySnap.docs[i];
      const data = legacyDoc.data();
      const shortDesc = clampString(
        typeof data.description === 'string' ? data.description : '',
        300
      );
      const newSiteId = `site_migrated_${legacyDoc.id}`.slice(0, 120);

      await setDoc(doc(db, 'sites', newSiteId), {
        name: clampString(
          typeof data.title === 'string' ? data.title : 'Site',
          120
        ) || 'Site',
        url: clampString(
          typeof data.url === 'string' ? data.url : 'https://',
          1000
        ) || 'https://',
        description_short: shortDesc,
        description_long: clampString(
          typeof data.description === 'string' ? data.description : shortDesc,
          3000
        ),
        category: 'Outils',
        pricing: 'gratuit',
        tags: [],
        pinned: false,
        is_mine: false,
        order: typeof data.order === 'number' ? data.order : i + 1,
        createdAt: serverTimestamp(),
      });

      await deleteDoc(doc(db, 'links', legacyDoc.id));
      migratedCount += 1;
    }

    return { migratedCount, error: null };
  } catch (error) {
    return {
      migratedCount: 0,
      error: error instanceof Error ? error.message : String(error),
    };
  }
}

export async function saveHubDataToFirebase(
  profile: ProfileData,
  sites: HubSite[],
  deletedSiteIds: string[]
): Promise<{ error: string | null; isPermissionError?: boolean }> {
  if (!isAuthorizedAdminUser(auth.currentUser)) {
    return {
      error: `Accès refusé : vous devez être connecté avec ${ADMIN_EMAIL}.`,
    };
  }

  const profilePayload = {
    photo_url: clampString(profile.photo_url, 120000),
    name: clampString(profile.name, 100) || 'Zack',
    bio: clampString(profile.bio, 500),
    description: clampString(profile.description, 2000),
    contact_email: clampString(profile.contact_email, 200),
    hide_login_prompt: Boolean(profile.hide_login_prompt),
    socials: {
      twitter: clampString(profile.socials.twitter, 500),
      instagram: clampString(profile.socials.instagram, 500),
      youtube: clampString(profile.socials.youtube, 500),
      github: clampString(profile.socials.github, 500),
      tiktok: clampString(profile.socials.tiktok, 500),
      whatsapp: clampString(profile.socials.whatsapp, 60),
    },
    updatedAt: serverTimestamp(),
  };

  try {
    await setDoc(doc(db, 'profile', 'main'), profilePayload);
  } catch (error) {
    try {
      handleFirestoreError(error, OperationType.WRITE, 'profile/main');
    } catch (wrapped) {
      const msg =
        wrapped instanceof Error
          ? wrapped.message
          : 'Erreur lors de la sauvegarde du profil.';
      return {
        error: msg,
        isPermissionError: msg.toLowerCase().includes('permission'),
      };
    }
  }

  const validDeletedIds = deletedSiteIds.filter(
    (id) => !id.startsWith('temp-')
  );
  for (const siteId of validDeletedIds) {
    try {
      await deleteDoc(doc(db, 'sites', siteId));
    } catch (error) {
      try {
        handleFirestoreError(error, OperationType.DELETE, `sites/${siteId}`);
      } catch (wrapped) {
        const msg =
          wrapped instanceof Error
            ? wrapped.message
            : 'Erreur lors de la suppression d’un site.';
        return {
          error: msg,
          isPermissionError: msg.toLowerCase().includes('permission'),
        };
      }
    }
  }

  const normalizedSites = sites.map((site, idx) => ({
    ...site,
    order: Math.min(Math.max(Number.isFinite(site.order) ? site.order : idx + 1, 0), 1000),
  }));

  for (let i = 0; i < normalizedSites.length; i += 1) {
    const site = normalizedSites[i];
    const cleanName = clampString(site.name, 120) || 'Site';
    const cleanUrl = clampString(site.url, 1000) || 'https://';
    const cleanShort = clampString(site.description_short, 300);
    const cleanLong = clampString(site.description_long || cleanShort, 3000);
    const cleanCategory = normalizeCategory(site.category);
    const cleanPricing = normalizePricing(site.pricing);
    const cleanTags = normalizeTags(site.tags);
    const cleanOwnerContacts = Object.fromEntries(Object.entries(normalizeSiteOwnerContacts(site.owner_contacts)).map(([key, value]) => [key, clampString(value, 500)]));

    if (site.id.startsWith('temp-')) {
      const newId = `site_${Date.now()}_${i}`;
      try {
        await setDoc(doc(db, 'sites', newId), {
          name: cleanName,
          url: cleanUrl,
          description_short: cleanShort,
          description_long: cleanLong,
          category: cleanCategory,
          pricing: cleanPricing,
          tags: cleanTags,
          pinned: Boolean(site.pinned),
          is_mine: Boolean(site.is_mine),
          paid_listing: Boolean(site.paid_listing),
          admin_discover: Boolean(site.admin_discover),
          order: site.order,
          owner_contacts: cleanOwnerContacts,
          createdAt: serverTimestamp(),
        });
      } catch (error) {
        try {
          handleFirestoreError(error, OperationType.CREATE, `sites/${newId}`);
        } catch (wrapped) {
          const msg =
            wrapped instanceof Error
              ? wrapped.message
              : 'Erreur lors de la création d’un site.';
          return {
            error: msg,
            isPermissionError: msg.toLowerCase().includes('permission'),
          };
        }
      }
    } else {
      try {
        await updateDoc(doc(db, 'sites', site.id), {
          name: cleanName,
          url: cleanUrl,
          description_short: cleanShort,
          description_long: cleanLong,
          category: cleanCategory,
          pricing: cleanPricing,
          tags: cleanTags,
          pinned: Boolean(site.pinned),
          is_mine: Boolean(site.is_mine),
          paid_listing: Boolean(site.paid_listing),
          admin_discover: Boolean(site.admin_discover),
          order: site.order,
          owner_contacts: cleanOwnerContacts,
        });
      } catch (error) {
        try {
          handleFirestoreError(error, OperationType.UPDATE, `sites/${site.id}`);
        } catch (wrapped) {
          const msg =
            wrapped instanceof Error
              ? wrapped.message
              : 'Erreur lors de la mise à jour d’un site.';
          return {
            error: msg,
            isPermissionError: msg.toLowerCase().includes('permission'),
          };
        }
      }
    }
  }

  return { error: null };
}


export async function fetchHubSectionsForAdmin(): Promise<HubSections | null> {
  if (!isAuthorizedAdminUser(auth.currentUser)) {
    throw new Error('Accès administrateur requis.');
  }
  const snapshot = await getDoc(doc(db, 'hub_config', 'sections'));
  return snapshot.exists() ? normalizeHubSections(snapshot.data()) : null;
}

export async function saveHubSections(sections: HubSections): Promise<void> {
  if (!isAuthorizedAdminUser(auth.currentUser)) {
    throw new Error('Accès administrateur requis.');
  }
  const clean = normalizeHubSections(sections);
  await setDoc(doc(db, 'hub_config', 'sections'), {
    ...clean,
    updatedAt: serverTimestamp(),
  });
}

function mapDocToSponsoredSite(id: string, data: Record<string, unknown>): SponsoredSite {
  const dateValue = (value: unknown, fallback = new Date()): Date => {
    if (value instanceof Timestamp) return value.toDate();
    if (value instanceof Date) return value;
    return fallback;
  };
  const rawContacts = data.contacts && typeof data.contacts === 'object' ? data.contacts as Record<string, unknown> : {};
  const contacts = { ...EMPTY_SPONSOR_CONTACTS };
  for (const key of Object.keys(contacts) as (keyof SponsorContacts)[]) {
    contacts[key] = typeof rawContacts[key] === 'string' ? rawContacts[key] as string : '';
  }
  const plan = data.plan === 'premium' || data.plan === 'visibilite_plus' ? data.plan : 'essentiel';
  const expiresAt = dateValue(data.expires_at);
  return {
    id,
    name: typeof data.name === 'string' ? data.name : '',
    url: typeof data.url === 'string' ? data.url : '',
    description: typeof data.description === 'string' ? data.description : '',
    image_url: typeof data.image_url === 'string' ? data.image_url : '',
    category: typeof data.category === 'string' ? data.category : 'Autre',
    plan,
    status: expiresAt.getTime() > Date.now() ? 'active' : 'expired',
    contacts,
    starts_at: dateValue(data.starts_at),
    expires_at: expiresAt,
    created_at: dateValue(data.created_at),
  };
}

export function subscribeActiveSponsoredSites(
  onData: (sites: SponsoredSite[]) => void,
  onError?: (err: unknown) => void
): Unsubscribe {
  const sponsorQuery = query(
    collection(db, 'sponsored_sites'),
    where('status', '==', 'active'),
    where('expires_at', '>', Timestamp.now()),
    orderBy('expires_at', 'asc')
  );
  return onSnapshot(sponsorQuery, (snapshot) => {
    const now = Date.now();
    onData(snapshot.docs.map((snap) => mapDocToSponsoredSite(snap.id, snap.data()))
      .filter((item) => item.expires_at.getTime() > now));
  }, (error) => {
    if (onError) onError(error);
    else handleFirestoreError(error, OperationType.LIST, 'sponsored_sites');
  });
}

export async function fetchSponsoredSitesForAdmin(): Promise<SponsoredSite[]> {
  if (!isAuthorizedAdminUser(auth.currentUser)) throw new Error('Accès administrateur requis.');
  const snapshot = await getDocs(query(collection(db, 'sponsored_sites'), orderBy('created_at', 'desc')));
  return snapshot.docs.map((snap) => mapDocToSponsoredSite(snap.id, snap.data()));
}

export async function saveSponsoredSite(input: {
  id?: string;
  name: string;
  url: string;
  description: string;
  image_url: string;
  category: string;
  plan: SponsorPlan;
  contacts: SponsorContacts;
  starts_at: Date;
  expires_at: Date;
}): Promise<string> {
  if (!isAuthorizedAdminUser(auth.currentUser)) throw new Error('Accès administrateur requis.');
  const ref = input.id ? doc(db, 'sponsored_sites', input.id) : doc(collection(db, 'sponsored_sites'));
  const existing = input.id ? await getDoc(ref) : null;
  const payload = {
    name: clampString(input.name, 120),
    url: clampString(input.url, 1000),
    description: clampString(input.description, 2000),
    image_url: clampString(input.image_url, 1000),
    category: clampString(input.category, 60) || 'Autre',
    plan: input.plan,
    status: input.expires_at.getTime() > Date.now() ? 'active' : 'expired',
    contacts: Object.fromEntries((Object.keys(EMPTY_SPONSOR_CONTACTS) as (keyof SponsorContacts)[]).map((key) => [key, clampString(input.contacts[key], 500)])),
    starts_at: Timestamp.fromDate(input.starts_at),
    expires_at: Timestamp.fromDate(input.expires_at),
    created_at: existing?.data()?.created_at ?? serverTimestamp(),
    updated_at: serverTimestamp(),
  };
  await setDoc(ref, payload, { merge: true });
  return ref.id;
}

export async function renewSponsoredSite(site: SponsoredSite): Promise<void> {
  if (!isAuthorizedAdminUser(auth.currentUser)) throw new Error('Accès administrateur requis.');
  const now = Date.now();
  const nextStart = site.expires_at.getTime() > now ? site.starts_at : new Date(now);
  const nextExpiry = new Date((site.expires_at.getTime() > now ? site.expires_at.getTime() : now) + 30 * 24 * 60 * 60 * 1000);
  await updateDoc(doc(db, 'sponsored_sites', site.id), {
    starts_at: Timestamp.fromDate(nextStart),
    expires_at: Timestamp.fromDate(nextExpiry),
    status: 'active',
    updated_at: serverTimestamp(),
  });
}


// --- Public site listing requests: account, submission, review and publication ---

export async function createSiteApplicant(email: string, password: string): Promise<void> {
  const credential = await createUserWithEmailAndPassword(auth, email.trim().toLowerCase(), password);
  await sendEmailVerification(credential.user);
}

export async function signInSiteApplicant(email: string, password: string): Promise<void> {
  await signInWithEmailAndPassword(auth, email.trim().toLowerCase(), password);
}

export async function resetSiteApplicantPassword(email: string): Promise<void> {
  await sendPasswordResetEmail(auth, email.trim().toLowerCase());
}

export async function refreshApplicantVerification(): Promise<boolean> {
  const current = auth.currentUser;
  if (!current) return false;
  await reload(current);
  await current.getIdToken(true);
  return current.emailVerified;
}

export async function sendApplicantVerificationAgain(): Promise<void> {
  const current = auth.currentUser;
  if (!current) throw new Error('Connectez-vous d’abord à votre compte.');
  await sendEmailVerification(current);
}

function dateFromFirestore(value: unknown): Date {
  if (value instanceof Timestamp) return value.toDate();
  if (value instanceof Date) return value;
  return new Date(0);
}

function mapSiteSubmission(id: string, data: Record<string, unknown>): SiteSubmission {
  const rawContacts = data.contacts && typeof data.contacts === 'object'
    ? data.contacts as Record<string, unknown> : {};
  const contacts: SiteSubmissionContacts = {
    phone: typeof rawContacts.phone === 'string' ? rawContacts.phone : '',
    whatsapp: typeof rawContacts.whatsapp === 'string' ? rawContacts.whatsapp : '',
    email: typeof rawContacts.email === 'string' ? rawContacts.email : '',
    facebook: typeof rawContacts.facebook === 'string' ? rawContacts.facebook : '',
    instagram: typeof rawContacts.instagram === 'string' ? rawContacts.instagram : '',
    tiktok: typeof rawContacts.tiktok === 'string' ? rawContacts.tiktok : '',
    other: typeof rawContacts.other === 'string' ? rawContacts.other : '',
  };
  const validStatus: SiteSubmissionStatus[] = ['pending_review','payment_due','payment_submitted','payment_verified','published','needs_changes','rejected'];
  return {
    id,
    ownerUid: typeof data.ownerUid === 'string' ? data.ownerUid : '',
    ownerEmail: typeof data.ownerEmail === 'string' ? data.ownerEmail : '',
    ownerPhone: typeof data.ownerPhone === 'string' ? data.ownerPhone : '',
    name: typeof data.name === 'string' ? data.name : '',
    url: typeof data.url === 'string' ? data.url : '',
    description_short: typeof data.description_short === 'string' ? data.description_short : '',
    description_long: typeof data.description_long === 'string' ? data.description_long : '',
    category: typeof data.category === 'string' ? data.category : 'Autre',
    pricing: data.pricing === 'freemium' || data.pricing === 'payant' ? data.pricing : 'gratuit',
    tags: Array.isArray(data.tags) ? data.tags.filter((tag): tag is string => typeof tag === 'string').slice(0,15) : [],
    contacts,
    status: validStatus.includes(data.status as SiteSubmissionStatus) ? data.status as SiteSubmissionStatus : 'pending_review',
    adminNote: typeof data.adminNote === 'string' ? data.adminNote : '',
    paymentReference: typeof data.paymentReference === 'string' ? data.paymentReference : '',
    publishedSiteId: typeof data.publishedSiteId === 'string' ? data.publishedSiteId : '',
    createdAt: dateFromFirestore(data.createdAt),
    updatedAt: dateFromFirestore(data.updatedAt),
  };
}

export async function submitSiteListing(input: {
  ownerPhone: string;
  name: string;
  url: string;
  description_short: string;
  description_long: string;
  category: string;
  pricing: SitePricing;
  tags: string[];
  contacts: SiteSubmissionContacts;
}): Promise<string> {
  const current = auth.currentUser;
  if (!current || !current.email) throw new Error('Connectez-vous pour envoyer votre demande.');
  await reload(current);
  await current.getIdToken(true);
  if (!current.emailVerified) throw new Error('Veuillez d’abord confirmer votre adresse e-mail.');
  if (input.ownerPhone.trim().length < 5) throw new Error('Saisissez un numéro de téléphone valide (au moins 5 caractères).');
  const parsedUrl = new URL(input.url.trim());
  if (parsedUrl.protocol !== 'https:') throw new Error('Le lien du site doit commencer par https://');
  const ref = await addDoc(collection(db, 'site_submissions'), {
    ownerUid: current.uid,
    ownerEmail: current.email.toLowerCase(),
    ownerPhone: input.ownerPhone.trim().slice(0,40),
    name: input.name.trim().slice(0,120),
    url: parsedUrl.toString().slice(0,1000),
    description_short: input.description_short.trim().slice(0,300),
    description_long: input.description_long.trim().slice(0,3000),
    category: input.category.slice(0,60),
    pricing: input.pricing,
    tags: input.tags.slice(0,15).map((tag) => tag.slice(0,50)),
    contacts: {
      phone: input.contacts.phone.slice(0,60),
      whatsapp: input.contacts.whatsapp.slice(0,60),
      email: input.contacts.email.slice(0,200),
      facebook: input.contacts.facebook.slice(0,300),
      instagram: input.contacts.instagram.slice(0,300),
      tiktok: input.contacts.tiktok.slice(0,300),
      other: input.contacts.other.slice(0,300),
    },
    status: 'pending_review',
    adminNote: '',
    paymentReference: '',
    publishedSiteId: '',
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });
  return ref.id;
}

export async function updateMySiteSubmission(id: string, input: {
  ownerPhone: string; name: string; url: string; description_short: string;
  description_long: string; category: string; pricing: SitePricing;
  tags: string[]; contacts: SiteSubmissionContacts;
}): Promise<void> {
  const current = auth.currentUser;
  if (!current) throw new Error('Connectez-vous avec un e-mail vérifié.');
  await reload(current);
  await current.getIdToken(true);
  if (!current.emailVerified) throw new Error('Connectez-vous avec un e-mail vérifié.');
  if (input.ownerPhone.trim().length < 5) throw new Error('Saisissez un numéro de téléphone valide (au moins 5 caractères).');
  const parsedUrl = new URL(input.url.trim());
  if (parsedUrl.protocol !== 'https:') throw new Error('Le lien du site doit commencer par https://');
  const ref = doc(db, 'site_submissions', id);
  const snap = await getDoc(ref);
  if (!snap.exists() || snap.data().ownerUid !== current.uid ||
      !['pending_review', 'needs_changes'].includes(String(snap.data().status))) {
    throw new Error('Cette demande ne peut plus être modifiée.');
  }
  await updateDoc(ref, {
    ownerPhone: input.ownerPhone.trim().slice(0,40),
    name: input.name.trim().slice(0,120),
    url: parsedUrl.toString().slice(0,1000),
    description_short: input.description_short.trim().slice(0,300),
    description_long: input.description_long.trim().slice(0,3000),
    category: input.category.slice(0,60),
    pricing: input.pricing,
    tags: input.tags.slice(0,15).map((tag) => tag.slice(0,50)),
    contacts: {
      phone: input.contacts.phone.slice(0,60),
      whatsapp: input.contacts.whatsapp.slice(0,60),
      email: input.contacts.email.slice(0,200),
      facebook: input.contacts.facebook.slice(0,300),
      instagram: input.contacts.instagram.slice(0,300),
      tiktok: input.contacts.tiktok.slice(0,300),
      other: input.contacts.other.slice(0,300),
    },
    updatedAt: serverTimestamp(),
  });
}

export async function deleteMySiteSubmission(id: string): Promise<void> {
  const current = auth.currentUser;
  if (!current) throw new Error('Connectez-vous avec un e-mail vérifié.');
  await reload(current);
  await current.getIdToken(true);
  if (!current.emailVerified) throw new Error('Connectez-vous avec un e-mail vérifié.');
  const ref = doc(db, 'site_submissions', id);
  const snap = await getDoc(ref);
  if (!snap.exists() || snap.data().ownerUid !== current.uid ||
      !['pending_review', 'needs_changes'].includes(String(snap.data().status))) {
    throw new Error('Cette demande ne peut plus être supprimée.');
  }
  await deleteDoc(ref);
}

export function subscribeMySiteSubmissions(uid: string, onData: (items: SiteSubmission[]) => void, onError?: (error: unknown) => void): Unsubscribe {
  const requestsQuery = query(collection(db, 'site_submissions'), where('ownerUid', '==', uid));
  return onSnapshot(requestsQuery, (snapshot) => onData(snapshot.docs.map((item) => mapSiteSubmission(item.id, item.data())).sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime())), (error) => {
    if (onError) onError(error);
    else handleFirestoreError(error, OperationType.LIST, 'site_submissions');
  });
}

export function subscribeSiteSubmissionsForAdmin(onData: (items: SiteSubmission[]) => void, onError?: (error: unknown) => void): Unsubscribe {
  if (!isAuthorizedAdminUser(auth.currentUser)) throw new Error('Accès administrateur requis.');
  const requestsQuery = query(collection(db, 'site_submissions'), orderBy('createdAt', 'desc'));
  return onSnapshot(requestsQuery, (snapshot) => onData(snapshot.docs.map((item) => mapSiteSubmission(item.id, item.data()))), (error) => {
    if (onError) onError(error);
    else handleFirestoreError(error, OperationType.LIST, 'site_submissions');
  });
}

export async function updateSiteSubmissionAdmin(id: string, status: SiteSubmissionStatus, adminNote: string, paymentReference?: string): Promise<void> {
  if (!isAuthorizedAdminUser(auth.currentUser)) throw new Error('Accès administrateur requis.');
  await updateDoc(doc(db, 'site_submissions', id), {
    status,
    adminNote: adminNote.slice(0,2000),
    ...(paymentReference !== undefined ? { paymentReference: paymentReference.slice(0,300) } : {}),
    updatedAt: serverTimestamp(),
  });
}

export async function submitSitePaymentReference(id: string, reference: string): Promise<void> {
  const current = auth.currentUser;
  if (!current || reference.trim().length < 2) throw new Error('Connectez-vous avec un e-mail vérifié et saisissez une référence valide.');
  await reload(current);
  await current.getIdToken(true);
  if (!current.emailVerified) throw new Error('Connectez-vous avec un e-mail vérifié et saisissez une référence valide.');
  const requestRef = doc(db, 'site_submissions', id);
  const snap = await getDoc(requestRef);
  if (!snap.exists() || snap.data().ownerUid !== current.uid || snap.data().status !== 'payment_due') throw new Error('Cette demande n’est pas en attente de paiement.');
  await updateDoc(requestRef, { status: 'payment_submitted', paymentReference: reference.trim().slice(0,300), updatedAt: serverTimestamp() });
}

export async function publishPaidSiteSubmission(request: SiteSubmission): Promise<string> {
  if (!isAuthorizedAdminUser(auth.currentUser)) throw new Error('Accès administrateur requis.');
  const reqRef = doc(db, 'site_submissions', request.id);
  const reqSnap = await getDoc(reqRef);
  if (!reqSnap.exists()) throw new Error('Demande introuvable.');
  const fresh = mapSiteSubmission(reqSnap.id, reqSnap.data());
  if (fresh.status !== 'payment_verified') throw new Error('Vérifiez le paiement avant la publication.');
  const siteId = `site_request_${fresh.id}`;
  const siteRef = doc(db, 'sites', siteId);
  const existingSite = await getDoc(siteRef);
  if (existingSite.exists()) throw new Error('Ce site est déjà publié dans le catalogue.');
  const batch = writeBatch(db);
  batch.set(siteRef, {
    name: fresh.name,
    url: fresh.url,
    description_short: fresh.description_short,
    description_long: fresh.description_long,
    category: normalizeCategory(fresh.category),
    pricing: normalizePricing(fresh.pricing),
    tags: normalizeTags(fresh.tags),
    pinned: false,
    is_mine: false,
    paid_listing: true,
    order: Date.now() % 1000,
    owner_contacts: {
      whatsapp: fresh.contacts.whatsapp,
      email: fresh.contacts.email || fresh.ownerEmail,
      website: fresh.url,
      facebook: fresh.contacts.facebook,
      instagram: fresh.contacts.instagram,
      tiktok: fresh.contacts.tiktok,
      telegram: '',
      other: fresh.contacts.other,
    },
    createdAt: serverTimestamp(),
  });
  batch.update(reqRef, {
    status: 'published',
    publishedSiteId: siteId,
    updatedAt: serverTimestamp(),
  });
  await batch.commit();
  return siteId;
}
