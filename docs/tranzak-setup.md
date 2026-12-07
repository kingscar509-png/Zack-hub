# Intégration Tranzak — Sitocarré²

Cette intégration ajoute des fonctions API Vercel au projet Vite existant. Elle ne remplace ni le frontend, ni Firebase Authentication, ni Firestore, ni les pages actuelles.

## Parcours pris en charge

- Paiement du référencement permanent d'une demande acceptée : 5 USD.
- Méthodes : MonCash, NatCash et carte bancaire, selon les méthodes activées pour la clé marchande Tranzak.
- La devise envoyée est USD. Tranzak gère la conversion USD vers HTG pour MonCash/NatCash lorsque cette conversion est disponible pour le compte.
- La demande passe à payment_verified uniquement après lecture d'une session Tranzak au statut completed et vérification du montant/devise.
- La publication du site reste une action d'administration séparée, comme dans le flux actuel.

## Variables Vercel à configurer

Ajouter les variables suivantes dans les environnements Preview et Production :

- TRANZAK_API_KEY : clé API du site dans Tranzak > Developers.
- TRANZAK_WEBHOOK_SECRET : secret webhook du site dans Tranzak > Developers.
- FIREBASE_SERVICE_ACCOUNT_JSON : contenu JSON d'une clé de compte de service Firebase Admin du projet inspirational-accord-tdrm3.
- FIREBASE_DATABASE_ID : ai-studio-zackhub-5a714107-c25e-497f-bd24-e2d91cf78a2f.
- TRANZAK_API_BASE (facultatif) : par défaut https://api.tranzak.co/api/gateway/v1.

Ne jamais placer ces secrets dans le frontend, GitHub, un fichier public ou une conversation.

## Configuration Tranzak

Enregistrer cette URL comme Webhook URL dans le tableau de bord Tranzak :

https://sitocarre.vercel.app/api/tranzak/webhook

Le webhook utilise l'en-tête X-Tranzak-Signature : HMAC-SHA256 du corps brut avec le secret webhook. L'horodatage signé dans le corps doit dater de moins de 24 heures.

## Endpoints

- POST /api/tranzak/create-session : nécessite un jeton Firebase ID dans Authorization: Bearer ... Le serveur vérifie que l'utilisateur possède la demande et que son statut est payment_due.
- POST /api/tranzak/webhook : endpoint public protégé par signature HMAC. Il relit toujours la session auprès de l'API Tranzak avant d'enregistrer le paiement.

## Sécurité et limites

- Le montant de 5 USD est défini côté serveur et ne vient jamais du navigateur.
- Les références et clés d'idempotence sont créées côté serveur.
- Les clés API et le secret webhook ne sont jamais exposés au client.
- Les paiements en double sont évités par référence/idempotence et par transaction Firestore.
- Un paiement confirmé ne publie pas automatiquement le site : l'administrateur garde la validation éditoriale.
- Le compte marchand doit être activé par Tranzak et les paiements carte peuvent nécessiter une approbation Live.
- Les promotions Visibilité+ et Premium ne sont pas incluses dans cette première étape ; elles seront reliées lorsque leur parcours de demande/promotion sera présent dans le dépôt actif.
