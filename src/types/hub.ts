export interface SocialLinks {
  twitter: string;
  instagram: string;
  youtube: string;
  github: string;
  tiktok: string;
  whatsapp: string;
}

export interface ProfileData {
  id: number;
  photo_url: string;
  name: string;
  bio: string;
  description: string;
  contact_email: string;
  hide_login_prompt: boolean;
  socials: SocialLinks;
}

export type SitePricing = 'gratuit' | 'freemium' | 'payant';

export const FIXED_CATEGORIES = [
  'Intelligence artificielle',
  'Éducation',
  'Technologie',
  'Entrepreneuriat',
  'Finance',
  'Emploi',
  'Santé',
  'Actualités',
  'Divertissement',
  'Réseaux sociaux',
  'Shopping',
  'Voyages',
  'Sport',
  'Jeux vidéo',
  'Design',
  'Marketing',
  'Développement web',
  'Productivité',
  'Agriculture',
  'Administration',
  'Cybersécurité',
  'Sciences',
  'Immobilier',
  'Cuisine',
  'Culture',
] as const;

export type SiteCategory = (typeof FIXED_CATEGORIES)[number];

const LEGACY_CATEGORY_ALIASES: Record<string, SiteCategory> = {
  'IA': 'Intelligence artificielle',
  'Outils': 'Technologie',
  'Apprentissage': 'Éducation',
  'Création': 'Design',
  'Développement': 'Développement web',
  'Utilitaires': 'Technologie',
  'Design & Graphisme': 'Design',
  'Marketing & Business': 'Marketing',
  'Finance & Crypto': 'Finance',
  'Santé & Bien-être': 'Santé',
  'Éducation & Recherche': 'Éducation',
  'Sécurité & Vie privée': 'Cybersécurité',
  'Emploi & Carrière': 'Emploi',
  'Entrepreneuriat': 'Entrepreneuriat',
  'Services publics': 'Administration',
  'Jeux': 'Jeux vidéo',
  'Mes projets': 'Entrepreneuriat',
  'Art et culture': 'Culture',
};

export function normalizeSiteCategory(value: unknown): string {
  if (typeof value !== 'string') return 'Autre';
  const category = value.trim();
  if (FIXED_CATEGORIES.includes(category as SiteCategory)) return category;
  return LEGACY_CATEGORY_ALIASES[category] || 'Autre';
}

export interface SiteOwnerContacts {
  whatsapp: string;
  email: string;
  website: string;
  facebook: string;
  instagram: string;
  tiktok: string;
  telegram: string;
  other: string;
}

export const EMPTY_SITE_OWNER_CONTACTS: SiteOwnerContacts = {
  whatsapp: '', email: '', website: '', facebook: '', instagram: '', tiktok: '', telegram: '', other: '',
};

export interface HubSite {
  id: string;
  name: string;
  url: string;
  description_short: string;
  description_long: string;
  category: string;
  pricing: SitePricing;
  tags: string[];
  pinned: boolean;
  is_mine: boolean;
  paid_listing?: boolean;
  admin_discover?: boolean;
  order: number;
  owner_contacts: SiteOwnerContacts;
  created_at?: string;
}

export const PRICING_META: Record<
  SitePricing,
  { label: string; badgeClass: string }
> = {
  gratuit: {
    label: 'Gratuit',
    badgeClass:
      'text-[#475569] dark:text-[#CBD5E1] bg-[#64748B]/[0.06] border-[#64748B]/20',
  },
  freemium: {
    label: 'Freemium',
    badgeClass:
      'text-[#475569] dark:text-[#CBD5E1] bg-[#64748B]/[0.06] border-[#64748B]/20',
  },
  payant: {
    label: 'Payant',
    badgeClass:
      'text-[#475569] dark:text-[#CBD5E1] bg-[#64748B]/[0.06] border-[#64748B]/20',
  },
};

export const ADMIN_EMAIL = 'kingscar509@gmail.com';

export const DEFAULT_PROFILE_PHOTO =
  '/src/assets/images/zack_profile_avatar_1796071281852.jpg';

export const DEFAULT_PROFILE: ProfileData = {
  id: 1,
  photo_url: DEFAULT_PROFILE_PHOTO,
  name: 'Zack',
  bio: 'Je déniche les meilleurs outils du web et je partage mes propres créations. Tout est trié, testé et prêt à explorer.',
  description:
    'Bienvenue sur Zack Hub. Ici, je rassemble mes sites préférés, mes outils IA et mes projets personnels au même endroit. Utilise la recherche ou les filtres par catégorie et par prix pour trouver exactement ce qu’il te faut en quelques secondes.',
  contact_email: 'kingscar509@gmail.com',
  hide_login_prompt: false,
  socials: {
    twitter: 'https://x.com',
    instagram: 'https://instagram.com',
    youtube: 'https://youtube.com',
    github: 'https://github.com',
    tiktok: 'https://www.tiktok.com',
    whatsapp: '+509 35190709',
  },
};

export function sanitizeHref(rawUrl: string): string {
  const trimmed = (rawUrl || '').trim();
  if (!trimmed) return '#';
  if (trimmed.startsWith('/')) return trimmed;
  try {
    const parsed = new URL(trimmed);
    if (
      parsed.protocol === 'https:' ||
      parsed.protocol === 'http:' ||
      parsed.protocol === 'mailto:'
    ) {
      return parsed.toString();
    }
  } catch {
    if (/^[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}(\/.*)?$/.test(trimmed)) {
      return `https://${trimmed}`;
    }
  }
  return '#';
}

export function buildWhatsAppUrl(phone: string): string {
  const digits = (phone || '').replace(/\D/g, '');
  if (!digits) return '#';
  return `https://wa.me/${digits}`;
}

export function sanitizeImageSrc(rawUrl: string): string {
  const trimmed = (rawUrl || '').trim();
  if (!trimmed) return DEFAULT_PROFILE_PHOTO;
  if (trimmed.startsWith('/')) return trimmed;
  if (/^data:image\/(jpeg|jpg|png|webp);base64,[A-Za-z0-9+/=]+$/.test(trimmed)) {
    return trimmed;
  }
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol === 'https:' || parsed.protocol === 'http:') {
      return parsed.toString();
    }
  } catch {
    return DEFAULT_PROFILE_PHOTO;
  }
  return DEFAULT_PROFILE_PHOTO;
}

export function extractDomainLabel(rawUrl: string): string {
  const safe = sanitizeHref(rawUrl);
  if (safe === '#' || safe.startsWith('/')) return 'zackhub.app';
  if (safe.startsWith('mailto:')) return safe.replace('mailto:', '');
  try {
    return new URL(safe).hostname.replace(/^www\./, '');
  } catch {
    return 'site externe';
  }
}

export function getFaviconUrl(rawUrl: string): string {
  const domain = extractDomainLabel(rawUrl);
  return `https://www.google.com/s2/favicons?domain=${encodeURIComponent(domain)}&sz=64`;
}


export interface HubSections {
  featured_site_id: string;
  pepite_site_ids: string[];
  essential_categories: string[];
}

export const DEFAULT_ESSENTIAL_CATEGORIES = FIXED_CATEGORIES.filter(
  (category) => category !== 'Autre' && category !== 'Mes projets'
);

export const DEFAULT_HUB_SECTIONS: HubSections = {
  featured_site_id: '',
  pepite_site_ids: [],
  essential_categories: [...DEFAULT_ESSENTIAL_CATEGORIES],
};

export function normalizeHubSections(value: unknown): HubSections {
  const raw = value && typeof value === 'object' ? value as Record<string, unknown> : {};
  const pepiteIds = Array.isArray(raw.pepite_site_ids)
    ? raw.pepite_site_ids
        .filter((id): id is string => typeof id === 'string' && id.trim().length > 0)
        .map((id) => id.trim().slice(0, 128))
        .filter((id, index, items) => items.indexOf(id) === index)
        .slice(0, 100)
    : [];
  const categories = Array.isArray(raw.essential_categories)
    ? raw.essential_categories
        .map((category) => normalizeSiteCategory(category))
        .filter((category) => FIXED_CATEGORIES.includes(category as SiteCategory))
        .filter((category, index, items) => items.indexOf(category) === index)
    : [...DEFAULT_ESSENTIAL_CATEGORIES];
  return {
    featured_site_id: typeof raw.featured_site_id === 'string'
      ? raw.featured_site_id.trim().slice(0, 128)
      : '',
    pepite_site_ids: pepiteIds,
    essential_categories: categories.slice(0, FIXED_CATEGORIES.length),
  };
}

export type SponsorPlan = 'essentiel' | 'visibilite_plus' | 'premium';
export type SponsorStatus = 'active' | 'expired';

export interface SponsorContacts {
  whatsapp: string;
  email: string;
  website: string;
  facebook: string;
  instagram: string;
  tiktok: string;
  telegram: string;
  other: string;
}

export interface SponsoredSite {
  id: string;
  name: string;
  url: string;
  description: string;
  image_url: string;
  category: string;
  plan: SponsorPlan;
  status: SponsorStatus;
  contacts: SponsorContacts;
  starts_at: Date;
  expires_at: Date;
  created_at: Date;
}

export const SPONSOR_PLANS: Record<SponsorPlan, { label: string; price: number; priority: number; benefits: string[] }> = {
  essentiel: { label: 'Essentiel', price: 250, priority: 1, benefits: ['Présence dans les sites sponsorisés', 'Nom, image, description et lien direct'] },
  visibilite_plus: { label: 'Visibilité+', price: 500, priority: 2, benefits: ['Tous les avantages Essentiel', 'Position au-dessus d’Essentiel', 'Badge Sponsorisé et mise en évidence'] },
  premium: { label: 'Premium', price: 750, priority: 3, benefits: ['Tous les avantages Visibilité+', 'Priorité de placement', 'Présentation visuelle renforcée'] },
};

export const EMPTY_SPONSOR_CONTACTS: SponsorContacts = {
  whatsapp: '', email: '', website: '', facebook: '', instagram: '', tiktok: '', telegram: '', other: '',
};
