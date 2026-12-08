import { getFirebaseServices, jsonResponse, tranzakRequest, verifyFirebaseUser } from "../_lib/tranzak";
import { createFinanceIntent, updateFinanceIntent } from "../_lib/finance";

const LISTING_PRICE_USD = 5;
const ALLOWED_METHODS = new Set(["moncash", "natcash"]);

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
      return jsonResponse(res, 400, { error: "Pour cette première étape, seuls MonCash et NatCash sont activés. Le paiement par carte sera ajouté avec son widget sécurisé." });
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
    const existing = existingSnap.exists ? existingSnap.data() || {} : {};

    if (existing.status === "paid" || existing.status === "paid_manual_review") {
      return jsonResponse(res, 409, { error: "Cette demande a déjà été réglée ou nécessite une vérification administrative." });
    }

    if (existing.status === "pending" && existing.transactionId && existing.checkoutUrl) {
      if (existing.paymentMethod !== paymentMethod) {
        return jsonResponse(res, 409, { error: "Un paiement est déjà en cours avec un autre moyen. Terminez-le avant d'en démarrer un autre." });
      }
      try {
        const previous = await tranzakRequest("GET", "/payments/" + encodeURIComponent(String(existing.transactionId)));
        if (["pending", "processing"].includes(String(previous.status))) {
          return jsonResponse(res, 200, { checkoutUrl: existing.checkoutUrl, reused: true });
        }
        if (previous.status === "completed") {
          return jsonResponse(res, 409, { error: "Le paiement est confirmé. Actualisez votre espace dans quelques instants." });
        }
      } catch {
        return jsonResponse(res, 503, { error: "Impossible de vérifier le paiement existant. Réessayez dans quelques instants." });
      }
    }

    if (existing.status === "creating") {
      const age = Date.now() - Number(existing.updatedAtMs || 0);
      if (age < 120000) {
        return jsonResponse(res, 409, { error: "Une création de paiement est déjà en cours. Patientez deux minutes avant de réessayer." });
      }
      if (existing.reference) {
        try {
          const previous = await tranzakRequest("GET", "/payments/reference/" + encodeURIComponent(String(existing.reference)));
          await paymentRef.set({
            transactionId: String(previous.transaction_id || ""),
            providerStatus: String(previous.status || ""),
            status: previous.status === "failed" ? "failed" : "pending",
            checkoutUrl: typeof previous.payment_url === "string" ? previous.payment_url : "",
            updatedAtMs: Date.now(),
          }, { merge: true });
          if (previous.status !== "failed") {
            return jsonResponse(res, 409, {
              error: "Un paiement précédent a été retrouvé chez Tranzak. Aucun nouveau paiement n'a été créé. Actualisez votre espace ou contactez le support si le lien n'est plus disponible.",
            });
          }
        } catch (lookupError) {
          if (Number((lookupError as any)?.statusCode) !== 404) {
            return jsonResponse(res, 503, { error: "Impossible de vérifier la tentative précédente. Aucun nouveau paiement n'a été créé pour éviter un doublon." });
          }
        }
      }
    }

    const attempt = Number(existing.attempt || 0) + 1;
    const reference = "SC-" + submissionId + "-" + attempt;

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
      createdAt: existing.createdAt || new Date(),
    }, { merge: true });

    let financeIntentId = "";
    try {
      financeIntentId = await createFinanceIntent({ firebaseUid: user.uid, submissionId, attempt, paymentMethod, reference });
      await paymentRef.set({ financeIntentId }, { merge: true });
      const customerName =
        typeof user.name === "string" && user.name.trim()
          ? user.name.trim().slice(0, 255)
          : String(submission.ownerEmail || user.email || "Client").slice(0, 255);

      const payment = await tranzakRequest("POST", "/payments", {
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
      });

      if (
        typeof payment.transaction_id !== "string" ||
        typeof payment.payment_url !== "string" ||
        !payment.payment_url.startsWith("https://")
      ) {
        throw new Error("Tranzak n'a pas retourné de lien de paiement valide.");
      }

      await updateFinanceIntent(financeIntentId, {
        status: "pending",
        provider_reference: reference,
        metadata: { payment_method: paymentMethod, attempt, tranzak_transaction_id: payment.transaction_id },
      });

      await paymentRef.set({
        transactionId: payment.transaction_id,
        checkoutUrl: payment.payment_url,
        status: "pending",
        providerStatus: String(payment.status || "processing"),
        actualAmount: String(payment.amount || ""),
        actualCurrency: String(payment.currency || ""),
        conversion: payment.conversion || null,
        updatedAtMs: Date.now(),
      }, { merge: true });

      return jsonResponse(res, 200, { checkoutUrl: payment.payment_url, reused: false });
    } catch (error) {
      if (financeIntentId) {
        try { await updateFinanceIntent(financeIntentId, { status: "failed" }); } catch { /* Keep the original payment error. */ }
      }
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
