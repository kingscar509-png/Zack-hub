import { createRemoteJWKSet, jwtVerify } from "npm:jose@6.1.0";

const FIREBASE_PROJECT_ID = "inspirational-accord-tdrm3";
const FIREBASE_ISSUER = `https://securetoken.google.com/${FIREBASE_PROJECT_ID}`;
const FIREBASE_JWKS = createRemoteJWKSet(
  new URL("https://www.googleapis.com/service_accounts/v1/jwk/securetoken@system.gserviceaccount.com"),
);
const TRANZAK_URL = "https://api.tranzak.co/api/gateway/v1/payments";
const SITE_ORIGIN = "https://sitocarre.vercel.app";

const corsHeaders = (origin: string | null) => {
  const allowed = !origin ||
    origin === SITE_ORIGIN ||
    (() => {
      try {
        const host = new URL(origin).hostname;
        return host.startsWith("sitocarre") && host.endsWith(".vercel.app");
      } catch {
        return false;
      }
    })();
  return {
    allowed,
    headers: {
      "Access-Control-Allow-Origin": origin && allowed ? origin : SITE_ORIGIN,
      "Access-Control-Allow-Headers": "authorization, apikey, content-type, x-client-info",
      "Access-Control-Allow-Methods": "POST, OPTIONS",
      "Access-Control-Max-Age": "86400",
      "Vary": "Origin",
    },
  };
};

const json = (body: unknown, status = 200, headers: Record<string, string> = {}) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json", ...headers },
  });

Deno.serve(async (req: Request) => {
  const cors = corsHeaders(req.headers.get("origin"));
  if (!cors.allowed) return json({ error: "Origin non autorisée." }, 403);
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors.headers });
  if (req.method !== "POST") return json({ error: "Méthode non autorisée." }, 405, cors.headers);

  try {
    const authorization = req.headers.get("authorization") ?? "";
    const match = authorization.match(/^Bearer\s+(.+)$/i);
    if (!match) return json({ error: "Authentification requise." }, 401, cors.headers);

    let claims: Record<string, unknown>;
    try {
      const verified = await jwtVerify(match[1], FIREBASE_JWKS, {
        issuer: FIREBASE_ISSUER,
        audience: FIREBASE_PROJECT_ID,
      });
      claims = verified.payload as Record<string, unknown>;
    } catch {
      return json({ error: "Session Firebase invalide ou expirée." }, 401, cors.headers);
    }

    const firebaseUid = typeof claims.sub === "string" ? claims.sub : "";
    if (!firebaseUid) return json({ error: "Identifiant utilisateur invalide." }, 401, cors.headers);

    let body: Record<string, unknown>;
    try {
      body = await req.json();
    } catch {
      return json({ error: "Corps JSON invalide." }, 400, cors.headers);
    }

    const paymentMethod = body.payment_method;
    const customerName = typeof body.customer_name === "string" ? body.customer_name.trim() : "";
    const customerPhone = typeof body.customer_phone === "string" ? body.customer_phone.trim() : "";
    const targetId = typeof body.target_id === "string" ? body.target_id.trim() : null;
    const idempotencyKey = typeof body.idempotency_key === "string" ? body.idempotency_key.trim() : "";

    if (paymentMethod !== "moncash" && paymentMethod !== "natcash" && paymentMethod !== "card") {
      return json({ error: "Moyen de paiement invalide. Choisis MonCash, NatCash ou carte bancaire." }, 400, cors.headers);
    }
    if (customerName.length < 2 || customerName.length > 100) {
      return json({ error: "Le nom du payeur doit contenir entre 2 et 100 caractères." }, 400, cors.headers);
    }
    if (customerPhone && !/^\+?[0-9]{8,15}$/.test(customerPhone)) {
      return json({ error: "Numéro de téléphone invalide." }, 400, cors.headers);
    }
    if (!idempotencyKey || idempotencyKey.length < 16 || idempotencyKey.length > 100 || !/^[A-Za-z0-9._:-]+$/.test(idempotencyKey)) {
      return json({ error: "Une clé idempotente valide est requise." }, 400, cors.headers);
    }
    if (targetId && targetId.length > 128) {
      return json({ error: "Identifiant de demande invalide." }, 400, cors.headers);
    }

    const tranzakApiKey = Deno.env.get("TRANZAK_API_KEY");
    if (!tranzakApiKey) return json({ error: "Configuration Tranzak incomplète : clé API absente." }, 503, cors.headers);

    const secretKeysRaw = Deno.env.get("SUPABASE_SECRET_KEYS");
    if (!secretKeysRaw) return json({ error: "Configuration Supabase secrète indisponible." }, 503, cors.headers);
    const secretKeys = JSON.parse(secretKeysRaw);
    const supabaseSecret = secretKeys.default;
    const supabaseUrl = Deno.env.get("SUPABASE_URL");
    if (!supabaseSecret || !supabaseUrl) {
      return json({ error: "Configuration Supabase incomplète." }, 503, cors.headers);
    }

    const dbHeaders = {
      "apikey": supabaseSecret,
      "Content-Type": "application/json",
      "Accept": "application/json",
    };
    const dbRequest = async (path: string, init: RequestInit = {}) => {
      const response = await fetch(`${supabaseUrl}/rest/v1/${path}`, {
        ...init,
        headers: { ...dbHeaders, ...(init.headers ?? {}) },
      });
      const text = await response.text();
      let data: unknown = null;
      try { data = text ? JSON.parse(text) : null; } catch { data = text; }
      if (!response.ok) {
        console.error("Supabase REST error", response.status, JSON.stringify(data).slice(0, 500));
        throw new Error("Erreur interne lors de l'enregistrement de la transaction.");
      }
      return data;
    };

    const providers = await dbRequest("payment_providers?code=eq.tranzak&select=code,enabled,environment");
    const provider = Array.isArray(providers) ? providers[0] : null;
    if (!provider || provider.enabled !== true) {
      return json({ error: "Tranzak est actuellement désactivé dans la configuration des paiements." }, 503, cors.headers);
    }
    const expectedPrefix = provider.environment === "sandbox" ? "tk_test_" : "tk_live_";
    if (!tranzakApiKey.startsWith(expectedPrefix)) {
      return json({ error: "La clé Tranzak ne correspond pas à l'environnement configuré dans Supabase." }, 503, cors.headers);
    }

    const existingRows = await dbRequest(
      `payment_intents?idempotency_key=eq.${encodeURIComponent(idempotencyKey)}&select=id,firebase_uid,status,metadata,provider_reference`,
    );
    if (Array.isArray(existingRows) && existingRows.length > 0) {
      const existing = existingRows[0];
      if (existing.firebase_uid !== firebaseUid) {
        return json({ error: "Clé idempotente déjà utilisée." }, 409, cors.headers);
      }
      const metadata = existing.metadata ?? {};
      if (["pending", "processing"].includes(existing.status)) {
        if (metadata.payment_method === "card" && metadata.client_secret && metadata.publishable_key && metadata.provider_payment_intent_id && metadata.transaction_id) {
          return json({
            payment_intent_id: existing.id,
            transaction_id: metadata.transaction_id,
            status: existing.status,
            amount: 5,
            currency: "USD",
            payment_method: "card",
            provider: "tranzak",
            card: {
              client_secret: metadata.client_secret,
              publishable_key: metadata.publishable_key,
              payment_intent_id: metadata.provider_payment_intent_id,
            },
            reused: true,
          }, 200, cors.headers);
        }
        if (metadata.checkout_url && metadata.transaction_id) {
          return json({
            payment_intent_id: existing.id,
            transaction_id: metadata.transaction_id,
            status: existing.status,
            payment_url: metadata.checkout_url,
            amount: metadata.actual_amount ?? 5,
            currency: metadata.actual_currency ?? "USD",
            payment_method: metadata.payment_method,
            provider: "tranzak",
            reused: true,
          }, 200, cors.headers);
        }
      }
      return json({
        error: "Une demande existe déjà avec cette clé. Vérifie son état avant de recommencer.",
        payment_intent_id: existing.id,
        status: existing.status,
      }, 409, cors.headers);
    }

    // Sitocarré² permanent listing price is fixed server-side: USD 5.00.
    // The browser cannot choose or override the amount.
    const intentRows = await dbRequest("payment_intents", {
      method: "POST",
      headers: { "Prefer": "return=representation" },
      body: JSON.stringify({
        firebase_uid: firebaseUid,
        purpose: "site_publication",
        target_id: targetId,
        amount_minor: 500,
        currency: "USD",
        status: "created",
        provider_code: "tranzak",
        idempotency_key: idempotencyKey,
        description: "Publication permanente d'un site sur Sitocarré²",
        metadata: { payment_method: paymentMethod, provider_environment: provider.environment },
      }),
    });
    const intent = Array.isArray(intentRows) ? intentRows[0] : null;
    if (!intent?.id) throw new Error("Impossible de créer la demande de paiement.");

    const transactionRows = await dbRequest("payment_transactions", {
      method: "POST",
      headers: { "Prefer": "return=representation" },
      body: JSON.stringify({
        payment_intent_id: intent.id,
        provider_code: "tranzak",
        transaction_type: "charge",
        status: "pending",
        amount_minor: 500,
        currency: "USD",
        metadata: { payment_method: paymentMethod },
      }),
    });
    const transaction = Array.isArray(transactionRows) ? transactionRows[0] : null;
    if (!transaction?.id) throw new Error("Impossible d'initialiser la transaction.");

    await dbRequest(`payment_intents?id=eq.${intent.id}`, {
      method: "PATCH",
      body: JSON.stringify({ status: "pending" }),
    });

    const tranzakPayload: Record<string, unknown> = {
      amount: 5,
      currency: "USD",
      payment_method: paymentMethod,
      customer_name: customerName,
      reference: `SITOCARRE-${intent.id}`,
      description: "Publication permanente d'un site sur Sitocarré²",
      metadata: { payment_intent_id: intent.id, firebase_uid: firebaseUid },
    };
    if (typeof claims.email === "string") tranzakPayload.customer_email = claims.email;
    if (customerPhone) tranzakPayload.customer_phone = customerPhone;

    let providerResponse: Response;
    try {
      providerResponse = await fetch(TRANZAK_URL, {
        method: "POST",
        headers: {
          "X-Api-Key": tranzakApiKey,
          "Content-Type": "application/json",
          "Accept": "application/json",
        },
        body: JSON.stringify(tranzakPayload),
        signal: AbortSignal.timeout(20000),
      });
    } catch (error) {
      // The provider may have received the request despite a network timeout.
      // Do not automatically retry and risk charging twice.
      await dbRequest(`payment_intents?id=eq.${intent.id}`, {
        method: "PATCH",
        body: JSON.stringify({ status: "processing", metadata: { payment_method: paymentMethod, provider_result: "unknown_network_result" } }),
      });
      return json({
        error: "La réponse de Tranzak n'a pas pu être confirmée. Ne relance pas le paiement tout de suite.",
        payment_intent_id: intent.id,
        status: "processing",
      }, 502, cors.headers);
    }

    const providerData = await providerResponse.json().catch(() => ({}));
    const isCardPayment = paymentMethod === "card";
    const hasCheckoutData = isCardPayment
      ? Boolean(providerData.client_secret && providerData.publishable_key && providerData.payment_intent_id)
      : Boolean(providerData.payment_url);
    if (!providerResponse.ok || providerData.success !== true || !providerData.transaction_id || !hasCheckoutData) {
      await dbRequest(`payment_transactions?id=eq.${transaction.id}`, {
        method: "PATCH",
        body: JSON.stringify({ status: "failed", metadata: { provider_http_status: providerResponse.status } }),
      });
      await dbRequest(`payment_intents?id=eq.${intent.id}`, {
        method: "PATCH",
        body: JSON.stringify({ status: "failed", metadata: { payment_method: paymentMethod, provider_error: providerData.error ?? "payment_creation_failed" } }),
      });
      return json({
        error: typeof providerData.message === "string" ? providerData.message : "Tranzak n'a pas pu créer le paiement.",
        payment_intent_id: intent.id,
        status: "failed",
      }, 502, cors.headers);
    }

    const actualCurrency = providerData.currency === "HTG" ? "HTG" : "USD";
    const actualAmount = Number(providerData.amount);
    const actualMinor = Number.isFinite(actualAmount) && actualAmount > 0
      ? Math.round(actualAmount * 100)
      : 500;

    await dbRequest(`payment_transactions?id=eq.${transaction.id}`, {
      method: "PATCH",
      body: JSON.stringify({
        provider_transaction_id: String(providerData.transaction_id),
        amount_minor: actualMinor,
        currency: actualCurrency,
        metadata: { payment_method: paymentMethod, provider_status: providerData.status ?? "processing", ...(isCardPayment && typeof providerData.payment_intent_id === "string" ? { provider_payment_intent_id: providerData.payment_intent_id } : {}) },
      }),
    });
    await dbRequest(`payment_intents?id=eq.${intent.id}`, {
      method: "PATCH",
      body: JSON.stringify({
        provider_reference: String(providerData.transaction_id),
        status: "pending",
        metadata: {
          payment_method: paymentMethod,
          provider_environment: provider.environment,
          ...(isCardPayment ? {
            provider_payment_intent_id: providerData.payment_intent_id,
            client_secret: providerData.client_secret,
            publishable_key: providerData.publishable_key,
            transaction_id: String(providerData.transaction_id),
          } : {
            checkout_url: providerData.payment_url,
            transaction_id: String(providerData.transaction_id),
          }),
          actual_amount: actualAmount,
          actual_currency: actualCurrency,
          provider_status: providerData.status ?? (isCardPayment ? "requires_payment_method" : "processing"),
        },
      }),
    });

    const responseBody: Record<string, unknown> = {
      payment_intent_id: intent.id,
      transaction_id: String(providerData.transaction_id),
      status: "pending",
      amount: Number(providerData.amount),
      currency: actualCurrency,
      payment_method: paymentMethod,
      provider: "tranzak",
    };
    if (isCardPayment) {
      responseBody.card = {
        client_secret: providerData.client_secret,
        publishable_key: providerData.publishable_key,
        payment_intent_id: providerData.payment_intent_id,
      };
    } else {
      responseBody.payment_url = providerData.payment_url;
    }
    return json(responseBody, 201, cors.headers);
  } catch (error) {
    console.error("create-payment failed", error instanceof Error ? error.message : "unknown error");
    return json({ error: "Impossible de préparer le paiement pour le moment." }, 500, cors.headers);
  }
});