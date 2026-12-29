// Email delivery: Cloudflare Email Sending (REST) is the primary provider,
// using EMAIL_FROM (Clef Digital Training <admin@clefdigitaltraining.com>)
// with the CLOUDFLARE_EMAIL_API_TOKEN + CLOUDFLARE_ACCOUNT_ID secrets.
// Resend is preserved as the fallback, sending from EMAIL_FROM_FALLBACK
// (the previous verified sender) when Cloudflare is not configured or fails.

export function cloudflareEmailConfigured(env) {
  return Boolean(env?.CLOUDFLARE_EMAIL_API_TOKEN && env?.CLOUDFLARE_ACCOUNT_ID);
}

export function emailConfigured(env) {
  return Boolean(env?.EMAIL_FROM && (cloudflareEmailConfigured(env) || env?.RESEND_API_KEY));
}

function parseFrom(value, nameOverride) {
  const raw = String(value || '').trim();
  const match = raw.match(/^(.*?)\s*<([^<>\s]+@[^<>\s]+)>$/);
  if (match) return { address: match[2], name: nameOverride || match[1].replace(/^"|"$/g, '').trim() || undefined };
  return { address: raw, name: nameOverride || undefined };
}

async function sendViaCloudflare(env, message, fetchImpl) {
  const from = parseFrom(env.EMAIL_FROM, message.fromName);
  const recipients = Array.isArray(message.to) ? message.to : [message.to];
  const body = {
    to: recipients.length === 1 ? recipients[0] : recipients,
    from: from.name ? from : from.address,
    subject: message.subject,
  };
  if (message.html) body.html = message.html;
  if (message.text) body.text = message.text;
  const headers = { ...(message.headers || {}) };
  if (message.replyTo) headers['Reply-To'] = message.replyTo;
  if (Object.keys(headers).length) body.headers = headers;
  const response = await fetchImpl(
    `https://api.cloudflare.com/client/v4/accounts/${encodeURIComponent(env.CLOUDFLARE_ACCOUNT_ID)}/email/sending/send`,
    {
      method: 'POST',
      headers: {
        authorization: `Bearer ${env.CLOUDFLARE_EMAIL_API_TOKEN}`,
        'content-type': 'application/json',
      },
      body: JSON.stringify(body),
    },
  );
  const payload = await response.json().catch(() => null);
  if (!response.ok || payload?.success === false) {
    const detail = payload?.errors?.map((error) => error.message).filter(Boolean).join('; ');
    throw new Error(`Cloudflare email failed (${response.status})${detail ? `: ${detail}` : ''}`);
  }
  return { id: payload?.result?.message_id || null, provider: 'cloudflare', result: payload?.result || null };
}

async function sendViaResend(env, message, fetchImpl) {
  if (!env.RESEND_API_KEY) throw new Error('Email is not configured');
  const fallbackFrom = env.EMAIL_FROM_FALLBACK || env.EMAIL_FROM;
  const from = message.fromName
    ? `${message.fromName} <${parseFrom(fallbackFrom).address}>`
    : fallbackFrom;
  const body = { from, to: message.to, subject: message.subject };
  if (message.html) body.html = message.html;
  if (message.text) body.text = message.text;
  if (message.replyTo) body.reply_to = message.replyTo;
  if (message.headers && Object.keys(message.headers).length) body.headers = message.headers;
  const headers = {
    authorization: `Bearer ${env.RESEND_API_KEY}`,
    'content-type': 'application/json',
  };
  if (message.idempotencyKey) headers['Idempotency-Key'] = message.idempotencyKey;
  const response = await fetchImpl('https://api.resend.com/emails', {
    method: 'POST',
    headers,
    body: JSON.stringify(body),
  });
  if (!response.ok) {
    const detail = await response.text().catch(() => '');
    throw new Error(`Resend email failed (${response.status})${detail ? `: ${detail.slice(0, 300)}` : ''}`);
  }
  const payload = await response.json().catch(() => null);
  return { id: payload?.id || null, provider: 'resend', result: payload };
}

export async function sendEmail(env, message) {
  const fetchImpl = message.fetchImpl || fetch;
  if (cloudflareEmailConfigured(env)) {
    try {
      return await sendViaCloudflare(env, message, fetchImpl);
    } catch (error) {
      if (!env.RESEND_API_KEY) throw error;
      console.error('Cloudflare email failed; falling back to Resend', error?.message || error);
    }
  }
  return sendViaResend(env, message, fetchImpl);
}
