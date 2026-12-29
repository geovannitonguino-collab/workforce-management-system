import common from './common';
import errors from './errors';
import auth from './auth';
import shell from './shell';

const groups = [common, errors, auth, shell] as const;

type Group = (typeof groups)[number];
type Keys<G> = G extends { en: Record<infer K, string> } ? K : never;
export type MessageKey = Keys<Group>;
export type Dictionary = Record<MessageKey, string>;

const merge = (lang: 'en' | 'es') => Object.assign({}, ...groups.map(g => g[lang])) as Dictionary;

export const messages: Record<'en' | 'es', Dictionary> = { en: merge('en'), es: merge('es') };
