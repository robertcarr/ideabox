export const ADMIN_PATH = '/admin';

/** Whether the page is the admin area (/admin and its tabs). */
export function isAdminPath(path: string = window.location.pathname): boolean {
  return path === ADMIN_PATH || path.startsWith(`${ADMIN_PATH}/`);
}
