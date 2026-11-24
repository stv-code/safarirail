import { createRateLimiter, type RateLimiter } from './rate-limit'
import { ticketClasses } from '../src/config/business'
import countries from '../src/data/countries.json'
import { FIRST_REVIEW_TRAVEL_YEAR, REVIEW_TRAVELLER_TYPES, REVIEW_EMAIL_MAX_LENGTH, REVIEW_TRAVEL_MONTHS, REVIEW_MAX_LENGTH, REVIEW_NAME_MAX_LENGTH } from '../src/config/reviews'

type Env = Record<string, string | undefined>
export type ReviewRequest = {
  method?: string
  headers: Record<string, string | string[] | undefined>
  socket?: { remoteAddress?: string }
  body?: unknown
}
export type ReviewResponse = {
  statusCode?: number
  setHeader(name: string, value: string): void
  end(body?: string): void
}
export type ApiResponse = { message?: string; errors?: string[] }

function storage(env: Env, path: string, init?: RequestInit) {
  const key = env.SUPABASE_SERVICE_ROLE_KEY
  if (!key || !env.SUPABASE_URL) throw new Error('Review storage unavailable')
  return fetch(env.SUPABASE_URL.replace(/\/$/, '') + '/rest/v1/' + path, {
    ...init,
    headers: { apikey: key, Authorization: 'Bearer ' + key, 'Content-Type': 'application/json', ...init?.headers },
  })
}

function json(body: unknown, status = 200) {
  return Response.json(body, { status, headers: { 'Cache-Control': 'no-store' } })
}

export async function handleReviews(method: string, readBody: () => Promise<unknown>, env: Env, limiter: RateLimiter, ip: string) {
  try {
    if (method === 'GET') {
      const query = new URLSearchParams({
        select: 'name,rating,route,country,travel_month,travel_year,travel_class,traveller_type,review_text,created_at,verified_booking',
        status: 'eq.approved', order: 'created_at.desc,id.desc', limit: '24',
      })
      const response = await storage(env, 'reviews?' + query)
      if (!response.ok) throw new Error('Listing failed')
      const rows = await response.json() as Array<{
        name: string; rating: number; route: string; country: string | null; travel_month: string | null; travel_year: number | null
        travel_class: string | null; traveller_type: string | null; review_text: string; created_at: string; verified_booking: boolean
      }>
      return json({ reviews: rows.map(row => ({
        name: row.name, rating: row.rating, route: row.route, country: row.country || '',
        travelMonth: row.travel_month || '', travelYear: row.travel_year ?? null, travelClass: row.travel_class || '', travellerType: row.traveller_type || '',
        reviewText: row.review_text, createdAt: row.created_at, verifiedBooking: row.verified_booking === true,
        verifiedTraveller: row.verified_booking === true,
      })) })
    }
    if (method !== 'POST') return new Response(null, { status: 405, headers: { Allow: 'GET, POST' } })
    if ((await limiter.check(ip)).limited) return json({ message: 'Please wait a minute before trying again.' }, 429)
    let body
    try { body = await readBody() } catch { return json({ message: 'Invalid submission.' }, 400) }
    if (!body || typeof body !== 'object') return json({ message: 'Invalid submission.' }, 400)
    const { name, rating, reviewText, website } = body as Record<string, unknown>
    const { country, travelMonth, travelYear, travelClass, travellerType, bookingEmail } = body as Record<string, unknown>
    if (!countries.some(entry => entry.name === country)) {
      return json({ message: 'Choose a country from the list.' }, 400)
    }
    if (!REVIEW_TRAVEL_MONTHS.some(month => month === travelMonth)) {
      return json({ message: 'Choose a travel month from the list.' }, 400)
    }
    if (typeof travelYear !== 'number' || !Number.isInteger(travelYear) || travelYear < FIRST_REVIEW_TRAVEL_YEAR || travelYear > new Date().getUTCFullYear()) {
      return json({ message: 'Choose a travel year from the list.' }, 400)
    }
    if (!ticketClasses.some(({ label }) => label === travelClass)) {
      return json({ message: 'Choose a class from the list.' }, 400)
    }
    if (!REVIEW_TRAVELLER_TYPES.some(type => type === travellerType)) {
      return json({ message: 'Choose a traveller type from the list.' }, 400)
    }
    if (typeof bookingEmail !== 'string') return json({ message: 'Enter a valid booking email.' }, 400)
    const email = bookingEmail.trim()
    if (email.length > REVIEW_EMAIL_MAX_LENGTH || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      return json({ message: 'Enter a valid booking email.' }, 400)
    }
    const displayName = typeof name === 'string' ? name.trim() : ''
    const comment = typeof reviewText === 'string' ? reviewText.trim() : ''
    if (!displayName || displayName.length > REVIEW_NAME_MAX_LENGTH || !comment || comment.length > REVIEW_MAX_LENGTH ||
        typeof rating !== 'number' || !Number.isInteger(rating) || rating < 1 || rating > 5 || website ||
        /(https?:\/\/|www\.|<a\s|casino|viagra|crypto\s+airdrop)/i.test(displayName + ' ' + comment)) {
      return json({ message: 'Enter a display name, a rating from 1 to 5 and a comment without links or spam.' }, 400)
    }
    const response = await storage(env, 'reviews', { method: 'POST', headers: { Prefer: 'return=minimal' },
      body: JSON.stringify({ name: displayName, rating, review_text: comment, status: 'pending',
        country, travel_month: travelMonth, travel_year: travelYear, travel_class: travelClass, traveller_type: travellerType, booking_email: email }),
    })
    if (!response.ok) throw new Error('Submission failed')
    return json({ message: 'Thank you for your review, it would appear shortly' }, 201)
  } catch {
    return json({ message: 'Reviews are temporarily unavailable. Please try again later.' }, 503)
  }
}

export function submissionLimiter(env: Env) {
  return createRateLimiter(env, { namespace: 'reviews:submit', windowMs: 60_000, maxRequests: 3 })
}

export async function moderateReview(payload: { id?: unknown; status?: unknown }, env: Env = process.env) {
  const { id, status } = payload
  if (typeof id !== 'string' || !/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i.test(id) || (status !== 'approved' && status !== 'rejected' && status !== 'pending')) {
    return { ok: false as const, errors: ['A review ID and a pending, approved or rejected status are required.'] }
  }
  const response = await storage(env, 'reviews?select=id&id=eq.' + id, {
    method: 'PATCH', headers: { Prefer: 'return=representation' }, body: JSON.stringify({ status }),
  })
  if (!response.ok) throw new Error('Moderation failed')
  if (!(await response.json()).length) return { ok: false as const, errors: ['Review not found.'] }
  return { ok: true as const, value: { id, status } }
}
