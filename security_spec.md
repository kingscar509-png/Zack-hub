# Zack Hub — Security Specification

## Authentication and administrator
- The only administrator is `kingscar509@gmail.com`, and the Firebase Authentication email must be verified.
- All administrative creates, updates, and deletes are restricted to that verified account.
- The default Firestore rule denies all access unless a specific collection path is explicitly allowed.

## Public data
1. `/profile/main` is publicly readable by document get only; only the verified administrator may create or update it.
2. `/sites/{siteId}` is publicly readable. Only the verified administrator may create, update, or delete site records.
3. Optional `owner_contacts` on a site contains only the eight approved contact channels (WhatsApp, email, website, Facebook, Instagram, TikTok, Telegram, other), each at most 500 characters. It is optional for backward compatibility with existing sites.
4. `/sponsored_sites/{sponsorId}` is publicly readable only for active, non-expired records on direct get. Public list queries must constrain records to `status == 'active'`; the client also filters by expiry. Sponsor writes are admin-only, with validated plans, statuses, contacts, and dates. Expired records remain available to the administrator.
5. `/hub_config/sections` is publicly readable by document get only and writable only by the verified administrator. It contains `featured_site_id`, `pepite_site_ids`, `essential_categories`, and a server timestamp `updatedAt`.
6. `/test/connection` allows a public document get only for the connection diagnostic; list and write are denied.

## Legacy and private data
- `/links/{linkId}` is restricted to the administrator for legacy migration and cleanup.
- All other collections, including arbitrary private paths, remain denied by default.

## Data validation
- Profile strings and compressed avatar data are bounded; `photo_url` is limited to 120,000 characters.
- Site records use strict key allowlists, pricing enum `gratuit | freemium | payant`, bounded tags, boolean flags, numeric order, and immutable server `createdAt`.
- Sponsor records use strict key allowlists, plan enum `essentiel | visibilite_plus | premium`, status enum `active | expired`, immutable `created_at`, server `updated_at`, and `expires_at > starts_at`.
- Homepage section configuration is limited to its four approved fields and bounded lists.

## Adversarial checks
1. Anonymous writes to profile, sites, sponsors, hub configuration, or arbitrary private documents must return `PERMISSION_DENIED`.
2. Non-admin or unverified users must not obtain administrator rights.
3. Shadow-field injection into profile, site, sponsor, or section configuration must be rejected.
4. Invalid plan/status values, oversized fields, excessive arrays, or forged immutable timestamps must be rejected.
5. Anonymous reads of legacy `links` and arbitrary private collections must be rejected.
