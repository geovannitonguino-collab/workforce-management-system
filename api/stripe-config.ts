/// <reference types="node" />
/** Tells the app whether card payments are configured. Never returns any key or price. */
import { json, readConfig } from './_stripe.js';

export function GET(): Response {
  return json(200, { enabled: readConfig() !== null });
}
