/**
 * One group of texts in both languages. TypeScript refuses a group where Spanish and English do not have
 * exactly the same keys, and a test checks it again at run time.
 */
export function define<K extends string>(en: Record<K, string>, es: Record<K, string>) {
  return { en, es };
}
