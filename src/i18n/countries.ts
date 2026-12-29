import { getLang } from '@/i18n';
import { AMERICAS } from '@/lib/countries';

/** Spanish names for the countries in lib/countries. The stored value is always the English name. */
const ES: Record<string, string> = {
  'Canada': 'Canadá', 'United States': 'Estados Unidos', 'Mexico': 'México', 'Belize': 'Belice', 'Costa Rica': 'Costa Rica',
  'El Salvador': 'El Salvador', 'Guatemala': 'Guatemala', 'Honduras': 'Honduras', 'Nicaragua': 'Nicaragua', 'Panama': 'Panamá',
  'Antigua and Barbuda': 'Antigua y Barbuda', 'Bahamas': 'Bahamas', 'Barbados': 'Barbados', 'Cuba': 'Cuba', 'Dominica': 'Dominica',
  'Dominican Republic': 'República Dominicana', 'Grenada': 'Granada', 'Haiti': 'Haití', 'Jamaica': 'Jamaica', 'Puerto Rico': 'Puerto Rico',
  'Saint Kitts and Nevis': 'San Cristóbal y Nieves', 'Saint Lucia': 'Santa Lucía', 'Saint Vincent and the Grenadines': 'San Vicente y las Granadinas',
  'Trinidad and Tobago': 'Trinidad y Tobago', 'Argentina': 'Argentina', 'Bolivia': 'Bolivia', 'Brazil': 'Brasil', 'Chile': 'Chile',
  'Colombia': 'Colombia', 'Ecuador': 'Ecuador', 'Guyana': 'Guyana', 'Paraguay': 'Paraguay', 'Peru': 'Perú', 'Suriname': 'Surinam',
  'Uruguay': 'Uruguay', 'Venezuela': 'Venezuela',
};

const fold = (s: string) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').trim().toLowerCase();

/** Name to show for a stored country (unknown values are shown as they are). */
export const countryDisplay = (stored: string) => (getLang() === 'es' ? ES[stored] ?? stored : stored);

/** Value to store for what the person typed: the English name when it is a known country in either language. */
export function countryToStored(typed: string): string {
  const f = fold(typed);
  const hit = AMERICAS.find(c => fold(c.name) === f || fold(ES[c.name] ?? '') === f);
  return hit ? hit.name : typed.trim();
}

export const countryOptions = () => AMERICAS.map(c => countryDisplay(c.name));

/** Spanish name check for tests and the dictionary test. */
export const COUNTRY_NAMES_ES = ES;
