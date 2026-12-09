import { jsonResponse } from "../_lib/tranzak";

export const config = { api: { bodyParser: false } };

const SUPABASE_WEBHOOK_URL =
  "https://dkiuxebqmeiczmqvuakj.supabase.co/functions/v1/tranzak-webhook";
const MAX_BODY_BYTES = 256_000;

async function readRawBody(req: any): Promise<Buffer> {
  const chunks: Buffer[] = [];
  let total = 0;

  for await (const chunk of req) {
    const part = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
    total += part.length;
    if (total > MAX_BODY_BYTES) {
      const error = new Error("Webhook payload too large.");
      (error as any).statusCode = 413;
      throw error;
    }
    chunks.push(part);
  }

  return Buffer.concat(chunks, total);
}

export default async function handler(req: any, res: any) {
  if (req.method !== "POST") {
    res.setHeader("Allow", "POST");
    return res.status(405).json({ error: "Method not allowed." });
  }

  let rawBody: Buffer;
  try {
    rawBody = await readRawBody(req);
  } catch (error) {
    const status = Number((error as any)?.statusCode || 400);
    return res.status(status).json({ error: "Invalid webhook body." });
  }

  if (rawBody.length === 0) {
    return res.status(400).json({ error: "Empty webhook body." });
  }

  // Forward the exact raw bytes and Tranzak signature headers. Supabase
  // verifies the HMAC itself; this relay never parses or alters the payload.
  const headers = new Headers({
    "Content-Type": String(req.headers["content-type"] || "application/json"),
    "X-Tranzak-Signature": String(req.headers["x-tranzak-signature"] || ""),
  });

  for (const name of ["x-tranzak-event", "x-tranzak-timestamp"]) {
    const value = req.headers[name];
    if (typeof value === "string" && value.length > 0) {
      headers.set(name, value);
    }
  }

  try {
    const upstream = await fetch(SUPABASE_WEBHOOK_URL, {
      method: "POST",
      headers,
      body: rawBody,
      redirect: "manual",
      signal: AbortSignal.timeout(20_000),
    });

    const responseBody = await upstream.text();
    res.statusCode = upstream.status;
    res.setHeader(
      "Content-Type",
      upstream.headers.get("content-type") || "application/json"
    );
    res.setHeader("Cache-Control", "no-store");
    return res.send(responseBody);
  } catch {
    // A 5xx response asks Tranzak to retry the delivery.
    return res.status(503).json({ error: "Webhook relay temporarily unavailable." });
  }
}
