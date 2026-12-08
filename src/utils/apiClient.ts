/**
 * Shared resilient HTTP client for BriefReady API calls.
 * Retries transient network hiccups, HTML proxy responses, and 502/503/504 errors automatically.
 */

export interface JsonRequestOptions {
  method?: 'GET' | 'POST';
  payload?: unknown;
  maxAttempts?: number;
  timeoutMs?: number;
}

export interface JsonPostResult<T = Record<string, unknown>> {
  res: Response;
  data: T;
  isJson: boolean;
}

export async function requestJsonWithRetry<T = Record<string, unknown>>(
  url: string,
  options: JsonRequestOptions = {},
): Promise<JsonPostResult<T>> {
  const method = options.method ?? 'POST';
  const maxAttempts = options.maxAttempts ?? 2;
  const timeoutMs = options.timeoutMs ?? 25_000;
  let lastError: unknown = null;

  for (let attempt = 0; attempt < maxAttempts; attempt++) {
    const controller = new AbortController();
    const timer = window.setTimeout(() => controller.abort(), timeoutMs);

    try {
      const init: RequestInit =
        method === 'GET'
          ? {
              method: 'GET',
              credentials: 'same-origin',
              headers: { Accept: 'application/json' },
              signal: controller.signal,
            }
          : {
              method: 'POST',
              credentials: 'same-origin',
              headers: {
                'Content-Type': 'application/json',
                Accept: 'application/json',
              },
              body: JSON.stringify(options.payload ?? {}),
              signal: controller.signal,
            };

      const res = await fetch(url, init);
      window.clearTimeout(timer);

      const rawText = await res.text();
      let data: T = {} as T;
      let isJson = false;

      if (rawText.trim().length > 0) {
        try {
          data = JSON.parse(rawText) as T;
          isJson = true;
        } catch {
          isJson = false;
        }
      }

      const isTransientGateway =
        res.status === 502 || res.status === 503 || res.status === 504 || (!res.ok && !isJson);

      if (isTransientGateway && attempt < maxAttempts - 1) {
        await new Promise((resolve) => window.setTimeout(resolve, 450 * (attempt + 1)));
        continue;
      }

      return { res, data, isJson };
    } catch (err) {
      window.clearTimeout(timer);
      lastError = err;
      if (attempt < maxAttempts - 1) {
        await new Promise((resolve) => window.setTimeout(resolve, 450 * (attempt + 1)));
        continue;
      }
    }
  }

  throw lastError ?? new Error('Could not reach the server');
}

export async function postJsonWithRetry<T = Record<string, unknown>>(
  url: string,
  payload: unknown,
  options: Omit<JsonRequestOptions, 'method' | 'payload'> = {},
): Promise<JsonPostResult<T>> {
  return requestJsonWithRetry<T>(url, {
    ...options,
    method: 'POST',
    payload,
  });
}
