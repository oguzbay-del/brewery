import { afterEach, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { ToolForm } from './ToolForm';
import type { ToolField, ToolFormText } from './ToolForm';

vi.mock('./api', () => ({
  extractFieldErrors: vi.fn(() => ({})),
}));

const text: ToolFormText = {
  submit: 'Calculate',
  submitting: 'Calculating',
  resultTitle: 'Result',
  resultEmpty: 'No result yet',
  errorTitle: 'Something went wrong',
  requiredField: 'This field is required',
  invalidNumber: 'Enter a number',
  fieldInvalid: 'Check this field',
  unitsNote: 'Use metric units',
};

const fields: ToolField[] = [
  { kind: 'number', name: 'amount', label: 'Amount', unit: 'L' },
  { kind: 'number', name: 'temperature', label: 'Temperature', unit: 'C' },
  {
    kind: 'select',
    name: 'mode',
    label: 'Mode',
    options: [
      { value: 'home', label: 'Home' },
      { value: 'business', label: 'Business' },
    ],
  },
];

afterEach(cleanup);

it('ToolForm labels every input', () => {
  render(<ToolForm fields={fields} text={text} onSubmit={vi.fn()} />);

  expect(screen.getByLabelText(/Amount/)).toBeInstanceOf(HTMLInputElement);
  expect(screen.getByLabelText(/Temperature/)).toBeInstanceOf(HTMLInputElement);
  expect(screen.getByLabelText(/Mode/)).toBeInstanceOf(HTMLSelectElement);
});

it('ToolForm sends the inputs to the server call and shows the server result', async () => {
  const onSubmit = vi.fn().mockResolvedValue({ original_gravity: 1.05, abv: 5.2 });

  render(<ToolForm fields={fields} text={text} onSubmit={onSubmit} />);

  fireEvent.change(screen.getByLabelText(/Amount/), { target: { value: '20' } });
  fireEvent.change(screen.getByLabelText(/Temperature/), { target: { value: '18' } });
  fireEvent.change(screen.getByLabelText(/Mode/), { target: { value: 'business' } });
  fireEvent.click(screen.getByRole('button', { name: 'Calculate' }));

  const gravityKey = await screen.findByText('original gravity');
  expect(gravityKey.textContent).toBe('original gravity');
  const gravityValue = await screen.findByText('1.05');
  expect(gravityValue.textContent).toBe('1.05');
  expect(onSubmit).toHaveBeenCalledWith({ amount: 20, temperature: 18, mode: 'business' });
});

it('ToolForm shows the error state on a failed call', async () => {
  const onSubmit = vi.fn().mockRejectedValue(new Error('Server is down'));

  render(<ToolForm fields={fields} text={text} onSubmit={onSubmit} />);

  fireEvent.change(screen.getByLabelText(/Amount/), { target: { value: '20' } });
  fireEvent.change(screen.getByLabelText(/Temperature/), { target: { value: '18' } });
  fireEvent.click(screen.getByRole('button', { name: 'Calculate' }));

  const alert = await screen.findByRole('alert');
  expect(alert.textContent).toBe('Server is down');
});
