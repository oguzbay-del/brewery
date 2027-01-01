import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';

vi.mock('../workspace/useWorkspace', () => ({
  useWorkspace: () => ({ workspaceId: 'ws-1' }),
}));

vi.mock('../i18n/catalog', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../i18n/catalog')>()),
  resolveLocale: () => 'en',
}));

import { TOOLS } from './definitions';
import type { ToolFieldDef } from './definitions';
import { ENGINE_TOOLS } from './engineTools';
import { getMessages } from './text';
import { ToolsScreen } from './ToolsScreen';

let fetchMock: ReturnType<typeof vi.fn>;

function answer(body: unknown, status = 200): Response {
  const response = {
    ok: status < 300,
    status,
    headers: { get: () => 'application/json' } as unknown as Headers,
    json: async () => body,
    text: async () => JSON.stringify(body),
    clone: () => response,
  } as unknown as Response;
  return response;
}

function sent(): unknown {
  const init = fetchMock.mock.calls[0]?.[1] as RequestInit;
  return JSON.parse(String(init.body));
}

function open(tab: string, title: string): HTMLElement {
  render(<ToolsScreen />);
  fireEvent.click(screen.getByRole('tab', { name: tab }));
  return screen.getByRole('region', { name: title });
}

function fill(scope: HTMLElement, label: string | RegExp, value: string, index = 0) {
  const input = within(scope).getAllByLabelText(label)[index];
  if (!input) throw new Error(`No input ${String(label)} at ${index}`);
  fireEvent.change(input, { target: { value } });
}

function calculate(card: HTMLElement) {
  fireEvent.click(within(card).getByRole('button', { name: 'Calculate' }));
}

beforeEach(() => {
  fetchMock = vi.fn();
  vi.stubGlobal('fetch', fetchMock);
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe('engine tools', () => {
  it('has a catalog text for every label of every tool', () => {
    const text = getMessages();
    const check = (field: ToolFieldDef, where: string) => {
      const key = field.text ?? field.name;
      if (field.kind !== 'rows') expect(text.fields[key], `${where} ${key}`).toBeTruthy();
      else expect(text.rows[field.name], `${where} row ${field.name}`).toBeTruthy();
      if (field.unit) expect(text.units[field.unit], `${where} ${field.unit}`).toBeTruthy();
      if (field.section) expect(text.sections[field.section]).toBeTruthy();
      for (const value of field.options ?? []) {
        expect(text.options[key]?.[value], `${where} ${key}.${value}`).toBeTruthy();
      }
      field.columns?.forEach((column) => check(column, where));
    };
    for (const tool of TOOLS) {
      expect(text.tools[tool.id], tool.id).toBeTruthy();
      expect(text.groups[tool.group], tool.group).toBeTruthy();
      tool.fields.forEach((field) => check(field, tool.id));
    }
    expect(ENGINE_TOOLS).toHaveLength(24);
  });

  it('adds a row, removes a row and sends a list of objects', async () => {
    fetchMock.mockResolvedValue(answer({ average_lintner: 96, low_diastatic_power: false }));
    const card = open('Malt', 'Diastatic power');

    fireEvent.click(within(card).getByRole('button', { name: 'Add row: Grain' }));
    fireEvent.click(within(card).getByRole('button', { name: 'Remove row: Grain 3' }));
    fill(card, /^Amount/, '4', 0);
    fill(card, /^Amount/, '1', 1);
    fill(card, /^Diastatic power/, '120', 0);
    fill(card, /^Diastatic power/, '0', 1);
    calculate(card);

    expect(await within(card).findByText('96')).toBeTruthy();
    expect(sent()).toEqual({
      grains: [
        { amount_kg: 4, diastatic_power_lintner: 120 },
        { amount_kg: 1, diastatic_power_lintner: 0 },
      ],
    });
  });

  it('sends a nested object and shows a field error of the server on its input', async () => {
    fetchMock.mockResolvedValue(
      answer(
        {
          code: 'validation_failed',
          errors: [{ field: '/lab/moisture_pct', code: 'out_of_range' }],
        },
        422,
      ),
    );
    const card = open('Malt', 'Malt analysis sheet');

    fill(card, /^Fine grind yield/, '80');
    fill(card, /^Moisture/, '99');
    fill(card, /^Fine-coarse/, '1');
    calculate(card);

    const moisture = within(card).getByLabelText(/^Moisture/);
    await vi.waitFor(() => expect(moisture.getAttribute('aria-invalid')).toBe('true'));
    expect(sent()).toEqual({
      lab: { fine_grind_dry_pct: 80, moisture_pct: 99, fine_coarse_diff_pct: 1 },
    });
  });

  it('sends a list of numbers and keeps the precision of the coefficients', async () => {
    fetchMock.mockResolvedValue(answer({ sg: [1.0285] }));
    const card = open('Sensor calibration', 'Correct a Tilt reading');

    fill(card, /^Slope/, '0.991');
    fill(card, /^Offset/, '0.0071');
    fill(card, /^Tilt reading/, '1.03');
    calculate(card);

    expect(await within(card).findByText('Corrected SG')).toBeTruthy();
    expect(sent()).toEqual({ slope: 0.991, offset_sg: 0.0071, tilt_sg: [1.03] });
  });

  it('sends money as text', async () => {
    fetchMock.mockResolvedValue(answer({ unit_price: '10.20' }));
    const card = open('Label and cost', 'Unit price with shipping');

    fill(card, /^Invoice unit price/, '10.00');
    fill(card, /^Quantity/, '25');
    fill(card, /^Shipping share/, '5.00');
    calculate(card);

    expect(await within(card).findByText('10.20')).toBeTruthy();
    expect(sent()).toEqual({ invoice_unit_price: '10.00', quantity: '25', shipping_share: '5.00' });
  });

  it('shows the rows of a list answer with translated values', async () => {
    fetchMock.mockResolvedValue(
      answer({
        steps: [
          { index: 0, volume_l: 11, action: 'drain' },
          { index: 1, volume_l: 19, action: 'add' },
        ],
      }),
    );
    const card = open('Strike and infusion', 'Batch sparge plan');

    for (const label of [
      /^Mash water/,
      /^Sparge water/,
      /^Grain/,
      /^Water held/,
      /^Tun volume/,
      /^Tun fill/,
    ]) {
      fill(card, label, '10');
    }
    calculate(card);

    expect(await within(card).findByText('Step 1 · Action')).toBeTruthy();
    expect(within(card).getByText('Drain')).toBeTruthy();
    expect(within(card).getByText('Add water')).toBeTruthy();
  });
});
