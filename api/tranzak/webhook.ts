import { createHmac, timingSafeEqual } from "node:crypto";
import { FieldValue, getFirebaseServices, jsonResponse, tranzakRequest } from "../_lib/tranzak";

export const config = { api: { bodyParser: false } };

async function readRawBody(req: any): Promise<Buffer> {
  const chunks: Buffer[] = [];
  for await (const chunk of req) chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk));
  return Buffer.concat(chunks);
}

function validSignature(rawBody: Buffer, signature: string, secret: string): boolean {
  if (!signature) return false;
  const expected = createHmac("sha256", secret).update(rawBody).digest("hex");
  const provided = Buffer.from(signature, "hex");
  const expectedBuffer = Buffer.from(expected, "hex");
  return provided.length === expectedBuffer.length && timingSafeEqual(provided, expectedBuffer);
}

function amountsMatch(session: Record<string, any>, expectedAmount: number): boolean {
  if (session.conversion && typeof session.conversion === "object") {
    return Math.abs(Number(session.conversion.original_amount) - expectedAmount) < 0.01 &&
      String(session.conversion.original_currency || "").toUpperCase() === "USD";
  }
  return Math.abs(Number(session.amount) - expectedAmount) < 0.01 &&
    String(session.currency || "").toUpperCase() === "USD";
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
    return jsonResponse(res, 401, { error: "Signature invalide." });
  }

  let payload: Record<string, any>;
  try {
    payload = JSON.parse(rawBody.toString("utf8")) as Record<string, any>;
  } catch {
    return jsonResponse(res, 400, { error: "JSON de webhook invalide." });
  }

  const timestamp = Number(payload.timestamp || 0);
  if (!timestamp || Math.abs(Date.now() / 1000 - timestamp) > 86400) {
    return jsonResponse(res, 401, { error: "Webhook expiré ou horodatage absent." });
  }

  const reference = String(payload.data?.reference || "");
  if (!reference) return jsonResponse(res, 200, { received: true, ignored: "missing_reference" });

  try {
    const { db } = getFirebaseServices();
    const matches = await db.collection("payment_transactions").where("reference", "==", reference).limit(1).get();
    if (matches.empty) return jsonResponse(res, 200, { received: true, ignored: "unknown_reference" });

    const paymentDoc = matches.docs[0];
    const payment = paymentDoc.data();
    if (payment.status === "paid") return jsonResponse(res, 200, { received: true, state: "already_paid" });
    if (!payment.sessionId) return jsonResponse(res, 503, { error: "Session de paiement introuvable." });

    // A signed webhook is only a notification: the current session is re-read from Tranzak.
    const session = await tranzakRequest("GET", "/checkout-sessions/" + encodeURIComponent(String(payment.sessionId)));
    if (session.status !== "completed") return jsonResponse(res, 200, { received: true, state: "not_completed" });
    if (session.reference && String(session.reference) !== String(payment.reference)) {
      await paymentDoc.ref.set({ status: "reference_mismatch", updatedAt: FieldValue.serverTimestamp() }, { merge: true });
      return jsonResponse(res, 200, { received: true, state: "manual_review" });
    }
    if (session.payment_method && String(session.payment_method) !== String(payment.paymentMethod)) {
      await paymentDoc.ref.set({ status: "method_mismatch", updatedAt: FieldValue.serverTimestamp() }, { merge: true });
      return jsonResponse(res, 200, { received: true, state: "manual_review" });
    }

    if (!amountsMatch(session, Number(payment.amount || 0))) {
      await paymentDoc.ref.set({
        status: "amount_mismatch",
        verifiedSessionStatus: String(session.status),
        verifiedAmount: Number(session.amount || 0),
        verifiedCurrency: String(session.currency || ""),
        updatedAt: FieldValue.serverTimestamp(),
      }, { merge: true });
      return jsonResponse(res, 200, { received: true, state: "manual_review" });
    }

    const submissionRef = db.collection("site_submissions").doc(String(payment.submissionId));
    await db.runTransaction(async (transaction) => {
      const freshPayment = await transaction.get(paymentDoc.ref);
      const freshSubmission = await transaction.get(submissionRef);
      if (freshPayment.data()?.status === "paid") return;

      if (!freshSubmission.exists) {
        transaction.set(paymentDoc.ref, {
          status: "paid_submission_missing",
          transactionId: String(session.transaction_id || payment.transactionId || ""),
          updatedAt: FieldValue.serverTimestamp(),
        }, { merge: true });
        return;
      }

      const submissionStatus = String(freshSubmission.data()?.status || "");
      transaction.set(paymentDoc.ref, {
        status: "paid",
        transactionId: String(session.transaction_id || payment.transactionId || ""),
        verifiedSessionStatus: String(session.status),
        paidAt: FieldValue.serverTimestamp(),
        updatedAt: FieldValue.serverTimestamp(),
      }, { merge: true });

      if (submissionStatus === "payment_due" || submissionStatus === "payment_submitted") {
        transaction.update(submissionRef, {
          status: "payment_verified",
          paymentReference: String(session.transaction_id || payment.reference),
          updatedAt: FieldValue.serverTimestamp(),
        });
      } else if (submissionStatus !== "payment_verified" && submissionStatus !== "published") {
        transaction.set(paymentDoc.ref, {
          status: "paid_manual_review",
          submissionStatus,
          updatedAt: FieldValue.serverTimestamp(),
        }, { merge: true });
      }
    });

    return jsonResponse(res, 200, { received: true, state: "verified" });
  } catch {
    return jsonResponse(res, 503, { error: "Impossible de vérifier le paiement pour le moment." });
  }
}
