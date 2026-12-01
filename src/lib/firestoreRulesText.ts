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
        request.auth.token.email == 'kingscar509@gmail.com';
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
          'order',
          'createdAt'
        ]) &&
        data.name is string && data.name.size() >= 1 && data.name.size() <= 120 &&
        data.url is string && data.url.size() >= 1 && data.url.size() <= 1000 &&
        data.description_short is string && data.description_short.size() <= 300 &&
        data.description_long is string && data.description_long.size() <= 3000 &&
        data.category is string && data.category.size() >= 1 && data.category.size() <= 60 &&
        data.pricing in ['gratuit', 'freemium', 'payant'] &&
        isValidTags(data.tags) &&
        data.pinned is bool &&
        data.is_mine is bool &&
        data.order is number && data.order >= 0 && data.order <= 1000 &&
        data.createdAt is timestamp;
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
          'order'
        ]);
      allow delete: if isValidId(siteId) && isAdmin();
    }

    match /links/{linkId} {
      allow get, list: if isAdmin();
      allow delete: if isValidId(linkId) && isAdmin();
      allow create, update: if false;
    }
  }
}`;
