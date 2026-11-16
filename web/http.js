export class RequestError extends Error {
  constructor(status, body, requestId) {
    super(body?.message || 'The server did not accept the request.');
    this.status = status;
    this.code = body?.code;
    this.requestId = requestId;
  }
}

export async function api(path, { body, method = body === undefined ? 'GET' : 'POST', key, signal } = {}) {
  const response = await fetch('/api/v1' + path, {
    method, signal: signal ?? AbortSignal.timeout(10000), credentials: 'same-origin',
    headers: {
      ...(body === undefined ? {} : {'content-type':'application/json'}),
      ...(key ? {'idempotency-key':key} : {}),
    },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const result = response.status === 204 ? undefined : await response.json().catch(() => undefined);
  if (!response.ok) throw new RequestError(response.status, result, response.headers.get('x-request-id'));
  return result;
}
