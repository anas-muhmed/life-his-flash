let activeStaff;
export const setApiStaff = staff => { activeStaff=staff; };

export class RequestError extends Error {
  constructor(status, body, requestId) {
    super(body?.message || 'The server did not accept the request.');
    this.status = status;
    this.code = body?.code;
    this.requestId = requestId;
  }
}

export async function api(path, { body, method = body === undefined ? 'GET' : 'POST', key, signal } = {}) {
  const staff=activeStaff;
  const response = await fetch('/api/v1' + path, {
    method, signal: signal ?? AbortSignal.timeout(10000), credentials: 'same-origin',
    headers: {
      ...(body === undefined ? {} : {'content-type':'application/json'}),
      ...(key ? {'idempotency-key':key} : {}),
      ...(staff ? {'x-his-staff-context':[...(staff.tenantId?[staff.tenantId]:[]),staff.facilityId,staff.id].map(encodeURIComponent).join('/')} : {}),
    },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const result = response.status === 204 ? undefined : await response.json().catch(() => undefined);
  if (!response.ok) {
    if (staff && staff===activeStaff && ['SIGN_IN_REQUIRED','SESSION_CHANGED'].includes(result?.code)) {
      window.dispatchEvent(new Event('his-session-invalid'));
    }
    throw new RequestError(response.status, result, response.headers.get('x-request-id'));
  }
  return result;
}
