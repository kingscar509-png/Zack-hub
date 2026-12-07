import { getFirebaseServices, jsonResponse, tranzakRequest, verifyFirebaseUser } from "../_lib/tranzak";

const LISTING_PRICE_USD = 5;
const ALLOWED_METHODS = new Set(["moncash", "natcash", "card"]);

export default async function handler(req: any, res: any) {
  if (req.method !== "POST") {
    res.setHeader("Allow", "POST");
    return jsonResponse(res, 405, { error: "Méthode non autorisée." });
  }

  try {
    const user = await verifyFirebaseUser(req);
    const submissionId = String(req.body?.submissionId || "").trim();
    const paymentMethod = String(req.body?.paymentMethod || "").trim().toLowerCase();

    if (!/^[A-Za-z0-9_-]{1,128}$/.test(submissionId)) {
      return jsonResponse(res, 400, { error: "Référence de demande invalide." });
    }
    if (!ALLOWED_METHODS.has(paymentMethod)) {
      return jsonResponse(res, 400, { error: "Moyen de paiement non pris en charge." });
    }

    const { db } = getFirebaseServices();
    const submissionRef = db.collection("site_submissions").doc(submissionId);
    const submissionSnap = await submissionRef.get();
    if (!submissionSnap.exists) return jsonResponse(res, 404, { error: "Demande introuvable." });

    const submission = submissionSnap.data() || {};
    if (submission.ownerUid !== user.uid) {
      return jsonResponse(res, 403, { error: "Cette demande ne vous appartient pas." });
    }
    if (submission.status !== "payment_due") {
      if (submission.status === "payment_verified" || submission.status === "published") {
        return jsonResponse(res, 409, { error: "Cette demande a déjà été réglée." });
      }
      return jsonResponse(res, 409, { error: "Cette demande n'est pas actuellement en attente de paiement." });
    }

    const paymentRef = db.collection("payment_transactions").doc(submissionId);
    const existingSnap = await paymentRef.get();
    if (existingSnap.exists) {
      const existing = existingSnap.data() || {};
      if (existing.status === "paid") {
        return jsonResponse(res, 409, { error: "Cette demande a déjà été réglée." });
      }
      if (existing.status === "pending" && existing.sessionId && existing.checkoutUrl) {
        if (existing.paymentMethod !== paymentMethod) {
          return jsonResponse(res, 409, { error: "Un paiement est déjà en cours avec un autre moyen. Terminez-le ou attendez son expiration." });
        }
        try {
          const session = await tranzakRequest("GET", "/checkout-sessions/" + encodeURIComponent(String(existing.sessionId)));
          if (["pending", "processing"].includes(String(session.status)) && typeof session.payment_url === "string") {
            return jsonResponse(res, 200, { checkoutUrl: session.payment_url, reused: true });
          }
          if (session.status === "completed") {
            return jsonResponse(res, 409, { error: "Le paiement est en cours de confirmation. Actualisez votre espace dans quelques instants." });
          }
        } catch {
          return jsonResponse(res, 503, { error: "Impossible de vérifier le paiement existant. Réessayez dans quelques instants." });
        }
      }
      if (existing.status === "creating" && Date.now() - Number(existing.updatedAtMs || 0) < 90000) {
        return jsonResponse(res, 409, { error: "Une création de paiement est déjà en cours." });
      }
    }

    const attempt = existingSnap.exists ? Number(existingSnap.data()?.attempt || 0) + 1 : 1;
    const reference = "SC-" + submissionId + "-" + attempt;
    const idempotencyKey = "sitocarre-" + submissionId + "-" + paymentMethod + "-" + attempt;

    await paymentRef.set({
      submissionId,
      ownerUid: user.uid,
      paymentMethod,
      amount: LISTING_PRICE_USD,
      currency: "USD",
      reference,
      attempt,
      status: "creating",
      updatedAtMs: Date.now(),
      createdAt: existingSnap.exists ? existingSnap.data()?.createdAt || new Date() : new Date(),
    }, { merge: true });

    try {
      const customerName =
        typeof user.name === "string" && user.name.trim()
          ? user.name.trim().slice(0, 255)
          : String(submission.ownerEmail || user.email || "Client").slice(0, 255);

      const session = await tranzakRequest("POST", "/checkout-sessions", {
        amount: LISTING_PRICE_USD,
        currency: "USD",
        payment_method: paymentMethod,
        customer_name: customerName,
        customer_email: String(submission.ownerEmail || user.email || "").slice(0, 200),
        customer_phone: String(submission.ownerPhone || "").slice(0, 20),
        reference,
        description: "Référencement permanent Sitocarré²",
        metadata: {
          source: "sitocarre",
          purchase_type: "site_listing",
          submission_id: submissionId,
          owner_uid: user.uid,
        },
        platform: "sitocarre",
        platform_version: "1",
      }, idempotencyKey);

      if (
        typeof session.session_id !== "string" ||
        typeof session.payment_url !== "string" ||
        !session.payment_url.startsWith("https://")
      ) {
        throw new Error("Tranzak n'a pas retourné de lien de paiement valide.");
      }

      await paymentRef.set({
        sessionId: session.session_id,
        transactionId: String(session.transaction_id || ""),
        checkoutUrl: session.payment_url,
        status: "pending",
        updatedAtMs: Date.now(),
        conversion: session.conversion || null,
      }, { merge: true });

      return jsonResponse(res, 200, { checkoutUrl: session.payment_url, reused: false });
    } catch (error) {
      await paymentRef.set({
        status: "failed",
        error: error instanceof Error ? error.message.slice(0, 240) : "Erreur Tranzak",
        updatedAtMs: Date.now(),
      }, { merge: true });
      throw error;
    }
  } catch (error) {
    const status = Number((error as any)?.statusCode || 500);
    const message = error instanceof Error ? error.message : "Erreur lors de la création du paiement.";
    return jsonResponse(res, status, { error: message });
  }
}
