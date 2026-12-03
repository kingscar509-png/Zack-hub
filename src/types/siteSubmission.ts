import type { SitePricing } from './hub';

export type SiteSubmissionStatus =
  | 'pending_review'
  | 'payment_due'
  | 'payment_submitted'
  | 'payment_verified'
  | 'published'
  | 'needs_changes'
  | 'rejected';

export interface SiteSubmissionContacts {
  phone: string;
  whatsapp: string;
  email: string;
  facebook: string;
  instagram: string;
  tiktok: string;
  other: string;
}

export interface SiteSubmission {
  id: string;
  ownerUid: string;
  ownerEmail: string;
  ownerPhone: string;
  name: string;
  url: string;
  description_short: string;
  description_long: string;
  category: string;
  pricing: SitePricing;
  tags: string[];
  contacts: SiteSubmissionContacts;
  status: SiteSubmissionStatus;
  adminNote: string;
  paymentReference: string;
  publishedSiteId: string;
  createdAt: Date;
  updatedAt: Date;
}
