import { auth } from './firebase';

const SUPABASE_URL =
  import.meta.env.VITE_SUPABASE_URL || 'https://dkiuxebqmeiczmqvuakj.supabase.co';
const SUPABASE_PUBLIC_KEY = import.meta.env.VITE_SUPABASE_ANON_KEY || '';

export type SitePaymentMethod = 'moncash' | 'natcash' | 'card';

export interface SitePaymentResult {
  payment_intent_id: string;
  transaction_id: string;
  status: 'pending' | 'processing';
  amount: number;
  currency: 'USD' | 'HTG';
  payment_method: SitePaymentMethod;
  provider: 'tranzak';
  payment_url?: string;
  card?: {
    client_secret: string;
    publishable_key: string;
    payment_intent_id: string;
  };
}

export async function createSitePublicationPayment(
  targetId: string,
  paymentMethod: SitePaymentMethod,
  customerName: string,
  customerPhone: string
): Promise<SitePaymentResult> {
  const user = auth.currentUser;
  if (!user || !user.emailVerified) {
    throw new Error('Connectez-vous avec une adresse e-mail vérifiée pour payer.');
  }
  if (!SUPABASE_PUBLIC_KEY) {
    throw new Error('Configuration publique Supabase manquante pour les paiements.');
  }

  const token = await user.getIdToken();
  const response = await fetch(`${SUPABASE_URL}/functions/v1/create-payment`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${token}`,
      apikey: SUPABASE_PUBLIC_KEY,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      payment_method: paymentMethod,
      customer_name: customerName.trim().slice(0, 100),
      customer_phone: customerPhone.trim(),
      target_id: targetId,
      idempotency_key: `sitepub-${targetId}-${paymentMethod}-${crypto.randomUUID()}`,
    }),
  });

  const payload = await response.json().catch(() => ({}));
  if (!response.ok) {
    throw new Error(
      typeof payload.error === 'string'
        ? payload.error
        : 'Tranzak ne peut pas préparer ce paiement pour le moment.'
    );
  }

  if (
    typeof payload.payment_intent_id !== 'string' ||
    typeof payload.transaction_id !== 'string'
  ) {
    throw new Error('La réponse de Tranzak est incomplète. Aucun paiement ne doit être relancé automatiquement.');
  }

  if (paymentMethod === 'card') {
    if (
      !payload.card ||
      typeof payload.card.client_secret !== 'string' ||
      typeof payload.card.publishable_key !== 'string' ||
      typeof payload.card.payment_intent_id !== 'string'
    ) {
      throw new Error('Tranzak n’a pas retourné les informations nécessaires au formulaire sécurisé.');
    }
  } else if (typeof payload.payment_url !== 'string') {
    throw new Error('Tranzak n’a pas retourné le lien de paiement.');
  }

  return payload as SitePaymentResult;
}
