export const FIRESTORE_RULES_TEXT = `rules_version = '2';

service cloud.firestore {
  match /databases/{database}/documents {
    match /{document=**} {
      allow read, write: if false;
    }

    function isValidId(id) {
      return id is string && id.size() >= 1 && id.size() <= 128 && id.matches('^[a-zA-Z0-9_\\\\-]+$');
    }

    function incoming() {
      return request.resource.data;
    }

    function existing() {
      return resource.data;
    }

    function isSignedIn() {
      return request.auth != null;
    }

    function isAdmin() {
      return isSignedIn() &&
        request.auth.token.email_verified == true &&
        request.auth.token.email is string &&
        request.auth.token.email.lower() == 'kingscar509@gmail.com';
    }

    function isValidSocials(socials) {
      return socials is map &&
        socials.keys().hasAll(['twitter', 'instagram', 'youtube', 'github', 'tiktok', 'whatsapp']) &&
        socials.keys().hasOnly(['twitter', 'instagram', 'youtube', 'github', 'tiktok', 'whatsapp']) &&
        socials.twitter is string && socials.twitter.size() <= 500 &&
        socials.instagram is string && socials.instagram.size() <= 500 &&
        socials.youtube is string && socials.youtube.size() <= 500 &&
        socials.github is string && socials.github.size() <= 500 &&
        socials.tiktok is string && socials.tiktok.size() <= 500 &&
        socials.whatsapp is string && socials.whatsapp.size() <= 60;
    }

    function isValidProfile(data) {
      return data is map &&
        data.keys().hasAll([
          'photo_url',
          'name',
          'bio',
          'description',
          'contact_email',
          'hide_login_prompt',
          'socials',
          'updatedAt'
        ]) &&
        data.keys().hasOnly([
          'photo_url',
          'name',
          'bio',
          'description',
          'contact_email',
          'hide_login_prompt',
          'socials',
          'updatedAt'
        ]) &&
        data.photo_url is string && data.photo_url.size() <= 120000 &&
        data.name is string && data.name.size() >= 1 && data.name.size() <= 100 &&
        data.bio is string && data.bio.size() <= 500 &&
        data.description is string && data.description.size() <= 2000 &&
        data.contact_email is string && data.contact_email.size() <= 200 &&
        data.hide_login_prompt is bool &&
        isValidSocials(data.socials) &&
        data.updatedAt is timestamp;
    }

    function isValidTags(tags) {
      return tags is list &&
        tags.size() <= 15 &&
        (tags.size() == 0 || (tags[0] is string && tags[0].size() <= 50));
    }

    function isValidContactsMap(contacts) {
      return contacts is map &&
        contacts.keys().hasAll(['whatsapp', 'email', 'website', 'facebook', 'instagram', 'tiktok', 'telegram', 'other']) &&
        contacts.keys().hasOnly(['whatsapp', 'email', 'website', 'facebook', 'instagram', 'tiktok', 'telegram', 'other']) &&
        contacts.whatsapp is string && contacts.whatsapp.size() <= 500 &&
        contacts.email is string && contacts.email.size() <= 500 &&
        contacts.website is string && contacts.website.size() <= 1000 &&
        contacts.facebook is string && contacts.facebook.size() <= 500 &&
        contacts.instagram is string && contacts.instagram.size() <= 500 &&
        contacts.tiktok is string && contacts.tiktok.size() <= 500 &&
        contacts.telegram is string && contacts.telegram.size() <= 500 &&
        contacts.other is string && contacts.other.size() <= 500;
    }

    function isValidSite(data) {
      return data is map &&
        data.keys().hasAll([
          'name',
          'url',
          'description_short',
          'description_long',
          'category',
          'pricing',
          'tags',
          'pinned',
          'is_mine',
          'order',
          'createdAt'
        ]) &&
        data.keys().hasOnly([
          'name',
          'url',
          'description_short',
          'description_long',
          'category',
          'pricing',
          'tags',
          'pinned',
          'is_mine',
          'paid_listing',
          'admin_discover',
          'order',
          'owner_contacts',
          'createdAt'
        ]) &&
        data.name is string && data.name.size() >= 1 && data.name.size() <= 120 &&
        data.url is string && data.url.size() >= 8 && data.url.size() <= 1000 && data.url.matches('^https?://[^\\\\s]*$') &&
        data.description_short is string && data.description_short.size() <= 300 &&
        data.description_long is string && data.description_long.size() <= 3000 &&
        data.category is string && data.category.size() >= 1 && data.category.size() <= 60 &&
        data.pricing in ['gratuit', 'freemium', 'payant'] &&
        isValidTags(data.tags) &&
        data.pinned is bool &&
        data.is_mine is bool &&
        (!('paid_listing' in data) || data.paid_listing is bool) &&
        (!('admin_discover' in data) || data.admin_discover is bool) &&
        data.order is number && data.order >= 0 && data.order <= 1000 &&
        (!('owner_contacts' in data) || isValidContactsMap(data.owner_contacts)) &&
        data.createdAt is timestamp;
    }

    function isValidSponsor(data) {
      return data is map &&
        data.keys().hasAll([
          'name',
          'url',
          'description',
          'image_url',
          'category',
          'plan',
          'status',
          'contacts',
          'starts_at',
          'expires_at',
          'created_at',
          'updated_at'
        ]) &&
        data.keys().hasOnly([
          'name',
          'url',
          'description',
          'image_url',
          'category',
          'plan',
          'status',
          'contacts',
          'starts_at',
          'expires_at',
          'created_at',
          'updated_at'
        ]) &&
        data.name is string && data.name.size() >= 1 && data.name.size() <= 120 &&
        data.url is string && data.url.size() >= 8 && data.url.size() <= 1000 && data.url.matches('^https?://[^\\\\s]+$') &&
        data.description is string && data.description.size() <= 2000 &&
        data.image_url is string && data.image_url.size() <= 1000 &&
        (data.image_url == '' || data.image_url.matches('^https?://[^\\\\s]+$') || data.image_url.matches('^/[^\\\\s]*$')) &&
        data.category is string && data.category.size() >= 1 && data.category.size() <= 60 &&
        data.plan in ['essentiel', 'visibilite_plus', 'premium'] &&
        data.status in ['active', 'expired'] &&
        isValidContactsMap(data.contacts) &&
        data.starts_at is timestamp &&
        data.expires_at is timestamp &&
        data.expires_at > data.starts_at &&
        data.created_at is timestamp &&
        data.updated_at is timestamp;
    }

    function isValidPepiteSiteIds(ids) {
      return ids is list &&
        ids.size() <= 100 &&
        (ids.size() == 0 || (ids[0] is string && ids[0].size() >= 1 && ids[0].size() <= 128));
    }

    function isValidEssentialCategories(categories) {
      return categories is list &&
        categories.size() <= 22 &&
        (categories.size() == 0 || (categories[0] is string && categories[0].size() >= 1 && categories[0].size() <= 60));
    }

    function isValidHubSections(data) {
      return data is map &&
        data.keys().hasAll([
          'featured_site_id',
          'pepite_site_ids',
          'essential_categories',
          'updatedAt'
        ]) &&
        data.keys().hasOnly([
          'featured_site_id',
          'pepite_site_ids',
          'essential_categories',
          'updatedAt'
        ]) &&
        data.featured_site_id is string && data.featured_site_id.size() <= 128 &&
        isValidPepiteSiteIds(data.pepite_site_ids) &&
        isValidEssentialCategories(data.essential_categories) &&
        data.updatedAt is timestamp;
    }

    function isValidSubmissionContacts(contacts) {
      return contacts is map &&
        contacts.keys().hasAll(['phone', 'whatsapp', 'email', 'facebook', 'instagram', 'tiktok', 'other']) &&
        contacts.keys().hasOnly(['phone', 'whatsapp', 'email', 'facebook', 'instagram', 'tiktok', 'other']) &&
        contacts.phone is string && contacts.phone.size() <= 60 &&
        contacts.whatsapp is string && contacts.whatsapp.size() <= 60 &&
        contacts.email is string && contacts.email.size() <= 200 &&
        contacts.facebook is string && contacts.facebook.size() <= 300 &&
        contacts.instagram is string && contacts.instagram.size() <= 300 &&
        contacts.tiktok is string && contacts.tiktok.size() <= 300 &&
        contacts.other is string && contacts.other.size() <= 300;
    }

    function isValidSiteSubmission(data) {
      return data is map &&
        data.keys().hasAll([
          'ownerUid',
          'ownerEmail',
          'ownerPhone',
          'name',
          'url',
          'description_short',
          'description_long',
          'category',
          'pricing',
          'tags',
          'contacts',
          'status',
          'adminNote',
          'paymentReference',
          'publishedSiteId',
          'createdAt',
          'updatedAt'
        ]) &&
        data.keys().hasOnly([
          'ownerUid',
          'ownerEmail',
          'ownerPhone',
          'name',
          'url',
          'description_short',
          'description_long',
          'category',
          'pricing',
          'tags',
          'contacts',
          'status',
          'adminNote',
          'paymentReference',
          'publishedSiteId',
          'createdAt',
          'updatedAt'
        ]) &&
        data.ownerUid is string && data.ownerUid.size() >= 1 && data.ownerUid.size() <= 128 &&
        data.ownerEmail is string && data.ownerEmail.size() >= 3 && data.ownerEmail.size() <= 200 &&
        data.ownerPhone is string && data.ownerPhone.size() >= 5 && data.ownerPhone.size() <= 40 &&
        data.name is string && data.name.size() >= 1 && data.name.size() <= 120 &&
        data.url is string && data.url.size() >= 10 && data.url.size() <= 1000 && data.url.matches('^https://[^\\\\s]+$') &&
        data.description_short is string && data.description_short.size() >= 1 && data.description_short.size() <= 300 &&
        data.description_long is string && data.description_long.size() <= 3000 &&
        data.category is string && data.category.size() >= 1 && data.category.size() <= 60 &&
        data.pricing in ['gratuit', 'freemium', 'payant'] &&
        isValidTags(data.tags) &&
        isValidSubmissionContacts(data.contacts) &&
        data.status in [
          'pending_review',
          'payment_due',
          'payment_submitted',
          'payment_verified',
          'published',
          'needs_changes',
          'rejected'
        ] &&
        data.adminNote is string && data.adminNote.size() <= 2000 &&
        data.paymentReference is string && data.paymentReference.size() <= 300 &&
        data.publishedSiteId is string && data.publishedSiteId.size() <= 128 &&
        data.createdAt is timestamp &&
        data.updatedAt is timestamp;
    }

    match /test/connection {
      allow get: if true;
      allow list, write: if false;
    }

    match /profile/{profileId} {
      allow get: if isValidId(profileId);
      allow list: if false;
      allow create: if profileId == 'main' &&
        isAdmin() &&
        isValidProfile(incoming()) &&
        incoming().updatedAt == request.time;
      allow update: if profileId == 'main' &&
        isAdmin() &&
        isValidProfile(incoming()) &&
        incoming().updatedAt == request.time &&
        incoming().diff(existing()).affectedKeys().hasOnly([
          'photo_url',
          'name',
          'bio',
          'description',
          'contact_email',
          'hide_login_prompt',
          'socials',
          'updatedAt'
        ]);
      allow delete: if false;
    }

    match /sites/{siteId} {
      allow get: if isValidId(siteId);
      allow list: if true;
      allow create: if isValidId(siteId) &&
        isAdmin() &&
        isValidSite(incoming()) &&
        incoming().createdAt == request.time;
      allow update: if isValidId(siteId) &&
        isAdmin() &&
        isValidSite(incoming()) &&
        incoming().createdAt == existing().createdAt &&
        incoming().diff(existing()).affectedKeys().hasOnly([
          'name',
          'url',
          'description_short',
          'description_long',
          'category',
          'pricing',
          'tags',
          'pinned',
          'is_mine',
          'paid_listing',
          'admin_discover',
          'order',
          'owner_contacts'
        ]);
      allow delete: if isValidId(siteId) && isAdmin();
    }

    match /sponsored_sites/{sponsorId} {
      allow get: if isValidId(sponsorId) &&
        (isAdmin() || (existing().status == 'active' && existing().expires_at > request.time));
      allow list: if isAdmin() || existing().status == 'active';
      allow create: if isValidId(sponsorId) &&
        isAdmin() &&
        isValidSponsor(incoming()) &&
        incoming().created_at == request.time &&
        incoming().updated_at == request.time;
      allow update: if isValidId(sponsorId) &&
        isAdmin() &&
        isValidSponsor(incoming()) &&
        incoming().created_at == existing().created_at &&
        incoming().updated_at == request.time &&
        incoming().diff(existing()).affectedKeys().hasOnly([
          'name',
          'url',
          'description',
          'image_url',
          'category',
          'plan',
          'status',
          'contacts',
          'starts_at',
          'expires_at',
          'updated_at'
        ]);
      allow delete: if isValidId(sponsorId) && isAdmin();
    }

    match /hub_config/{configId} {
      allow get: if isValidId(configId) && configId == 'sections';
      allow list: if false;
      allow create: if isValidId(configId) &&
        configId == 'sections' &&
        isAdmin() &&
        isValidHubSections(incoming()) &&
        incoming().updatedAt == request.time;
      allow update: if isValidId(configId) &&
        configId == 'sections' &&
        isAdmin() &&
        isValidHubSections(incoming()) &&
        incoming().updatedAt == request.time &&
        incoming().diff(existing()).affectedKeys().hasOnly([
          'featured_site_id',
          'pepite_site_ids',
          'essential_categories',
          'updatedAt'
        ]);
      allow delete: if false;
    }

    match /site_submissions/{requestId} {
      allow get: if isValidId(requestId) &&
        (isAdmin() || (isSignedIn() && existing().ownerUid == request.auth.uid));
      allow list: if isAdmin() ||
        (isSignedIn() && existing().ownerUid == request.auth.uid);
      allow create: if isValidId(requestId) &&
        isSignedIn() &&
        request.auth.token.email_verified == true &&
        request.auth.token.email is string &&
        isValidSiteSubmission(incoming()) &&
        incoming().ownerUid == request.auth.uid &&
        incoming().ownerEmail == request.auth.token.email.lower() &&
        incoming().status == 'pending_review' &&
        incoming().adminNote == '' &&
        incoming().paymentReference == '' &&
        incoming().publishedSiteId == '' &&
        incoming().createdAt == request.time &&
        incoming().updatedAt == request.time;
      allow update: if isValidId(requestId) &&
        isValidSiteSubmission(incoming()) && (
          (
            isAdmin() &&
            incoming().ownerUid == existing().ownerUid &&
            incoming().ownerEmail == existing().ownerEmail &&
            incoming().createdAt == existing().createdAt &&
            incoming().updatedAt == request.time &&
            incoming().diff(existing()).affectedKeys().hasOnly([
              'status',
              'adminNote',
              'paymentReference',
              'publishedSiteId',
              'updatedAt'
            ]) &&
            (existing().status != 'published' || (incoming().status == 'published' && incoming().publishedSiteId == existing().publishedSiteId)) &&
            (incoming().status != 'payment_verified' || existing().status in ['payment_due', 'payment_submitted', 'payment_verified']) &&
            (incoming().status == 'published' || incoming().publishedSiteId == existing().publishedSiteId) &&
            (
              incoming().status != 'published' ||
              existing().status == 'published' ||
              (
                existing().status == 'payment_verified' &&
                isValidId(incoming().publishedSiteId) &&
                incoming().publishedSiteId == 'site_request_' + requestId &&
                existsAfter(/databases/$(database)/documents/sites/$(incoming().publishedSiteId)) &&
                getAfter(/databases/$(database)/documents/sites/$(incoming().publishedSiteId)).data.url == existing().url
              )
            )
          ) ||
          (
            isSignedIn() &&
            request.auth.token.email_verified == true &&
            existing().ownerUid == request.auth.uid &&
            existing().status in ['pending_review', 'needs_changes'] &&
            incoming().status == existing().status &&
            incoming().ownerUid == existing().ownerUid &&
            incoming().ownerEmail == existing().ownerEmail &&
            incoming().createdAt == existing().createdAt &&
            incoming().adminNote == existing().adminNote &&
            incoming().paymentReference == existing().paymentReference &&
            incoming().publishedSiteId == existing().publishedSiteId &&
            incoming().updatedAt == request.time &&
            incoming().diff(existing()).affectedKeys().hasOnly([
              'ownerPhone',
              'name',
              'url',
              'description_short',
              'description_long',
              'category',
              'pricing',
              'tags',
              'contacts',
              'updatedAt'
            ])
          ) ||
          (
            isSignedIn() &&
            request.auth.token.email_verified == true &&
            existing().ownerUid == request.auth.uid &&
            existing().status == 'payment_due' &&
            incoming().status == 'payment_submitted' &&
            incoming().ownerUid == existing().ownerUid &&
            incoming().ownerEmail == existing().ownerEmail &&
            incoming().createdAt == existing().createdAt &&
            incoming().adminNote == existing().adminNote &&
            incoming().publishedSiteId == existing().publishedSiteId &&
            incoming().paymentReference.size() >= 2 &&
            incoming().paymentReference.size() <= 300 &&
            incoming().updatedAt == request.time &&
            incoming().diff(existing()).affectedKeys().hasOnly([
              'status',
              'paymentReference',
              'updatedAt'
            ])
          )
        );
      allow delete: if isValidId(requestId) && (
        isAdmin() || (
          isSignedIn() &&
          request.auth.token.email_verified == true &&
          existing().ownerUid == request.auth.uid &&
          existing().status in ['pending_review', 'needs_changes']
        )
      );
    }

    match /links/{linkId} {
      allow get, list: if isAdmin();
      allow delete: if isValidId(linkId) && isAdmin();
      allow create, update: if false;
    }
  }
}`;