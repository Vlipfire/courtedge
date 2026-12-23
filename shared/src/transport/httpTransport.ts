/**
 * Platform-agnostic HTTP used by the ESPN clients. Browsers, tests and the PWA use fetch;
 * the Android app installs a native transport that adds the signed-in ESPN session.
 */
export interface HttpRequest {
  url: string;
  method?: 'GET' | 'POST';
  headers?: Record<string, string>;
  body?: string;
}

export interface HttpResponse {
  status: number;
  body: string;
}

export interface HttpTransport {
  /** True when this platform can offer ESPN sign-in for private leagues. */
  readonly supportsEspnLogin: boolean;
  request(req: HttpRequest): Promise<HttpResponse>;
}

export const fetchTransport: HttpTransport = {
  supportsEspnLogin: false,
  async request({ url, method = 'GET', headers }) {
    if (method !== 'GET') throw new Error('Changes to ESPN need the Android app.');
    const res = await fetch(url, { method, headers, mode: 'cors', credentials: 'omit' });
    return { status: res.status, body: await res.text() };
  },
};

let current: HttpTransport = fetchTransport;

export function getHttpTransport(): HttpTransport {
  return current;
}

export function setHttpTransport(transport: HttpTransport): void {
  current = transport;
}
