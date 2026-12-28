import type {APIRoute} from 'astro';

import works from '../data/public-works.json';
import {withBase} from '../lib/paths';

const origin = 'https://ghfkddl4818.github.io';

export const GET: APIRoute = () => {
  const routes = ['/', '/translation/', '/work/', ...works.map(({slug}) => `/work/${slug}/`)];
  const urls = routes.map((route) => `  <url><loc>${new URL(withBase(route), origin).href}</loc></url>`).join('\n');
  return new Response(`<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${urls}\n</urlset>\n`, {
    headers: {'Content-Type': 'application/xml; charset=utf-8'},
  });
};
