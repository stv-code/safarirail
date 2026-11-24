import { handleReviews, submissionLimiter, type ReviewRequest, type ReviewResponse } from '../reviews.shared'
import { getClientIp } from '../rate-limit'

const limiter = submissionLimiter(process.env)
export default async function handler(req: ReviewRequest, res: ReviewResponse) {
  const response = await handleReviews(req.method || '', async () =>
    typeof req.body === 'string' ? JSON.parse(req.body) : req.body, process.env, limiter, getClientIp(req))
  res.statusCode = response.status
  response.headers.forEach((value, name) => res.setHeader(name, value))
  res.end(await response.text())
}
