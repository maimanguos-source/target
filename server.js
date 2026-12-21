import 'dotenv/config';
import express from 'express';
import createCheckoutSession from './api/create-checkout-session.js';
import verifyCheckout from './api/verify-checkout.js';

const app = express();
const port = Number(process.env.PORT) || 3001;

app.use(express.json());
app.post('/api/create-checkout-session', (req, res) => createCheckoutSession(req, res));
app.get('/api/verify-checkout', (req, res) => verifyCheckout(req, res));

app.listen(port, () => {
  console.log(`API de Stripe Checkout disponible en http://localhost:${port}`);
});
