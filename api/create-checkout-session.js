import { readFileSync } from 'node:fs';
import Stripe from 'stripe';

const products = JSON.parse(
  readFileSync(new URL('../src/product-data.json', import.meta.url), 'utf-8')
);
const productMap = new Map(products.map((p) => [p.id, p]));

function getOrigin(req) {
  const proto = req.headers['x-forwarded-proto'] || 'https';
  const host = req.headers['x-forwarded-host'] || req.headers.host;
  if (host) return `${proto}://${host}`;
  return 'https://targetsticker.us.ci';
}

export default async function handler(req, res) {
  if (req.method !== 'POST') {
    res.setHeader('Allow', 'POST');
    return res.status(405).json({ error: 'Method not allowed' });
  }

  const secretKey = (process.env.STRIPE_SECRET_KEY || '').trim();
  if (!secretKey) {
    return res.status(503).json({
      configured: false,
      error: 'Stripe aún no tiene configurada la variable STRIPE_SECRET_KEY en Vercel.'
    });
  }

  try {
    const body = typeof req.body === 'string' ? JSON.parse(req.body || '{}') : (req.body || {});
    const rawItems = Array.isArray(body.items) ? body.items : [];
    const customerEmail = typeof body.email === 'string' ? body.email.trim().toLowerCase() : undefined;
    const orderIds = Array.isArray(body.orderIds) ? body.orderIds.slice(0, 20).join(',') : '';
    const userId = typeof body.userId === 'string' ? body.userId : '';

    const lineItems = [];
    for (const entry of rawItems) {
      const product = productMap.get(entry?.productId);
      const quantity = Math.max(1, Math.min(50, Math.floor(Number(entry?.quantity) || 1)));
      if (!product) continue;

      lineItems.push({
        price_data: {
          currency: 'eur',
          product_data: {
            name: product.name,
            description: product.category
          },
          unit_amount: Math.round(Number(product.price) * 100)
        },
        quantity
      });
    }

    if (!lineItems.length) {
      return res.status(400).json({ error: 'No hay productos válidos en la cesta para pagar.' });
    }

    const origin = getOrigin(req);
    const stripe = new Stripe(secretKey);

    const session = await stripe.checkout.sessions.create({
      mode: 'payment',
      line_items: lineItems,
      customer_email: customerEmail || undefined,
      shipping_address_collection: {
        allowed_countries: ['ES', 'PT', 'FR', 'IT', 'DE', 'GB', 'US', 'MX', 'AR', 'CO', 'CL']
      },
      metadata: {
        user_id: userId,
        order_ids: orderIds
      },
      success_url: `${origin}/?checkout=success&session_id={CHECKOUT_SESSION_ID}`,
      cancel_url: `${origin}/?checkout=cancelled`
    });

    return res.status(200).json({
      configured: true,
      sessionId: session.id,
      url: session.url
    });
  } catch (error) {
    console.error('[Stripe Checkout] Error:', error.message);
    return res.status(500).json({
      configured: true,
      error: error.message || 'No se pudo iniciar el pago con Stripe.'
    });
  }
}
