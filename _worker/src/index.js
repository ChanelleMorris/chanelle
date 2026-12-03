// Receives the contact form on chanelle.au and emails it to Chanelle through Resend.
// The browser checks the form too, but anyone can bypass a browser, so every check is repeated here.

const ALLOWED_ORIGINS = ['https://chanelle.au', 'https://www.chanelle.au'];
const ENQUIRY_TYPES = ['Speaking', 'MC & event hosting', 'Brand partnership', 'Something else'];
const MAX_BODY_BYTES = 10_000;
const MAX_WORDS = 250;   // the form on the site counts the same way

const CONTROL_CHARS = /[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g;
const EMAIL = /^[^\s@<>,;"]+@[^\s@<>,;"]+\.[^\s@<>,;"]{2,}$/;

function corsHeaders(origin) {
  return {
    'Access-Control-Allow-Origin': origin,
    'Access-Control-Allow-Methods': 'POST, OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type, Accept',
    'Access-Control-Max-Age': '86400',
    Vary: 'Origin',
  };
}

function reply(body, status, origin) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json', ...(origin ? corsHeaders(origin) : { Vary: 'Origin' }) },
  });
}

function clean(value, max) {
  return typeof value === 'string' ? value.replace(CONTROL_CHARS, '').trim().slice(0, max) : '';
}

// Names and addresses end up in the subject line, so they stay on one line.
function oneLine(value, max) {
  return clean(value, max).replace(/\s+/g, ' ');
}

function esc(value) {
  return value.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}

function validate(body) {
  const data = {
    name: oneLine(body.name, 100),
    email: oneLine(body.email, 254),
    enquiry: ENQUIRY_TYPES.includes(body.enquiry) ? body.enquiry : 'Something else',
    message: clean(body.message, 2000),
  };
  if (data.name.length < 2) return { error: 'Please enter your name.' };
  if (!EMAIL.test(data.email)) return { error: 'Please enter a valid email address.' };
  if (data.message.length < 10) return { error: 'Please write a message of at least 10 characters.' };
  if (data.message.split(/\s+/).filter(Boolean).length > MAX_WORDS) return { error: `Please keep your message to ${MAX_WORDS} words.` };
  return { data };
}

function buildEmail({ name, email, enquiry, message }) {
  const first = name.split(' ')[0];
  const subject = `${enquiry} enquiry from ${name}`;
  const text = [
    `New ${enquiry.toLowerCase()} enquiry from chanelle.au`,
    '',
    `Name: ${name}`,
    `Email: ${email}`,
    `About: ${enquiry}`,
    '',
    message,
    '',
    `Reply to this email to answer ${first} directly.`,
  ].join('\n');

  const row = (label, value) =>
    `<tr><td style="padding:6px 16px 6px 0;color:#666;vertical-align:top;white-space:nowrap">${label}</td><td style="padding:6px 0;color:#111">${value}</td></tr>`;
  const html = `<!doctype html><html lang="en"><body style="margin:0;padding:24px;background:#f6f4f1;font-family:Helvetica,Arial,sans-serif;font-size:16px;line-height:1.5">
<div style="max-width:560px;margin:0 auto;background:#fff;border-radius:16px;padding:28px">
<p style="margin:0 0 4px;color:#666;font-size:14px">New enquiry from chanelle.au</p>
<h1 style="margin:0 0 20px;font-size:24px;line-height:1.25;color:#111">${esc(subject)}</h1>
<table role="presentation" cellpadding="0" cellspacing="0" style="border-collapse:collapse;margin-bottom:20px">
${row('Name', esc(name))}
${row('Email', `<a href="mailto:${esc(email)}" style="color:#111">${esc(email)}</a>`)}
${row('About', esc(enquiry))}
</table>
<div style="background:#f6f4f1;border-radius:12px;padding:16px 18px;color:#111">${esc(message).replace(/\n/g, '<br>')}</div>
<p style="margin:20px 0 0;color:#666;font-size:14px">Reply to this email to answer ${esc(first)} directly.</p>
</div></body></html>`;

  return { subject, text, html };
}

async function handlePost(request, env, origin) {
  const length = Number(request.headers.get('Content-Length') || 0);
  if (length > MAX_BODY_BYTES) return reply({ error: 'Message too long.' }, 413, origin);

  let body;
  try {
    const raw = await request.text();
    if (raw.length > MAX_BODY_BYTES) return reply({ error: 'Message too long.' }, 413, origin);
    body = JSON.parse(raw);
  } catch {
    return reply({ error: 'Invalid request.' }, 400, origin);
  }
  if (!body || typeof body !== 'object') return reply({ error: 'Invalid request.' }, 400, origin);

  // Spam trap: bots fill in the hidden field. Look like it worked, send nothing.
  if (body.website) return reply({ ok: true }, 200, origin);

  const { data, error } = validate(body);
  if (error) return reply({ error }, 400, origin);

  if (!env.RESEND_API_KEY) {
    console.error('RESEND_API_KEY is not set');
    return reply({ error: 'The form is not set up yet.' }, 500, origin);
  }

  const { subject, text, html } = buildEmail(data);
  const sent = await fetch('https://api.resend.com/emails', {
    method: 'POST',
    headers: { Authorization: `Bearer ${env.RESEND_API_KEY}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({
      from: env.FROM_EMAIL,
      to: [env.TO_EMAIL],
      reply_to: data.email,
      subject,
      text,
      html,
    }),
  });

  if (!sent.ok) {
    console.error('Resend refused the email', sent.status, await sent.text());
    return reply({ error: 'Could not send the message.' }, 502, origin);
  }
  return reply({ ok: true }, 200, origin);
}

export default {
  async fetch(request, env) {
    const origin = request.headers.get('Origin') || '';
    const allowed = ALLOWED_ORIGINS.includes(origin);

    if (request.method === 'OPTIONS') {
      return allowed ? new Response(null, { status: 204, headers: corsHeaders(origin) }) : new Response(null, { status: 403 });
    }
    if (request.method !== 'POST') return reply({ error: 'Not found.' }, 404, allowed ? origin : '');
    if (!allowed) return reply({ error: 'Forbidden.' }, 403, '');

    return handlePost(request, env, origin);
  },
};
