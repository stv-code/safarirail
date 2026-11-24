import { isValidDate } from './provider'

export type SpecialDeparture = {
  from: string; to: string; start: string; end: string; value: string; time: string; train: string
}

export const portalTime = /^(?:[01]\d|2[0-3]):[0-5]\d$/

export function specialDepartures(html: string): SpecialDeparture[] {
  // Read only the public standard-class configuration. Never execute portal scripts.
  const data = /\bvar\s+SPECIAL_EXPRESS_DEPARTURES\s*=\s*(\[[\s\S]*?\])\s*;/.exec(html)?.[1]
  if (!data) return []
  let records
  try { records = JSON.parse(data) } catch { return [] }
  if (!Array.isArray(records)) return []
  const options: SpecialDeparture[] = []
  for (const record of records) {
    if (!record || !isValidDate(record.start_date) || !isValidDate(record.end_date) ||
        record.start_date > record.end_date || typeof record.train_no !== 'string' || !Array.isArray(record.routes)) continue
    for (const route of record.routes) {
      if (!route || typeof route.from !== 'string' || typeof route.to !== 'string' ||
          !portalTime.test(route.option_value) || !portalTime.test(route.departure_time)) continue
      options.push({ from: route.from, to: route.to, start: record.start_date, end: record.end_date,
        value: route.option_value, time: route.departure_time, train: record.train_no })
    }
  }
  return options
}
