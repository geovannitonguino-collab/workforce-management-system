/// <reference types="node" />
/**
 * Which card provider is active, for the app's payment button. Paddle wins when both are configured.
 * Returns only public values: Paddle's client-side token and environment are designed to live in the browser.
 */
import { json, readPaddleConfig } from './_paddle.js';
import { readConfig as readStripeConfig } from './_stripe.js';

export function GET(): Response {
  const p = readPaddleConfig();
  if (p) return json(200, { provider: 'paddle', paddle: { clientToken: p.clientToken, environment: p.environment, yearly: p.yearly !== null } });
  if (readStripeConfig()) return json(200, { provider: 'stripe' });
  return json(200, { provider: null });
}
