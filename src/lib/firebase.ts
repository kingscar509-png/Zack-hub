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
  type Auth,
  type User,
} from 'firebase/auth';
import {
  collection,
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
