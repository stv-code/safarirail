import { afterEach, describe, expect, it, vi } from 'vitest'
import { handleReviews, moderateReview } from '../api/reviews.shared'
import { onRequest } from '../functions/api/reviews'

const env = { SUPABASE_URL: 'https://db.example', SUPABASE_SERVICE_ROLE_KEY: 'test' }
const limiter = { check: async () => ({ limited: false }) }
const valid = { name: 'Amina', country: 'Kenya', travelMonth: 'May', travelYear: 2024, travellerType: 'Solo', travelClass: 'First Class', bookingEmail: 'guest@example.org', rating: 2, reviewText: 'I waited a day for a reply.' }
const post = (body: unknown) => handleReviews('POST', async () => body, env, limiter, 'local')
afterEach(() => vi.unstubAllGlobals())

describe('public review submissions', () => {
  it.each([
    { name: '' }, { name: 'a'.repeat(81) }, { reviewText: '' }, { reviewText: 'a'.repeat(1201) },
    { country: undefined }, { travelMonth: '' }, { bookingEmail: ' ' }, { travelYear: undefined },
    { travelClass: undefined }, { travelClass: 'Business' }, { travelYear: 2016 }, { travelYear: 9999 }, { travellerType: '' }, { travellerType: 'invalid' },
    { country: 'unknown' }, { travelMonth: 'Someday' }, { bookingEmail: 'invalid' },
    { rating: 0 }, { rating: 6 }, { rating: 1.5 }, { reviewText: 'https://example.org' }, { website: 'spam' },
  ])('rejects invalid input before storage', async change => {
    const fetch = vi.fn()
    vi.stubGlobal('fetch', fetch)
    expect((await post({ ...valid, ...change })).status).toBe(400)
    expect(fetch).not.toHaveBeenCalled()
  })

  it('stores open submissions as pending and ignores client verification claims', async () => {
    const fetch = vi.fn().mockResolvedValue(new Response(null, { status: 201 }))
    vi.stubGlobal('fetch', fetch)
    const response = await post({ ...valid, country: 'Kenya', travelMonth: 'May', bookingEmail: ' guest@example.org ', status: 'approved', verifiedBooking: true, route: 'fake' })
    expect(response.status).toBe(201)
    expect((await response.json()).message).toBe('Thank you for your review, it would appear shortly')
    const [url, init] = fetch.mock.calls[0]
    expect(url).toBe(env.SUPABASE_URL + '/rest/v1/reviews')
    expect(JSON.parse(init.body)).toEqual({ name: valid.name, rating: 2, review_text: valid.reviewText, status: 'pending', country: 'Kenya', travel_month: 'May', travel_year: 2024, travel_class: 'First Class', traveller_type: 'Solo', booking_email: 'guest@example.org' })
  })
  it('throttles repeated submissions', async () => {
    const response = await handleReviews('POST', async () => valid, env, { check: async () => ({ limited: true }) }, 'local')
    expect(response.status).toBe(429)
  })
})

describe('public reviews', () => {
  const read = () => onRequest({ request: new Request('https://site.example/api/reviews'), env })
  it('lists approved posts newest first and retires the legacy email badge', async () => {
    const fetch = vi.fn().mockResolvedValue(Response.json([{ ...valid, review_text: valid.reviewText,
      verified_traveller: true, verified_booking: false, booking_email: 'private@example.org' }]))
    vi.stubGlobal('fetch', fetch)
    const { reviews } = await (await read()).json()
    const query = new URL(fetch.mock.calls[0][0]).searchParams
    expect(query.get('select')).not.toContain('booking_email')
    expect(query.get('status')).toBe('eq.approved')
    expect(query.get('order')).toBe('created_at.desc,id.desc')
    expect(reviews[0].verifiedBooking).toBe(false)
    expect(reviews[0]).not.toHaveProperty('token')
    expect(reviews[0]).not.toHaveProperty('booking_email')
  })
  it('distinguishes storage outages from an empty list', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response(null, { status: 500 })))
    expect((await read()).status).toBe(503)
  })
  it.each(['approved', 'pending', 'rejected'])('sets %s with one database update', async status => {
    const fetch = vi.fn().mockResolvedValue(Response.json([{ id: 'id' }]))
    vi.stubGlobal('fetch', fetch)
    expect((await moderateReview({ id: '8ad4a700-07a5-4a22-a4d5-111111111111', status }, env)).ok).toBe(true)
    expect(fetch).toHaveBeenCalledTimes(1)
    expect(fetch.mock.calls[0][1].method).toBe('PATCH')
  })
})
