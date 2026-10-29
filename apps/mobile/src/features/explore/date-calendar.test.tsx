import { fireEvent, render, screen } from '@testing-library/react-native';

import '@/i18n';

import { DateCalendar } from './date-calendar';

describe('DateCalendar', () => {
  const setup = async (selected: string | null = null) => {
    const onSelect = jest.fn();
    await render(<DateCalendar today="2026-11-14" selected={selected} onSelect={onSelect} />);
    return onSelect;
  };

  it('selects a future day', async () => {
    const onSelect = await setup();
    await fireEvent.press(screen.getByLabelText('Saturday, 21 November 2026'));
    expect(onSelect).toHaveBeenCalledWith('2026-11-21');
  });

  it('does not select past days and marks them disabled', async () => {
    const onSelect = await setup();
    const past = screen.getByLabelText('Friday, 13 November 2026');
    expect(past.props.accessibilityState.disabled).toBe(true);
    await fireEvent.press(past);
    expect(onSelect).not.toHaveBeenCalled();
  });

  it('marks selected day and clears with Any date', async () => {
    const onSelect = await setup('2026-11-20');
    expect(
      screen.getByLabelText('Friday, 20 November 2026').props.accessibilityState.selected,
    ).toBe(true);
    await fireEvent.press(screen.getByLabelText('Any date'));
    expect(onSelect).toHaveBeenCalledWith(null);
  });

  it('blocks earlier months and days past 365', async () => {
    await setup();
    expect(screen.getByLabelText('Previous month').props.accessibilityState.disabled).toBe(true);
    for (let i = 0; i < 12; i++) await fireEvent.press(screen.getByLabelText('Next month'));
    expect(screen.getByText('November 2027')).toBeTruthy();
    expect(screen.getByLabelText('Next month').props.accessibilityState.disabled).toBe(true);
    // today + 365 = 14 Nov 2027 ok, 15 Nov disabled
    expect(
      screen.getByLabelText('Sunday, 14 November 2027').props.accessibilityState.disabled,
    ).toBe(false);
    expect(
      screen.getByLabelText('Monday, 15 November 2027').props.accessibilityState.disabled,
    ).toBe(true);
  });
});
