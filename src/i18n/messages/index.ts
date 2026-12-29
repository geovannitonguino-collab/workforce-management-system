import common from './common';
import errors from './errors';
import auth from './auth';
import shell from './shell';
import labels from './labels';
import employee from './employee';
import admin from './admin';
import contract from './contract';
import payroll from './payroll';
import bell from './bell';
import billing from './billing';
import mfa from './mfa';
import provider from './provider';
import shifts from './shifts';

const groups = [common, errors, auth, shell, labels, employee, admin, contract, payroll, bell, billing, mfa, provider, shifts] as const;

type Group = (typeof groups)[number];
type Keys<G> = G extends { en: Record<infer K, string> } ? K : never;
export type MessageKey = Keys<Group>;
export type Dictionary = Record<MessageKey, string>;

const merge = (lang: 'en' | 'es') => Object.assign({}, ...groups.map(g => g[lang])) as Dictionary;

export const messages: Record<'en' | 'es', Dictionary> = { en: merge('en'), es: merge('es') };
