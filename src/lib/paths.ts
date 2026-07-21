export const SITE_BASE = '/beonyeok-ttukttak-portfolio/';
export const withBase = (path: string): string => {
  const clean = path.replace(/^\/+/, '');
  return `${SITE_BASE}${clean}`.replace(/\/{2,}/g, '/');
};
