
// Supabase Edge Function to send emails via Resend with hardened security
/// <reference path="../deno.d.ts" />

const RESEND_API_KEY = Deno.env.get('RESEND_API_KEY')
const TURNSTILE_SECRET_KEY = Deno.env.get('TURNSTILE_SECRET_KEY')
const CONTACT_RECIPIENT_EMAIL =
  Deno.env.get('CONTACT_RECIPIENT_EMAIL') || 'uyarchatech@gmail.com'
const SUPABASE_URL = Deno.env.get('SUPABASE_URL')
const SUPABASE_SERVICE_ROLE_KEY = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')

// Allowed origins for Uyarcha
const ALLOWED_ORIGINS = [
  'https://uyarcha.tech',
  'https://www.uyarcha.tech',
  'https://uyarcha.pages.dev',
  'https://594c4d9a.uyarcha.pages.dev',
  ...(Deno.env.get('CMS_ALLOWED_ORIGINS') || '').split(',').map(origin => origin.trim()).filter(Boolean),
]

// CORS configuration
function getCorsHeaders(req: Request) {
  const origin = req.headers.get('origin') || ''

  const isAllowed =
    ALLOWED_ORIGINS.includes(origin) ||
    /^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(origin) ||
    /^https:\/\/[a-z0-9-]+\.uyarcha\.pages\.dev$/.test(origin)

  return {
    'Access-Control-Allow-Origin': isAllowed
      ? origin
      : 'https://uyarcha.tech',
    'Access-Control-Allow-Headers':
      'authorization, x-client-info, apikey, content-type',
    'Access-Control-Allow-Methods': 'POST, OPTIONS',
    'Vary': 'Origin',
  }
}

// Basic per-IP in-memory rate limiting:
// Maximum 5 requests per 10 minutes
const ipRateLimits = new Map<
  string,
  { count: number; expiresAt: number }
>()

function checkRateLimit(ip: string): boolean {
  const now = Date.now()
  const record = ipRateLimits.get(ip)

  if (!record || record.expiresAt < now) {
    ipRateLimits.set(ip, {
      count: 1,
      expiresAt: now + 10 * 60 * 1000,
    })

    return true
  }

  if (record.count >= 5) {
    return false
  }

  record.count += 1
  return true
}

// Clean up expired rate limit entries periodically
setInterval(() => {
  const now = Date.now()

  for (const [ip, record] of ipRateLimits.entries()) {
    if (record.expiresAt < now) {
      ipRateLimits.delete(ip)
    }
  }
}, 60 * 1000)

// Escape HTML to prevent HTML injection
function escapeHtml(str: string): string {
  return str
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#039;')
}

async function inboxRequest(method: 'POST' | 'PATCH', query: string, data: object) {
  if (!SUPABASE_URL || !SUPABASE_SERVICE_ROLE_KEY) return null
  try {
    const res = await fetch(`${SUPABASE_URL}/rest/v1/contact_messages${query}`, {
      method,
      headers: {
        apikey: SUPABASE_SERVICE_ROLE_KEY,
        Authorization: `Bearer ${SUPABASE_SERVICE_ROLE_KEY}`,
        'Content-Type': 'application/json',
        Prefer: method === 'POST' ? 'return=representation' : 'return=minimal',
      },
      body: JSON.stringify(data),
      signal: AbortSignal.timeout(4000),
    })
    if (!res.ok) console.error('Contact inbox request failed', res.status)
    return res.ok && method === 'POST' ? (await res.json())[0]?.id ?? null : null
  } catch {
    console.error('Contact inbox connection failed')
    return null
  }
}

// Main Edge Function
Deno.serve(async (req: Request) => {
  const corsHeaders = getCorsHeaders(req)
  let savedId: string | null = null
  const accepted = () => new Response(JSON.stringify({ success: true }), {
    headers: { ...corsHeaders, 'Content-Type': 'application/json' },
    status: 200,
  })

  // Handle CORS preflight request
  if (req.method === 'OPTIONS') {
    return new Response('ok', {
      headers: corsHeaders,
    })
  }

  // Only allow POST requests
  if (req.method !== 'POST') {
    return new Response(
      JSON.stringify({
        error: 'Method not allowed',
      }),
      {
        headers: {
          ...corsHeaders,
          'Content-Type': 'application/json',
        },
        status: 405,
      }
    )
  }

  try {
    // 1. Rate limiting check
    const clientIp =
      req.headers.get('cf-connecting-ip') ||
      req.headers.get('x-forwarded-for')?.split(',')[0].trim() ||
      'unknown'

    if (!checkRateLimit(clientIp)) {
      return new Response(
        JSON.stringify({
          error:
            'Too many requests. Please wait a few minutes before trying again.',
        }),
        {
          headers: {
            ...corsHeaders,
            'Content-Type': 'application/json',
          },
          status: 429,
        }
      )
    }

    // Parse contact form data
    const payload = await req.json()

    const {
      name,
      email,
      subject,
      message,
      honeypot,
      turnstileToken,
    } = payload

    // 2. Honeypot spam protection
    if (honeypot && String(honeypot).trim().length > 0) {
      console.warn(`Honeypot triggered from IP: ${clientIp}`)

      return new Response(
        JSON.stringify({ success: true }),
        {
          headers: {
            ...corsHeaders,
            'Content-Type': 'application/json',
          },
          status: 200,
        }
      )
    }

    // 3. Cloudflare Turnstile verification
    // Enabled only when TURNSTILE_SECRET_KEY is configured
    if (TURNSTILE_SECRET_KEY) {
      if (!turnstileToken) {
        return new Response(
          JSON.stringify({
            error: 'Bot verification token missing',
          }),
          {
            headers: {
              ...corsHeaders,
              'Content-Type': 'application/json',
            },
            status: 400,
          }
        )
      }

      const turnstileRes = await fetch(
        'https://challenges.cloudflare.com/turnstile/v0/siteverify',
        {
          method: 'POST',
          headers: {
            'Content-Type':
              'application/x-www-form-urlencoded',
          },
          body: new URLSearchParams({
            secret: TURNSTILE_SECRET_KEY,
            response: turnstileToken,
            remoteip: clientIp,
          }),
        }
      )

      const turnstileData = await turnstileRes.json()

      if (!turnstileData.success) {
        console.error(
          'Turnstile verification failed:',
          turnstileData
        )

        return new Response(
          JSON.stringify({
            error:
              'Anti-bot verification failed. Please try again.',
          }),
          {
            headers: {
              ...corsHeaders,
              'Content-Type': 'application/json',
            },
            status: 400,
          }
        )
      }
    }

    // 4. Validate name
    if (
      !name ||
      typeof name !== 'string' ||
      name.trim().length === 0
    ) {
      return new Response(
        JSON.stringify({
          error: 'Name is required',
        }),
        {
          headers: {
            ...corsHeaders,
            'Content-Type': 'application/json',
          },
          status: 400,
        }
      )
    }

    if (name.length > 100) {
      return new Response(
        JSON.stringify({
          error: 'Name exceeds maximum length of 100 characters',
        }),
        {
          headers: {
            ...corsHeaders,
            'Content-Type': 'application/json',
          },
          status: 400,
        }
      )
    }

    // Validate email
    if (
      !email ||
      typeof email !== 'string' ||
      email.trim().length === 0
    ) {
      return new Response(
        JSON.stringify({
          error: 'Email is required',
        }),
        {
          headers: {
            ...corsHeaders,
            'Content-Type': 'application/json',
          },
          status: 400,
        }
      )
    }

    if (email.length > 255) {
      return new Response(
        JSON.stringify({
          error: 'Email exceeds maximum length of 255 characters',
        }),
        {
          headers: {
            ...corsHeaders,
            'Content-Type': 'application/json',
          },
          status: 400,
        }
      )
    }

    const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/

    if (!emailRegex.test(email)) {
      return new Response(
        JSON.stringify({
          error: 'Invalid email address format',
        }),
        {
          headers: {
            ...corsHeaders,
            'Content-Type': 'application/json',
          },
          status: 400,
        }
      )
    }

    // Validate subject
    if (
      !subject ||
      typeof subject !== 'string' ||
      subject.trim().length === 0
    ) {
      return new Response(
        JSON.stringify({
          error: 'Subject is required',
        }),
        {
          headers: {
            ...corsHeaders,
            'Content-Type': 'application/json',
          },
          status: 400,
        }
      )
    }

    if (subject.length > 200) {
      return new Response(
        JSON.stringify({
          error:
            'Subject exceeds maximum length of 200 characters',
        }),
        {
          headers: {
            ...corsHeaders,
            'Content-Type': 'application/json',
          },
          status: 400,
        }
      )
    }

    // Validate message
    if (
      !message ||
      typeof message !== 'string' ||
      message.trim().length === 0
    ) {
      return new Response(
        JSON.stringify({
          error: 'Message is required',
        }),
        {
          headers: {
            ...corsHeaders,
            'Content-Type': 'application/json',
          },
          status: 400,
        }
      )
    }

    if (message.length > 5000) {
      return new Response(
        JSON.stringify({
          error:
            'Message exceeds maximum length of 5000 characters',
        }),
        {
          headers: {
            ...corsHeaders,
            'Content-Type': 'application/json',
          },
          status: 400,
        }
      )
    }

    savedId = await inboxRequest('POST', '?select=id', {
      name: name.trim(), email: email.trim(), subject: subject.trim(), message: message.trim(),
    })

    // Verify Resend API key
    if (!RESEND_API_KEY) {
      console.error('RESEND_API_KEY is not set')
      if (savedId) {
        await inboxRequest('PATCH', `?id=eq.${savedId}`, { delivery: 'failed' })
        return accepted()
      }

      return new Response(
        JSON.stringify({
          error:
            'Email delivery service is currently not configured',
        }),
        {
          headers: {
            ...corsHeaders,
            'Content-Type': 'application/json',
          },
          status: 500,
        }
      )
    }

    // 5. Sanitize all HTML inputs
    const safeName = escapeHtml(name.trim())
    const safeEmail = escapeHtml(email.trim())
    const safeSubject = escapeHtml(subject.trim())
    const safeMessage = escapeHtml(message.trim())

    // 6. Send email using Resend
    const res = await fetch(
      'https://api.resend.com/emails',
      {
        method: 'POST',

        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${RESEND_API_KEY}`,
        },

        body: JSON.stringify({
          from: 'Uyarcha Contact <onboarding@resend.dev>',

          to: CONTACT_RECIPIENT_EMAIL,

          reply_to: email.trim(),

          subject: `New Contact Message: ${safeSubject}`,

          html: `
            <div style="
              font-family: sans-serif;
              line-height: 1.6;
              color: #333;
              max-width: 600px;
              margin: 0 auto;
              border: 1px solid #eee;
              border-radius: 8px;
              padding: 24px;
            ">

              <h2 style="
                color: #ff6600;
                margin-top: 0;
              ">
                New Contact Inquiry from Uyarcha.tech
              </h2>

              <p>
                <strong>Name:</strong>
                ${safeName}
              </p>

              <p>
                <strong>Email:</strong>
                <a href="mailto:${safeEmail}">
                  ${safeEmail}
                </a>
              </p>

              <p>
                <strong>Subject:</strong>
                ${safeSubject}
              </p>

              <hr style="
                border: none;
                border-top: 1px solid #eee;
                margin: 20px 0;
              " />

              <p>
                <strong>Message:</strong>
              </p>

              <div style="
                background: #f9f9f9;
                padding: 16px;
                border-radius: 6px;
                white-space: pre-wrap;
                font-size: 14px;
              ">${safeMessage}</div>

              <p style="
                font-size: 11px;
                color: #999;
                margin-top: 24px;
              ">
                Sent securely from Uyarcha Edge Function.
              </p>

            </div>
          `,
        }),
      }
    )

    const resData = await res.json()
    if (savedId) await inboxRequest('PATCH', `?id=eq.${savedId}`, { delivery: res.ok ? 'sent' : 'failed' })

    // Handle Resend delivery failure
    if (!res.ok) {
      console.error('Resend delivery failed', res.status)
      if (savedId) return accepted()

      return new Response(
        JSON.stringify({
          error:
            resData.message || 'Failed to dispatch email',
        }),
        {
          headers: {
            ...corsHeaders,
            'Content-Type': 'application/json',
          },
          status: 400,
        }
      )
    }

    return accepted()
  } catch (error: any) {
    if (savedId) {
      await inboxRequest('PATCH', `?id=eq.${savedId}`, { delivery: 'failed' })
      return accepted()
    }
    console.error(
      'Edge function handler error:',
      error.message
    )

    return new Response(
      JSON.stringify({
        error: error.message || 'Internal server error',
      }),
      {
        headers: {
          ...corsHeaders,
          'Content-Type': 'application/json',
        },
        status: 500,
      }
    )
  }
})
