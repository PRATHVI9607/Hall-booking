import { render, screen } from '@testing-library/react-native';

import '@/i18n';

import { QrPayInfo } from '../qr-pay-info';

jest.mock('@/components/ui/toast', () => ({ toast: jest.fn() }));
jest.mock('expo-clipboard', () => ({ setStringAsync: jest.fn() }));

const d = { amount_paise: 795_000, booking_code: 'EE-7K2Q9' };

test('shows server amount and booking code under the QR', async () => {
  await render(<QrPayInfo d={d} />);
  expect(screen.getByText('Pay ₹7,950')).toBeTruthy();
  expect(screen.getByText('EE-7K2Q9')).toBeTruthy();
  expect(screen.getAllByLabelText(/Copy/)).toHaveLength(2);
});
