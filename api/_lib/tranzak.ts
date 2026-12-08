import { cert, getApps, initializeApp, type App } from "firebase-admin/app";
import { getAuth } from "firebase-admin/auth";
import { getFirestore, FieldValue } from "firebase-admin/firestore";

const DATABASE_ID = process.env.FIREBASE_DATABASE_ID || "ai-studio-zackhub-5a714107-c25e-497f-bd24-e2d91cf78a2f";
const API_BASE = (process.env.TRANZAK_API_BASE || "https://api.tranzak.co/api/gateway/v1").replace(/\/+$/, "");
let firebaseApp: App | undefined;

export function getFirebaseServices() {
  if (!firebaseApp) {
    const raw = process.env.FIREBASE_SERVICE_ACCOUNT_JSON;
    if (!raw) throw new Error("FIREBASE_SERVICE_ACCOUNT_JSON is not configured.");
    let serviceAccount: Record<string, unknown>;
    try {
      serviceAccount = JSON.parse(raw) as Record<string, unknown>;
    } catch {
      throw new Error("FIREBASE_SERVICE_ACCOUNT_JSON is not valid JSON.");
    }
    firebaseApp =
      getApps().find((candidate) => candidate.name === "[DEFAULT]") ||
      initializeApp({
        credential: cert(serviceAccount as Parameters<typeof cert>[0]),
        projectId: String(serviceAccount.project_id || ""),
      });
  }
  return {
    auth: getAuth(firebaseApp),
    db: getFirestore(firebaseApp, DATABASE_ID),
  };
}

export async function verifyFirebaseUser(req: any): Promise<any> {
  const header = String(req.headers.authorization || "");
  const match = header.match(/^Bearer\s+(.+)$/i);
  if (!match) {
    const error = new Error("Connexion requise.");
    (error as any).statusCode = 401;
    throw error;
  }
  const { auth } = getFirebaseServices();
  let decoded: any;
  try {
    decoded = await auth.verifyIdToken(match[1], true);
  } catch {
    const error = new Error("Session expirée. Reconnectez-vous.");
    (error as any).statusCode = 401;
    throw error;
  }
  if (decoded.email_verified !== true || !decoded.uid) {
    const error = new Error("Une adresse e-mail vérifiée est nécessaire.");
    (error as any).statusCode = 403;
    throw error;
  }
  return decoded;
}

export function requireTranzakKey(): string {
  const key = (process.env.TRANZAK_API_KEY || "").trim();
  if (!key) {
    const error = new Error("Le paiement en ligne n'est pas encore configuré.");
    (error as any).statusCode = 503;
    throw error;
  }
  return key;
}

export async function tranzakRequest(
  method: "GET" | "POST",
  endpoint: string,
  body?: Record<string, unknown>
): Promise<Record<string, any>> {
  let response: Response;
  try {
    response = await fetch(API_BASE + endpoint, {
      method,
      headers: {
        "X-Api-Key": requireTranzakKey(),
        Accept: "application/json",
        "Content-Type": "application/json",
      },
      ...(body ? { body: JSON.stringify(body) } : {}),
      signal: AbortSignal.timeout(20000),
    });
  } catch {
    throw new Error("Impossible de joindre Tranzak pour le moment.");
  }

  let data: Record<string, any>;
  try {
    data = (await response.json()) as Record<string, any>;
  } catch {
    throw new Error("Réponse Tranzak invalide.");
  }
  if (!response.ok || data.success === false) {
    const error = new Error(
      typeof data.message === "string"
        ? data.message.slice(0, 240)
        : "Tranzak a refusé la demande (HTTP " + response.status + ")."
    );
    (error as any).statusCode = response.status;
    throw error;
  }

  // POST /payments returns fields at the root; GET endpoints wrap them in data.
  if (method === "GET" && data.data && typeof data.data === "object") {
    return data.data as Record<string, any>;
  }
  return data;
}

export function jsonResponse(res: any, status: number, payload: Record<string, unknown>) {
  res.status(status).setHeader("Cache-Control", "no-store").json(payload);
}

export { FieldValue };
