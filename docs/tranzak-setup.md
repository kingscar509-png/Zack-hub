# Intégration Tranzak — Sitocarré²

Cette intégration ajoute des fonctions API Vercel au projet Vite existant. Elle ne remplace ni le frontend, ni Firebase Authentication, ni Firestore, ni les pages actuelles.

## Parcours actuellement pris en charge

- Paiement du référencement permanent d'une demande acceptée : 5 USD.
- MonCash et NatCash uniquement dans cette première étape.
- Le montant est envoyé en USD ; Tranzak convertit automatiquement en HTG pour MonCash/NatCash et retourne les détails de conversion.
- La demande passe à \`payment_verified\` uniquement après webhook signé et relecture du paiement auprès de l'API Tranzak.
- La publication du site reste une action d'administration séparée.
- Les paiements Visa/Mastercard ne sont pas encore proposés dans l'interface : Tranzak exige son widget carte intégré, et non une redirection vers un lien de paiement.

## Variables Vercel à configurer

Ajouter ces variables au projet Vercel \`sitocarre\`. Pour les premiers essais, utiliser la clé de test Tranzak et cibler l'environnement Preview :

- \`TRANZAK_API_KEY\` : clé de test du site Tranzak (préfixe \`tk_test_\`).
- \`TRANZAK_WEBHOOK_SECRET\` : secret webhook du site (préfixe \`whsec_\`).
- \`FIREBASE_SERVICE_ACCOUNT_JSON\` : JSON complet d'un compte de service Firebase Admin du projet \`inspirational-accord-tdrm3\`.
- \`FIREBASE_DATABASE_ID\` : \`ai-studio-zackhub-5a714107-c25e-497f-bd24-e2d91cf78a2f\`.
- \`SUPABASE_URL\` : URL du projet Sitocarré² Finance (\`https://dkiuxebqmeiczmqvuakj.supabase.co\`).
- \`SUPABASE_SECRET_KEY\` : clé secrète \`sb_secret_...\` créée dans Supabase, ou ancienne clé \`service_role\` si nécessaire. Secret exclusivement serveur.
- \`TRANZAK_API_BASE\` (facultatif) : par défaut \`https://api.tranzak.co/api/gateway/v1\`.

Ne jamais placer ces secrets dans le frontend, GitHub, un fichier public ou une conversation. Ne jamais envoyer la clé API Tranzak, la clé secrète Supabase ou le JSON du compte de service dans le chat. Dans Vercel, limiter toutes ces variables à Preview pendant les essais. \`SUPABASE_SECRET_KEY\` ne doit jamais porter un préfixe public tel que \`VITE_\` ou \`NEXT_PUBLIC_\`.

## Configuration du site Tranzak

Dans le tableau de bord Tranzak, section Developer :

1. Créer un site Web nommé Sitocarré².
2. Enregistrer le domaine public \`https://sitocarre.vercel.app\`.
3. Enregistrer cette URL webhook :
   \`https://sitocarre.vercel.app/api/tranzak/webhook\`
4. Générer une clé API de test \`tk_test_...\`.
5. Copier le secret webhook \`whsec_...\`.

Pour les essais Preview, configurer le webhook Tranzak vers l'alias stable de la branche :
\`https://sitocarre-git-feat-tranzak-api-integration-zack-0b26.vercel.app/api/tranzak/webhook\`.
Ne pas remplacer le webhook de production pendant les tests. L'URL de production \`https://sitocarre.vercel.app/api/tranzak/webhook\` ne sera activée qu'après validation et autorisation de mise en production.

La signature webhook attendue est HMAC-SHA256 du corps brut, dans l'en-tête \`X-Tranzak-Signature\`. Les webhooks peuvent être renvoyés avec leur horodatage d'origine : l'application ne rejette donc pas une notification uniquement parce qu'elle est ancienne. Les doublons sont contrôlés avec l'identifiant de transaction et le statut Firestore.

## Endpoints

- \`POST /api/tranzak/create-session\` : nécessite un jeton Firebase ID dans \`Authorization: Bearer ...\`. Le serveur vérifie l'adresse e-mail, la propriété de la demande et son statut \`payment_due\`.
- \`POST /api/tranzak/webhook\` : endpoint public protégé par signature HMAC. Il relit toujours le paiement avec \`GET /payments/{transaction_id}\` avant de confirmer.

L'API utilise \`POST /payments\`, \`GET /payments/{transaction_id}\` et \`GET /payments/reference/{reference}\`, conformément à la documentation Tranzak.

## Firebase Admin

Créer une clé privée de compte de service dans Google Cloud Console / IAM & Admin / Service Accounts pour le projet Firebase correspondant. Stocker le JSON complet uniquement dans les variables d'environnement Vercel sous \`FIREBASE_SERVICE_ACCOUNT_JSON\`. Ne pas le committer dans GitHub.

## Sécurité et limites

- Le montant de 5 USD est fixé côté serveur et ne vient jamais du navigateur.
- Les références de paiement sont uniques par tentative. Tranzak ne garantit pas l'unicité des références et ne prend pas en charge de clé d'idempotence API ; le serveur vérifie donc une tentative antérieure avant d'en créer une nouvelle.
- Les clés API et le secret webhook ne sont jamais exposés au client.
- Les paiements sont confirmés avec la signature webhook et une lecture serveur de la transaction.
- Un paiement confirmé ne publie pas automatiquement le site : l'administrateur garde la validation éditoriale.
- Les promotions Visibilité+ et Premium ne sont pas incluses dans cette première étape.
- Les paiements par carte demanderont une intégration séparée du widget Tranzak et l'approbation du mode Live.
