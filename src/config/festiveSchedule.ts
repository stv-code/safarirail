export const festiveSchedule = {
  start: '2026-12-01',
  end: '2027-01-04',
  services: [
    { from: 'Nairobi', to: 'Mombasa', departure: '09:40', voiArrival: '13:35', voiDeparture: '13:40', arrival: '15:35' },
    { from: 'Mombasa', to: 'Nairobi', departure: '16:30', voiArrival: '18:15', voiDeparture: '18:20', arrival: '22:55' },
  ],
} as const

export function festiveDeparture(date: string, from: string, to: string) {
  if (date < festiveSchedule.start || date > festiveSchedule.end) return
  return festiveSchedule.services.find(service =>
    from === service.from + ' Terminus' && to === service.to + ' Terminus')
}
