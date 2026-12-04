/**
 * Where things live, and the facts the privacy policy needs.
 *
 * - www.tabooki.xyz: this site (docs/DEPLOY.md). tabooki.xyz redirects here.
 * - app.tabooki.xyz: the app. Set PUBLIC_APP_URL at build time to point elsewhere
 *   (www/.env.development points it at https://localhost).
 */
export const SITE_URL = 'https://www.tabooki.xyz';
export const APP_URL = (import.meta.env.PUBLIC_APP_URL as string | undefined)?.replace(/\/$/, '') || 'https://app.tabooki.xyz';

/**
 * The privacy policy's blanks. Until they're filled in, the page shows the placeholder in
 * brackets ("[nombre]"), so a missing fact is visible rather than invented. Fill them in
 * before giving the policy's address to Google, Apple or Google Play.
 */
export const legal = {
  /** Who runs Tabooki: a person's or a company's name. */
  controllerName: '',
  /** A postal address for that person or company. */
  controllerAddress: '',
  /** Who hosts the server and the database, and where. */
  hostingProvider: '',
  /** How many days server logs are kept. */
  logRetentionDays: 0,
  /** The address for anything about personal data. A placeholder until the mailbox exists. */
  email: 'privacidad@tabooki.xyz',
  /** When the policy last changed: shown at the top of the page. */
  updated: new Date('2026-12-04'),
};
