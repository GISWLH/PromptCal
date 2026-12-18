// Seeds a throwaway PromptCal server with a believable (fictional) December for screenshots.
const BASE = 'http://127.0.0.1:8791';
const H = { Authorization: 'Bearer demo-token-for-screenshots-0001', 'Content-Type': 'application/json' };
const api = async (m, p, b) => {
  const r = await fetch(BASE + p, { method: m, headers: H, body: b ? JSON.stringify(b) : undefined });
  const j = await r.json();
  if (!r.ok) throw new Error(`${m} ${p}: ${JSON.stringify(j)}`);
  return j;
};

const cals = await api('GET', '/api/calendars');
const mine = cals.find((c) => c.isDefault);
await api('PATCH', `/api/calendars/${mine.id}`, { name: 'Personal', color: '#ff4f9a' });
const work = await api('POST', '/api/calendars', { name: 'Work', color: '#2b50ff' });
const studio = await api('POST', '/api/calendars', { name: 'Studio', color: '#00a88f' });
const life = await api('POST', '/api/calendars', { name: 'Errands', color: '#f08c00' });

const ev = (calendarId, title, start, end, extra = {}) => api('POST', '/api/events', { calendarId, title, start, end, ...extra });
const P = mine.id, Wk = work.id, St = studio.id, L = life.id;

// recurring
await ev(Wk, 'Stand-up', '2026-11-30T09:30', '2026-11-30T09:45', { recurrence: 'FREQ=WEEKLY;BYDAY=MO,TU,WE,TH,FR;COUNT=60', location: 'Zoom' });
await ev(St, 'Life drawing', '2026-12-02T19:00', '2026-12-02T21:00', { recurrence: 'FREQ=WEEKLY;BYDAY=WE;COUNT=10', location: 'Atelier 3F' });

// this week (Mon 14 – Sun 20)
await ev(Wk, 'Design review', '2026-12-14T14:00', '2026-12-14T15:30', { location: 'Room 302' });
await ev(P, 'Yoga', '2026-12-14T18:30', '2026-12-14T19:30');
await ev(L, 'Dentist', '2026-12-15T10:30', '2026-12-15T11:30');
await ev(Wk, '1:1 with Lena', '2026-12-15T15:00', '2026-12-15T15:45');
await ev(Wk, 'Lunch & learn: WebGL', '2026-12-16T12:00', '2026-12-16T13:00');
await ev(St, 'Riso print workshop', '2026-12-16T15:00', '2026-12-16T17:30', { location: 'Paper Lab' });
await ev(Wk, 'Ship v0.4', '2026-12-17T11:00', '2026-12-17T12:30', { description: 'Tag, build, release notes' });
await ev(P, 'Film night', '2026-12-17T20:00', '2026-12-17T22:30');
await ev(P, 'Lunch with Mia', '2026-12-18T13:00', '2026-12-18T14:00', { location: 'Soba Ya' });
await ev(Wk, 'Write release notes', '2026-12-18T15:30', '2026-12-18T17:00');
await ev(St, 'Climbing', '2026-12-18T18:30', '2026-12-18T20:00', { location: 'Boulder Hall' });
await ev(L, 'Farmers market', '2026-12-19T09:30', '2026-12-19T11:00');
await ev(St, 'Paint the bookshelf', '2026-12-19T14:00', '2026-12-19T16:30');
await ev(P, 'Hike · Bear Mountain', '2026-12-20', '2026-12-21', { allDay: true });
await ev(P, 'Call home', '2026-12-20T19:00', '2026-12-20T19:45');
await ev(Wk, 'Release week', '2026-12-14', '2026-12-19', { allDay: true });

// the rest of the month
await ev(L, 'Book flights', '2026-12-01T12:00', '2026-12-01T12:30');
await ev(St, 'Ceramics', '2026-12-05T10:00', '2026-12-05T12:00');
await ev(P, 'Concert · Nils Frahm', '2026-12-08T20:00', '2026-12-08T22:30');
await ev(Wk, 'Quarterly planning', '2026-12-10T10:00', '2026-12-10T12:00');
await ev(P, 'Birthday · Jun', '2026-12-12', '2026-12-13', { allDay: true });
await ev(L, 'Haircut', '2026-12-22T17:00', '2026-12-22T17:45');
await ev(P, 'Christmas Eve dinner', '2026-12-24T18:30', '2026-12-24T22:00');
await ev(P, 'Christmas', '2026-12-25', '2026-12-26', { allDay: true });
await ev(St, 'Zine fair', '2026-12-27T11:00', '2026-12-27T16:00');
await ev(P, 'Ski trip', '2026-12-28', '2027-01-01', { allDay: true });
await ev(P, 'New Year’s Eve', '2026-12-31T21:00', '2026-12-31T23:59');

// to-dos
const td = (title, due, priority = 0, extra = {}) => api('POST', '/api/todos', { title, due, priority, ...extra });
await td('Renew passport', '2026-12-16', 2);
await td('Reply to Lena about the brief', '2026-12-18', 1);
await td('Buy A3 riso paper', '2026-12-18', 0);
await td('Water the monstera', '2026-12-18', 0, { done: true });
await td('Wrap gifts', '2026-12-23', 0);
await td('Send year-end invoices', '2026-12-29', 1);
await td('Draft goals for 2027', null, 0);
await td('Back up the photo library', null, 0);

// inbox
const ib = (text) => api('POST', '/api/inbox', { text });
await ib('Idea: tear-off page turn when the month changes');
await ib('Read: “The Shape of Design”, Frank Chimero');
await ib('Gift for dad: a fountain pen');
await ib('Try the cold soba place on Elm St');
await ib('https://en.wikipedia.org/wiki/Risograph');

console.log('seeded', (await api('GET', '/api/events?from=2026-11-30T00:00:00Z&to=2027-01-05T00:00:00Z')).length, 'events');
