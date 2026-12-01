import type { IncomingHttpHeaders } from 'node:http';

export function isLocalRequest(headers: IncomingHttpHeaders, port: number, requireOrigin = false): boolean {
  const isLoopback = (host: string): boolean => ['127.0.0.1', 'localhost', '[::1]'].includes(host);
  if (!headers.host || headers['sec-fetch-site'] === 'cross-site') return false;
  try {
    if (!isLoopback(new URL(`http://${headers.host}`).hostname)) return false;
    if (!headers.origin) return !requireOrigin;
    const origin = new URL(headers.origin);
    return origin.origin === headers.origin && ['http:', 'https:'].includes(origin.protocol)
      && isLoopback(origin.hostname) && ['4200', String(port)].includes(origin.port);
  } catch { return false; }
}

export function isAppRequest(headers: IncomingHttpHeaders, port: number, requireOrigin = false, hostedOrigin?: string): boolean {
  if (!hostedOrigin) return isLocalRequest(headers, port, requireOrigin);
  // Host is skipped: the frontend project proxies /api, so Host is the backend domain while Origin is the app.
  if (headers['sec-fetch-site'] === 'cross-site') return false;
  return headers.origin === hostedOrigin || (!requireOrigin && headers.origin === undefined);
}
