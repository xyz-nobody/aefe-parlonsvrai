export type CohortRow = {
  nature: string; channel: string; sent: string; first: string | null; relances: number;
  rating: string | null; accepted: number; refused: number; held: string | null;
  meeting_rating: string | null; updated_at: string;
};
const days = (from: string, to: string) => (Date.parse(to) - Date.parse(from)) / 86400000;
function median(values: number[]) {
  if (!values.length) return null;
  values.sort((a,b) => a-b);
  return (values[Math.floor((values.length - 1)/2)] + values[Math.floor(values.length/2)]) / 2;
}
export function calculate(rows: CohortRow[], date: string, threshold: number) {
  const answered = rows.filter(r => r.first);
  const waiting = rows.filter(r => !r.first).map(r => days(r.sent,date));
  const good = answered.filter(r => r.rating === 'good').length;
  const bad = answered.filter(r => r.rating === 'bad').length;
  const appointments = rows.filter(r => r.nature === 'meeting');
  const held = appointments.filter(r => r.held && r.held <= date);
  return {
    total: rows.length, email: rows.filter(r => r.channel === 'email').length,
    answered: answered.length, responseRate: rows.length ? answered.length / rows.length : null,
    waiting: waiting.length, medianResponse: median(answered.map(r => days(r.sent,r.first!))),
    medianWaiting: median(waiting), pastThreshold: waiting.filter(n => n >= threshold).length,
    reminders: rows.reduce((n,r) => n+r.relances,0), good, bad, unevaluated: answered.length-good-bad,
    satisfaction: good+bad ? good/(good+bad) : null,
    meetings: appointments.length, accepted: appointments.filter(r => r.accepted).length,
    refused: appointments.filter(r => r.refused).length, held: held.length,
    meetingsGood: held.filter(r => r.meeting_rating === 'good').length,
    meetingsBad: held.filter(r => r.meeting_rating === 'bad').length,
    updated: rows.map(r => r.updated_at).sort().at(-1) ?? null
  };
}
