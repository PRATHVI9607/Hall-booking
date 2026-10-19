import { BOOKING_STATUSES, HALL_STATUSES } from '@mantapa/shared';
import { onlineManager } from '@tanstack/react-query';
import { act, fireEvent, render, screen } from '@testing-library/react-native';

import '@/i18n';
import en from '@/i18n/en.json';

import { Badge } from '../badge';
import { Button } from '../button';
import { Card } from '../card';
import { Chip } from '../chip';
import { EmptyState } from '../empty-state';
import { Input } from '../input';
import { OfflineBanner } from '../offline-banner';
import { SectionHeader } from '../section-header';
import { Stepper } from '../stepper';
import { Text } from '../text';

describe('Button', () => {
  it('is an accessible button that fires onPress', async () => {
    const onPress = jest.fn();
    await render(<Button label="Send request" onPress={onPress} />);
    const button = screen.getByRole('button', { name: 'Send request' });
    await fireEvent.press(button);
    expect(onPress).toHaveBeenCalledTimes(1);
  });

  it('is busy and inert while loading', async () => {
    const onPress = jest.fn();
    await render(<Button label="Pay" onPress={onPress} loading />);
    const button = screen.getByRole('button', { name: 'Pay' });
    expect(button).toBeBusy();
    expect(button).toBeDisabled();
    await fireEvent.press(button);
    expect(onPress).not.toHaveBeenCalled();
    expect(screen.queryByText('Pay')).toBeNull();
  });

  it('marks disabled state', async () => {
    await render(<Button label="Cancel" variant="danger" onPress={jest.fn()} disabled />);
    expect(screen.getByRole('button', { name: 'Cancel' })).toBeDisabled();
  });
});

describe('Badge', () => {
  it.each(BOOKING_STATUSES)('booking status %s shows a label, not color alone', async (status) => {
    await render(<Badge kind="booking" status={status} />);
    const label = en.status.booking[status];
    expect(screen.getByLabelText(label)).toBeTruthy();
    expect(screen.getByText(label)).toBeTruthy();
  });

  it.each(HALL_STATUSES)('hall status %s shows a label', async (status) => {
    await render(<Badge kind="hall" status={status} />);
    expect(screen.getByText(en.status.hall[status])).toBeTruthy();
  });
});

describe('Chip', () => {
  it('exposes its selected state and toggles', async () => {
    const onPress = jest.fn();
    await render(<Chip label="Wedding" selected onPress={onPress} />);
    const chip = screen.getByRole('checkbox', { name: 'Wedding' });
    expect(chip).toBeChecked();
    await fireEvent.press(chip);
    expect(onPress).toHaveBeenCalled();
  });
});

describe('Input', () => {
  it('is labelled and shows its error', async () => {
    await render(<Input label="Email" error="Enter a valid email" />);
    expect(screen.getByLabelText('Email')).toBeTruthy();
    expect(screen.getByText('Enter a valid email')).toBeTruthy();
  });

  it('toggles secure entry', async () => {
    await render(<Input label="Password" secure />);
    const input = screen.getByLabelText('Password');
    expect(input.props.secureTextEntry).toBe(true);
    await fireEvent.press(screen.getByRole('button', { name: en.common.showPassword }));
    expect(screen.getByLabelText('Password').props.secureTextEntry).toBe(false);
    expect(screen.getByRole('button', { name: en.common.hidePassword })).toBeTruthy();
  });
});

describe('EmptyState', () => {
  it('renders a header, body and action', async () => {
    const onAction = jest.fn();
    await render(
      <EmptyState
        title="No bookings yet"
        body="Find a hall."
        actionLabel="Explore halls"
        onAction={onAction}
      />,
    );
    expect(screen.getByRole('header', { name: 'No bookings yet' })).toBeTruthy();
    expect(screen.getByText('Find a hall.')).toBeTruthy();
    await fireEvent.press(screen.getByRole('button', { name: 'Explore halls' }));
    expect(onAction).toHaveBeenCalled();
  });

  it('omits the action when none is given', async () => {
    await render(<EmptyState title="All caught up" />);
    expect(screen.queryByRole('button')).toBeNull();
  });
});

describe('Stepper', () => {
  it('is adjustable, clamps to its range and labels its buttons', async () => {
    const onChange = jest.fn();
    await render(<Stepper label="Guests" value={10} min={10} max={20} onChange={onChange} />);
    const stepper = screen.getByRole('adjustable', { name: 'Guests' });
    expect(stepper).toHaveAccessibilityValue({ min: 10, max: 20, now: 10 });
    expect(screen.getByRole('button', { name: 'Decrease Guests' })).toBeDisabled();
    await fireEvent.press(screen.getByRole('button', { name: 'Increase Guests' }));
    expect(onChange).toHaveBeenLastCalledWith(11);
    await fireEvent(stepper, 'accessibilityAction', { nativeEvent: { actionName: 'decrement' } });
    expect(onChange).toHaveBeenLastCalledWith(10);
  });
});

describe('SectionHeader', () => {
  it('is a header with an optional labelled action', async () => {
    const onAction = jest.fn();
    await render(<SectionHeader title="Appearance" actionLabel="See all" onAction={onAction} />);
    expect(screen.getByRole('header', { name: 'Appearance' })).toBeTruthy();
    await fireEvent.press(screen.getByRole('button', { name: 'See all' }));
    expect(onAction).toHaveBeenCalled();
  });
});

describe('Card', () => {
  it('is one labelled button when pressable', async () => {
    const onPress = jest.fn();
    await render(
      <Card onPress={onPress} accessibilityLabel="Sri Durga Hall, Udupi">
        <Text>Sri Durga Hall</Text>
      </Card>,
    );
    await fireEvent.press(screen.getByRole('button', { name: 'Sri Durga Hall, Udupi' }));
    expect(onPress).toHaveBeenCalled();
  });
});

describe('Text', () => {
  it('caps font scaling at 1.3x', async () => {
    await render(<Text>Hello</Text>);
    expect(screen.getByText('Hello').props.maxFontSizeMultiplier).toBe(1.3);
  });
});

describe('OfflineBanner', () => {
  afterEach(() => act(() => onlineManager.setOnline(true)));

  it('announces offline state and hides when online', async () => {
    await render(<OfflineBanner />);
    expect(screen.queryByText(en.offline.banner)).toBeNull();
    await act(() => onlineManager.setOnline(false));
    expect(screen.getByRole('alert')).toBeTruthy();
    expect(screen.getByText(en.offline.banner)).toBeTruthy();
  });
});
