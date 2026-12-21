import Stripe from 'stripe';

export default async function handler(req, res) {
  if (req.method !== 'GET') {
    res.setHeader('Allow', 'GET');
    return res.status(405).json({ error: 'Method not allowed' });
  }

  const secretKey = (process.env.STRIPE_SECRET_KEY || '').trim();
  if (!secretKey) {
    return res.status(503).json({ configured: false, error: 'Stripe no está configurado.' });
  }

  const sessionId = typeof req.query?.session_id === 'string' ? req.query.session_id.trim() : '';
  if (!sessionId || !sessionId.startsWith('cs_')) {
    return res.status(400).json({ error: 'Identificador de sesión de Stripe inválido.' });
  }

  try {
    const stripe = new Stripe(secretKey);
    const session = await stripe.checkout.sessions.retrieve(sessionId);

    return res.status(200).json({
      paid: session.payment_status === 'paid',
      paymentStatus: session.payment_status,
      amountTotal: typeof session.amount_total === 'number' ? session.amount_total / 100 : 0,
      currency: session.currency || 'eur',
      orderIds: (session.metadata?.order_ids || '').split(',').filter(Boolean),
      customerEmail: session.customer_details?.email || session.customer_email || ''
    });
  } catch (error) {
    console.error('[Stripe Verify] Error:', error.message);
    return res.status(500).json({ error: 'No se pudo verificar el estado del pago.' });
  }
}
