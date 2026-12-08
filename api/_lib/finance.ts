import { createClient, type SupabaseClient } from "@supabase/supabase-js";

let financeClient: SupabaseClient | undefined;

function getFinanceClient(): SupabaseClient {
  if (financeClient) return financeClient;
  const url = (process.env.SUPABASE_URL || "").trim();
  const key = (process.env.SUPABASE_SECRET_KEY || process.env.SUPABASE_SERVICE_ROLE_KEY || "").trim();
  if (!url || !key) throw new Error("Supabase Finance is not configured on this server.");
  financeClient = createClient(url, key, {
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
  });
  return financeClient;
}

export async function createFinanceIntent(input: {
  firebaseUid: string;
  submissionId: string;
  attempt: number;
  paymentMethod: string;
  reference: string;
}): Promise<string> {
  const { data, error } = await getFinanceClient()
    .from("payment_intents")
    .upsert({
      firebase_uid: input.firebaseUid,
      purpose: "site_publication",
      target_id: input.submissionId,
      amount_minor: 500,
      currency: "USD",
      status: "processing",
      provider_code: "tranzak",
      provider_reference: input.reference,
      idempotency_key: `sitocarre:publication:${input.submissionId}:${input.attempt}`,
      description: "Référencement permanent Sitocarré²",
      metadata: { payment_method: input.paymentMethod, attempt: input.attempt },
    }, { onConflict: "idempotency_key" })
    .select("id")
    .single();

  if (error || !data?.id) throw new Error("Impossible de créer l'intention de paiement dans Supabase Finance.");
  return String(data.id);
}

export async function updateFinanceIntent(intentId: string, values: Record<string, unknown>): Promise<void> {
  const { error } = await getFinanceClient()
    .from("payment_intents")
    .update({ ...values, updated_at: new Date().toISOString() })
    .eq("id", intentId);
  if (error) throw new Error("Impossible de mettre à jour l'intention de paiement dans Supabase Finance.");
}

export async function recordFinanceEvent(input: {
  eventId: string;
  eventType: string;
  reference: string;
  transactionId: string;
  paymentMethod?: string;
}): Promise<string> {
  const client = getFinanceClient();
  const { data: intent, error: lookupError } = await client
    .from("payment_intents")
    .select("id")
    .eq("provider_code", "tranzak")
    .eq("provider_reference", input.reference)
    .maybeSingle();
  if (lookupError) throw new Error("Impossible de retrouver le paiement dans Supabase Finance.");

  const { error } = await client
    .from("payment_events")
    .upsert({
      provider_code: "tranzak",
      provider_event_id: input.eventId.slice(0, 220),
      payment_intent_id: intent?.id || null,
      event_type: input.eventType.slice(0, 100) || "unknown",
      signature_verified: true,
      processing_status: "received",
      sanitized_payload: {
        event: input.eventType.slice(0, 100),
        reference: input.reference.slice(0, 160),
        transaction_id: input.transactionId.slice(0, 160),
        ...(input.paymentMethod ? { payment_method: input.paymentMethod.slice(0, 40) } : {}),
      },
    }, { onConflict: "provider_code,provider_event_id", ignoreDuplicates: true });

  if (error) throw new Error("Impossible d'enregistrer l'événement Tranzak dans Supabase Finance.");
  return input.eventId.slice(0, 220);
}

export async function finishFinanceEvent(eventId: string, status: "processed" | "ignored" | "failed"): Promise<void> {
  const { error } = await getFinanceClient()
    .from("payment_events")
    .update({ processing_status: status, processed_at: new Date().toISOString() })
    .eq("provider_code", "tranzak")
    .eq("provider_event_id", eventId);
  if (error) throw new Error("Impossible de finaliser l'événement de paiement dans Supabase Finance.");
}

export async function failFinanceIntent(reference: string): Promise<void> {
  const { error } = await getFinanceClient()
    .from("payment_intents")
    .update({ status: "failed", updated_at: new Date().toISOString() })
    .eq("provider_code", "tranzak")
    .eq("provider_reference", reference);
  if (error) throw new Error("Impossible de marquer le paiement comme échoué dans Supabase Finance.");
}

export async function recordFinanceSuccess(input: {
  reference: string;
  transactionId: string;
  amountMinor: number;
  currency: "USD" | "HTG";
  paymentMethod: string;
  providerAmount: string;
  providerCurrency: string;
  conversion: unknown;
}): Promise<void> {
  const client = getFinanceClient();
  const { data: intent, error: lookupError } = await client
    .from("payment_intents")
    .select("id")
    .eq("provider_code", "tranzak")
    .eq("provider_reference", input.reference)
    .single();
  if (lookupError || !intent?.id) throw new Error("Intention de paiement introuvable dans Supabase Finance.");

  const { error: transactionError } = await client
    .from("payment_transactions")
    .upsert({
      payment_intent_id: intent.id,
      provider_code: "tranzak",
      provider_transaction_id: input.transactionId,
      transaction_type: "charge",
      status: "succeeded",
      amount_minor: input.amountMinor,
      currency: input.currency,
      fee_minor: 0,
      metadata: {
        reference: input.reference,
        payment_method: input.paymentMethod,
        provider_amount: input.providerAmount,
        provider_currency: input.providerCurrency,
        conversion: input.conversion,
      },
    }, { onConflict: "provider_code,provider_transaction_id" });
  if (transactionError) throw new Error("Impossible d'enregistrer la transaction confirmée dans Supabase Finance.");

  const idempotencyKey = `tranzak:publication:${input.transactionId}`;
  const { data: journal, error: journalError } = await client
    .from("ledger_journals")
    .upsert({
      source_type: "payment_intent",
      source_id: String(intent.id),
      idempotency_key: idempotencyKey,
      status: "draft",
      description: "Paiement Tranzak — référencement permanent Sitocarré²",
    }, { onConflict: "idempotency_key" })
    .select("id")
    .single();
  if (journalError || !journal?.id) throw new Error("Impossible de créer l'écriture comptable du paiement.");

  const { error: entriesError } = await client
    .from("ledger_entries")
    .upsert([
      {
        journal_id: journal.id,
        account_code: "ASSET_PROVIDER_CLEARING_USD",
        entry_side: "debit",
        amount_minor: input.amountMinor,
        currency: input.currency,
        memo: "Montant reçu via Tranzak, en attente de versement",
      },
      {
        journal_id: journal.id,
        account_code: "REVENUE_PUBLICATION_USD",
        entry_side: "credit",
        amount_minor: input.amountMinor,
        currency: input.currency,
        memo: "Référencement permanent",
      },
    ], { onConflict: "journal_id,account_code,entry_side" });
  if (entriesError) throw new Error("Impossible d'enregistrer les lignes comptables du paiement.");

  const { error: postError } = await client
    .from("ledger_journals")
    .update({ status: "posted", posted_at: new Date().toISOString() })
    .eq("id", journal.id);
  if (postError) throw new Error("Impossible de valider l'écriture comptable du paiement.");

  const { error: intentError } = await client
    .from("payment_intents")
    .update({ status: "succeeded", confirmed_at: new Date().toISOString(), updated_at: new Date().toISOString() })
    .eq("id", intent.id);
  if (intentError) throw new Error("Impossible de confirmer l'intention dans Supabase Finance.");
}
