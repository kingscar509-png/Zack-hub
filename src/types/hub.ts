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
  'IA',
  'Outils',
  'Apprentissage',
  'Création',
  'Développement',
  'Productivité',
  'Divertissement',
  'Utilitaires',
  'Design & Graphisme',
  'Marketing & Business',
  'Finance & Crypto',
  'Santé & Bien-être',
  'Éducation & Recherche',
  'Sécurité & Vie privée',
  'Réseaux sociaux',
  'Jeux',
  'Mes projets',
  'Autre',
] as const;

export type SiteCategory = (typeof FIXED_CATEGORIES)[number];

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
  order: number;
  created_at?: string;
}

export const PRICING_META: Record<
  SitePricing,
  { label: string; dot: string; badgeClass: string }
> = {
  gratuit: {
    label: 'Gratuit',
    dot: '🟢',
    badgeClass:
      'text-emerald-700 dark:text-emerald-300 bg-emerald-500/10 border-emerald-500/25',
  },
  freemium: {
    label: 'Freemium',
    dot: '🟠',
    badgeClass:
      'text-[#c94718] dark:text-[#FF8A5E] bg-[#FF6B35]/12 border-[#FF6B35]/30',
  },
  payant: {
    label: 'Payant',
    dot: '🔴',
    badgeClass:
      'text-rose-700 dark:text-rose-300 bg-rose-500/10 border-rose-500/25',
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

export const DEFAULT_SITES: HubSite[] = [
  {
    id: 'temp-starter-1',
    name: 'Zack Studio & Projets',
    url: 'https://github.com',
    description_short:
      'Mes applications web récentes, prototypes rapides et outils open-source prêts à tester.',
    description_long:
      'Retrouvez ici tous mes projets personnels développés avec soin : mini-applications utiles, interfaces modernes et scripts open-source que j’améliore en continu pour simplifier le quotidien.',
    category: 'Mes projets',
    pricing: 'gratuit',
    tags: ['open-source', 'react', 'projets'],
    pinned: true,
    is_mine: true,
    order: 1,
  },
  {
    id: 'temp-starter-2',
    name: 'Claude & Assistants IA',
    url: 'https://claude.ai',
    description_short:
      'Assistant IA puissant pour rédiger, coder, structurer des idées et analyser des documents.',
    description_long:
      'Un de mes outils quotidiens préférés pour réfléchir vite, débloquer un problème technique ou rédiger proprement. Version gratuite très généreuse et offre Pro pour les gros volumes.',
    category: 'IA',
    pricing: 'freemium',
    tags: ['ia', 'productivité', 'code'],
    pinned: true,
    is_mine: false,
    order: 2,
  },
  {
    id: 'temp-starter-3',
    name: 'Excalidraw',
    url: 'https://excalidraw.com',
    description_short:
      'Tableau blanc minimaliste pour dessiner des schémas, wireframes et architectures en 2 minutes.',
    description_long:
      'Indispensable pour poser une idée visuellement sans créer de compte. Idéal pour les croquis d’interfaces, schémas techniques et présentations rapides.',
    category: 'Design & Graphisme',
    pricing: 'gratuit',
    tags: ['design', 'schéma', 'gratuit'],
    pinned: false,
    is_mine: false,
    order: 3,
  },
  {
    id: 'temp-starter-4',
    name: 'Notion',
    url: 'https://www.notion.so',
    description_short:
      'Espace tout-en-un pour organiser ses notes, tâches, projets personnels et bases de connaissances.',
    description_long:
      'Idéal pour centraliser vos projets, fiches de lecture et suivi d’habitudes. Gratuit pour un usage individuel avec des options avancées en abonnement.',
    category: 'Productivité',
    pricing: 'freemium',
    tags: ['notes', 'organisation', 'workspace'],
    pinned: false,
    is_mine: false,
    order: 4,
  },
];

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
