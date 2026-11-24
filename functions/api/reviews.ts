import { handleReviews, submissionLimiter } from '../../api/reviews.shared'

type Env = Record<string, string | undefined>
let limiter: ReturnType<typeof submissionLimiter> | undefined
export function onRequest({ request, env }: { request: Request; env: Env }) {
  limiter ??= submissionLimiter(env)
  return handleReviews(request.method, () => request.json(), env, limiter, request.headers.get('CF-Connecting-IP') || 'unknown')
}
