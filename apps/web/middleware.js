// Vercel Routing Middleware: proxies /api to the API project named by the BACKEND_DOMAIN env var.
export const config = { matcher: '/api/:path*' };

export default async function middleware(request) {
  const backend = process.env.BACKEND_DOMAIN;
  if (!backend) return new Response('BACKEND_DOMAIN is not set', { status: 500 });
  const url = new URL(request.url);
  const target = new URL(url.pathname + url.search, backend.startsWith('http') ? backend : `https://${backend}`);
  const hasBody = !['GET', 'HEAD'].includes(request.method);
  return fetch(target, {
    method: request.method,
    headers: request.headers,
    body: hasBody ? request.body : undefined,
    duplex: hasBody ? 'half' : undefined,
    redirect: 'manual',
  });
}
