import { createHmac, timingSafeEqual } from "node:crypto";
import { FieldValue, getFirebaseServices, jsonResponse, tranzakRequest } from "../_lib/tranzak";
import { failFinanceIntent, finishFinanceEvent, recordFinanceEvent, recordFinanceSuccess } from "../_lib/finance";

export const config = { api: { bodyParser: false } };

async function readRawBody(req: any): Promise<Buffer> {
  const chunks: Buffer[] = [];
  for await (const chunk of req) chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk));
  return Buffer.concat(chunks);
}

function validSignature(rawBody: Buffer, signature: string, secret: string): boolean {
  if (!/^[a-f0-9]{64}$/i.test(signature)) return false;
  const expected = createHmac("sha256", secret).update(rawBody).digest("hex");
  const provided = Buffer.from(signature, "hex");
  const expectedBuffer = Buffer.from(expected, "hex");
  return provided.length === expectedBuffer.length && timingSafeEqual(provided, expectedBuffer);
}

export default async function handler(req: any, res: any) {
  if (req.method !== "POST") {
    res.setHeader("Allow", "POST");
    return jsonResponse(res, 405, { error: "Méthode non autorisée." });
  }

  const secret = (process.env.TRANZAK_WEBHOOK_SECRET || "").trim();
  if (!secret) return jsonResponse(res, 503, { error: "Webhook non configuré." });

  let rawBody: Buffer;
  try {
    rawBody = await readRawBody(req);
  } catch {
    return jsonResponse(res, 400, { error: "Corps de webhook invalide." });
  }

  const signature = String(req.headers["x-tranzak-signature"] || "");
  if (!validSignature(rawBody, signature, secret)) {
    return jsonResponse(res, 403, { error: "Signature invalide." });
  }

  let payload: Record<string, any>;
  try {
    payload = JSON.parse(rawBody.toString("utf8")) as Record<string, any>;
  } catch {
    return jsonResponse(res, 400, { error: "JSON de webhook invalide." });
  }

  const eventName = String(payload.event || req.headers["x-tranzak-event"] || "");
  const reference = String(payload.data?.reference || "");
  const transactionId = String(payload.data?.transaction_id || "");
  if (!reference || !transactionId) {
    return jsonResponse(res, 200, { received: true, ignored: "missing_payment_identity" });
  }

  try {
    const financeEventId = await recordFinanceEvent({
      eventId: transactionId + ":" + eventName,
      eventType: eventName || "unknown",
      reference,
      transactionId,
      paymentMethod: String(payload.data?.payment_method || ""),
    });
    const { db } = getFirebaseServices();
    let paymentQuery = await db.collection("payment_transactions")
      .where("transactionId", "==", transactionId).limit(1).get();

    if (paymentQuery.empty) {
      paymentQuery = await db.collection("payment_transactions")
        .where("reference", "==", reference).limit(1).get();
    }
    if (paymentQuery.empty) {
      if (financeEventId) await finishFinanceEvent(financeEventId, "ignored");
      return jsonResponse(res, 200, { received: true, ignored: "unknown_payment" });
    }

    const paymentDoc = paymentQuery.docs[0];
    const payment = paymentDoc.data();

    if (["paid", "paid_manual_review", "paid_submission_missing"].includes(String(payment.status))) {
      await finishFinanceEvent(financeEventId, "processed");
      return jsonResponse(res, 200, { received: true, state: "already_processed" });
    }
    if (String(payment.reference) !== reference) {
      await finishFinanceEvent(financeEventId, "failed");
      await paymentDoc.ref.set({ status: "reference_mismatch", updatedAt: FieldValue.serverTimestamp() }, { merge: true });
      return jsonResponse(res, 200, { received: true, state: "manual_review" });
    }

    if (eventName === "payment.failed") {
      await failFinanceIntent(reference);
      await finishFinanceEvent(financeEventId, "processed");
      await paymentDoc.ref.set({
        status: "failed",
        providerStatus: "failed",
        updatedAt: FieldValue.serverTimestamp(),
      }, { merge: true });
      return jsonResponse(res, 200, { received: true, state: "failed" });
    }
    if (eventName !== "payment.success") {
      if (financeEventId) await finishFinanceEvent(financeEventId, "ignored");
      return jsonResponse(res, 200, { received: true, ignored: "unsupported_event" });
    }

    // The webhook is a notification only: re-read the authoritative payment object.
    const paymentData = await tranzakRequest("GET", "/payments/" + encodeURIComponent(transactionId));
    if (paymentData.status !== "completed") {
      await finishFinanceEvent(financeEventId, "ignored");
      return jsonResponse(res, 200, { received: true, state: "not_completed" });
    }
    if (
      String(paymentData.transaction_id) !== transactionId ||
      String(paymentData.reference) !== reference ||
      String(paymentData.payment_method || "") !== String(payment.paymentMethod)
    ) {
      await finishFinanceEvent(financeEventId, "failed");
      await paymentDoc.ref.set({ status: "provider_identity_mismatch", updatedAt: FieldValue.serverTimestamp() }, { merge: true });
      return jsonResponse(res, 200, { received: true, state: "manual_review" });
    }

    const conversion = paymentData.metadata?.tranzak_conversion || paymentData.conversion || null;
    const originalAmount = conversion ? Number(conversion.original_amount) : Number(paymentData.amount);
    const originalCurrency = conversion
      ? String(conversion.original_currency || "").toUpperCase()
      : String(paymentData.currency || "").toUpperCase();

    if (
      !Number.isFinite(originalAmount) ||
      Math.abs(originalAmount - Number(payment.amount || 0)) >= 0.01 ||
      originalCurrency !== "USD"
    ) {
      await finishFinanceEvent(financeEventId, "failed");
      await paymentDoc.ref.set({
        status: "amount_mismatch",
        verifiedStatus: String(paymentData.status),
        verifiedAmount: String(paymentData.amount || ""),
        verifiedCurrency: String(paymentData.currency || ""),
        updatedAt: FieldValue.serverTimestamp(),
      }, { merge: true });
      return jsonResponse(res, 200, { received: true, state: "manual_review" });
    }

    await recordFinanceSuccess({
      reference,
      transactionId,
      amountMinor: Math.round(originalAmount * 100),
      currency: "USD",
      paymentMethod: String(payment.paymentMethod),
      providerAmount: String(paymentData.amount || ""),
      providerCurrency: String(paymentData.currency || ""),
      conversion,
    });
    if (financeEventId) await finishFinanceEvent(financeEventId, "processed");

    const submissionRef = db.collection("site_submissions").doc(String(payment.submissionId));
    await db.runTransaction(async (transaction) => {
      const freshPayment = await transaction.get(paymentDoc.ref);
      const freshSubmission = await transaction.get(submissionRef);

      if (["paid", "paid_manual_review", "paid_submission_missing"].includes(String(freshPayment.data()?.status))) return;

      const submissionStatus = freshSubmission.exists
        ? String(freshSubmission.data()?.status || "")
        : "missing";
      const canVerify = submissionStatus === "payment_due" || submissionStatus === "payment_submitted";
      const finalPaymentStatus = !freshSubmission.exists
        ? "paid_submission_missing"
        : (!canVerify && submissionStatus !== "payment_verified" && submissionStatus !== "published")
          ? "paid_manual_review"
          : "paid";

      transaction.set(paymentDoc.ref, {
        status: finalPaymentStatus,
        ...(finalPaymentStatus === "paid_manual_review" ? { submissionStatus } : {}),
        transactionId,
        providerStatus: String(paymentData.status),
        verifiedAt: FieldValue.serverTimestamp(),
        paidAt: FieldValue.serverTimestamp(),
        updatedAt: FieldValue.serverTimestamp(),
      }, { merge: true });

      if (canVerify) {
        transaction.update(submissionRef, {
          status: "payment_verified",
          paymentReference: transactionId,
          updatedAt: FieldValue.serverTimestamp(),
        });
      }
    });

    return jsonResponse(res, 200, { received: true, state: "verified" });
  } catch {
    return jsonResponse(res, 503, { error: "Impossible de vérifier le paiement pour le moment." });
  }
}
