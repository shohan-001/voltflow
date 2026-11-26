import { EmailContent } from './emailTemplates';

export interface ResendSendParams {
  apiKey?: string;
  from: string;
  to: string;
  content: EmailContent;
  fetchFn?: typeof fetch;
  timeoutMs?: number;
}

export interface ResendSendResult {
  success: boolean;
  status?: number;
  permanent?: boolean;
  errorCode?: string;
  errorDetail?: string;
}

/**
 * Sends a single rendered email via the Resend HTTP API.
 * Never logs recipient addresses, subjects, or API keys.
 */
export async function sendViaResend(params: ResendSendParams): Promise<ResendSendResult> {
  if (!params.apiKey) {
    return { success: false, permanent: true, errorCode: 'MISSING_API_KEY' };
  }

  const fetchImpl = params.fetchFn ?? globalThis.fetch;
  const timeoutMs = params.timeoutMs ?? 10000;

  try {
    const response = await fetchImpl('https://api.resend.com/emails', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${params.apiKey}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        from: params.from,
        to: [params.to],
        subject: params.content.subject,
        text: params.content.text,
        html: params.content.html,
        ...(params.content.headers ? { headers: params.content.headers } : {}),
      }),
      signal: AbortSignal.timeout(timeoutMs),
    });

    if (response.ok) {
      return { success: true, status: response.status };
    }

    const status = response.status;
    let errorDetail: string | undefined;
    try {
      const bodyText = await response.text();
      const parsed = JSON.parse(bodyText);
      if (typeof parsed?.message === 'string') {
        errorDetail = parsed.message.slice(0, 160);
      }
    } catch {
      // Ignore unparseable upstream error body
    }
    // 4xx errors other than 429 are permanent client errors (e.g. invalid sender, domain not verified)
    const permanent = status >= 400 && status < 500 && status !== 429;
    return { success: false, status, permanent, errorCode: `HTTP_${status}`, errorDetail };
  } catch (err: any) {
    const isTimeout = err?.name === 'TimeoutError' || err?.message?.includes('timeout');
    return {
      success: false,
      permanent: false,
      errorCode: isTimeout ? 'TIMEOUT' : 'NETWORK_ERROR',
    };
  }
}
