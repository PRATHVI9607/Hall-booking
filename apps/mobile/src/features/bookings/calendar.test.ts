import { calendarLink } from './calendar';

it('builds a Google Calendar link in UTC', () => {
  expect(
    calendarLink({
      title: 'Wedding at Sri Krishna Hall',
      startsAt: '2026-11-14T12:30:00Z',
      endsAt: '2026-11-14T17:30:00.000Z',
      location: 'Udupi',
    }),
  ).toBe(
    'https://calendar.google.com/calendar/render?action=TEMPLATE&text=Wedding%20at%20Sri%20Krishna%20Hall&dates=20261114T123000Z%2F20261114T173000Z&location=Udupi',
  );
});
