import { getApp, getApps, initializeApp } from 'firebase/app';
import {
  collection,
  doc,
  getDoc,
  getFirestore,
  initializeFirestore,
  onSnapshot,
  orderBy,
  persistentLocalCache,
  persistentMultipleTabManager,
  query,
  Timestamp,
  where,
  type Firestore,
  type Unsubscribe,
} from 'firebase/firestore';
import firebaseConfig from '../../firebase-applet-config.json';
import {
  DEFAULT_PROFILE,
  EMPTY_SPONSOR_CONTACTS,
  FIXED_CATEGORIES,
  type HubSite,
  type ProfileData,
  type SitePricing,
  type SponsoredSite,
  type SponsorContacts,
  type HubSections,
  normalizeHubSections,
} from '../types/hub';

const app = getApps().length === 0 ? initializeApp(firebaseConfig) : getApp();

let db: Firestore;
try {
  db = initializeFirestore(
    app,
    {
      experimentalAutoDetectLongPolling: true,
      localCache: persistentLocalCache({
        tabManager: persistentMultipleTabManager(),
      }),
    },
    firebaseConfig.firestoreDatabaseId
  );
} catch {
  db = getFirestore(app, firebaseConfig.firestoreDatabaseId);
}

function normalizePricing(value: unknown): SitePricing {
  return value === 'freemium' || value === 'payant' || value === 'gratuit'
    ? value
    : 'gratuit';
}

function normalizeCategory(value: unknown): string {
  return typeof value === 'string' && FIXED_CATEGORIES.includes(value as never)
    ? value
    : 'Autre';
}

function normalizeTags(value: unknown): string[] {
  if (!Array.isArray(value)) return [];
  return value
    .filter((tag): tag is string => typeof tag === 'string')
    .map((tag) => tag.trim().slice(0, 50))
    .filter(Boolean)
    .slice(0, 15);
}

function normalizeOwnerContacts(value: unknown): import('../types/hub').SiteOwnerContacts {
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

function mapDocToSite(id: string, data: Record<string, unknown>, index: number): HubSite {
  return {
    id,
    name: typeof data.name === 'string' ? data.name : 'Sans titre',
    url: typeof data.url === 'string' ? data.url : '#',
    description_short: typeof data.description_short === 'string' ? data.description_short : '',
    description_long: typeof data.description_long === 'string'
      ? data.description_long
      : typeof data.description_short === 'string' ? data.description_short : '',
    category: normalizeCategory(data.category),
    pricing: normalizePricing(data.pricing),
    tags: normalizeTags(data.tags),
    pinned: Boolean(data.pinned),
    is_mine: Boolean(data.is_mine),
    paid_listing: Boolean(data.paid_listing),
    order: typeof data.order === 'number' ? data.order : index + 1,
    owner_contacts: normalizeOwnerContacts(data.owner_contacts),
  };
}

function mapDocToSponsoredSite(id: string, data: Record<string, unknown>): SponsoredSite {
  const dateValue = (value: unknown, fallback = new Date()): Date => {
    if (value instanceof Timestamp) return value.toDate();
    if (value instanceof Date) return value;
    return fallback;
  };
  const rawContacts = data.contacts && typeof data.contacts === 'object'
    ? data.contacts as Record<string, unknown>
    : {};
  const contacts = { ...EMPTY_SPONSOR_CONTACTS };
  for (const key of Object.keys(contacts) as (keyof SponsorContacts)[]) {
    contacts[key] = typeof rawContacts[key] === 'string' ? rawContacts[key] as string : '';
  }
  const plan = data.plan === 'premium' || data.plan === 'visibilite_plus'
    ? data.plan
    : 'essentiel';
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

export function subscribeHubProfile(
  onData: (profile: ProfileData) => void,
  onError?: (error: unknown) => void
): Unsubscribe {
  return onSnapshot(doc(db, 'profile', 'main'), (snap) => {
    if (!snap.exists()) {
      onData(DEFAULT_PROFILE);
      return;
    }
    const data = snap.data();
    onData({
      id: 1,
      photo_url: typeof data.photo_url === 'string' && data.photo_url.trim()
        ? data.photo_url : DEFAULT_PROFILE.photo_url,
      name: typeof data.name === 'string' && data.name.trim()
        ? data.name : DEFAULT_PROFILE.name,
      bio: typeof data.bio === 'string' ? data.bio : DEFAULT_PROFILE.bio,
      description: typeof data.description === 'string' ? data.description : DEFAULT_PROFILE.description,
      contact_email: typeof data.contact_email === 'string'
        ? data.contact_email : DEFAULT_PROFILE.contact_email,
      hide_login_prompt: Boolean(data.hide_login_prompt),
      socials: {
        twitter: typeof data.socials?.twitter === 'string' ? data.socials.twitter : '',
        instagram: typeof data.socials?.instagram === 'string' ? data.socials.instagram : '',
        youtube: typeof data.socials?.youtube === 'string' ? data.socials.youtube : '',
        github: typeof data.socials?.github === 'string' ? data.socials.github : '',
        tiktok: typeof data.socials?.tiktok === 'string' ? data.socials.tiktok : '',
        whatsapp: typeof data.socials?.whatsapp === 'string' ? data.socials.whatsapp : '',
      },
    });
  }, (error) => {
    if (onError) onError(error);
    else console.error('Erreur de lecture du profil Zack Hub:', error);
  });
}

export function subscribeHubSections(
  onData: (sections: HubSections | null) => void,
  onError?: (error: unknown) => void
): Unsubscribe {
  return onSnapshot(doc(db, 'hub_config', 'sections'), (snapshot) => {
    onData(snapshot.exists() ? normalizeHubSections(snapshot.data()) : null);
  }, (error) => {
    onData(null);
    if (onError) onError(error);
    else console.error('Erreur de lecture de la configuration des sections:', error);
  });
}

export function subscribeHubSites(
  onData: (sites: HubSite[]) => void,
  onError?: (error: unknown) => void
): Unsubscribe {
  const sitesQuery = query(collection(db, 'sites'), orderBy('order', 'asc'));
  return onSnapshot(sitesQuery, (snapshot) => {
    onData(snapshot.docs.map((docSnap, index) =>
      mapDocToSite(docSnap.id, docSnap.data(), index)
    ));
  }, (error) => {
    if (onError) onError(error);
    else console.error('Erreur de lecture du catalogue Zack Hub:', error);
  });
}

export async function fetchSiteById(siteId: string): Promise<HubSite | null> {
  if (!siteId || siteId.startsWith('temp-')) return null;
  const snap = await getDoc(doc(db, 'sites', siteId));
  return snap.exists() ? mapDocToSite(snap.id, snap.data(), 0) : null;
}

export async function fetchSponsoredSiteById(siteId: string): Promise<SponsoredSite | null> {
  if (!siteId) return null;
  const snap = await getDoc(doc(db, 'sponsored_sites', siteId));
  if (!snap.exists()) return null;
  const site = mapDocToSponsoredSite(snap.id, snap.data());
  return site.status === 'active' && site.expires_at.getTime() > Date.now()
    ? site
    : null;
}

export function subscribeActiveSponsoredSites(
  onData: (sites: SponsoredSite[]) => void,
  onError?: (error: unknown) => void
): Unsubscribe {
  const sponsorQuery = query(
    collection(db, 'sponsored_sites'),
    where('status', '==', 'active'),
    where('expires_at', '>', Timestamp.now()),
    orderBy('expires_at', 'asc')
  );
  return onSnapshot(sponsorQuery, (snapshot) => {
    const now = Date.now();
    onData(snapshot.docs
      .map((snap) => mapDocToSponsoredSite(snap.id, snap.data()))
      .filter((site) => site.expires_at.getTime() > now));
  }, (error) => {
    if (onError) onError(error);
    else console.error('Erreur de lecture des sites sponsorisés:', error);
  });
}
