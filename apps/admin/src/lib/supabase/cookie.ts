/**
 * The admin's own session cookie name. Browsers share cookies across ports on one host, so on
 * localhost the store (:3000) and the admin (:3001) would otherwise read each other's sessions: the
 * admin would see a shopper signed in to the store. In production they're on different subdomains,
 * and a separate name keeps them apart there too.
 */
export const ADMIN_AUTH_COOKIE = "sb-admin-auth-token";
