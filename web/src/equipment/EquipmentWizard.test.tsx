import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import type { ReactNode } from 'react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import EquipmentWizard from './EquipmentWizard';
import { createEquipmentWizard, type Equipment } from './api';
import type { EquipmentText } from './text';

vi.mock('./api', () => ({
  createEquipmentWizard: vi.fn(),
}));

type WriteButtonProps = { children?: ReactNode; onClick?: () => void };

// The wizard test does not test the module gate. The gate needs a provider and a network response.
vi.mock('../modules/ModuleGate', async () => {
  const React = await import('react');
  return {
    ModuleWriteButton: ({ children, onClick }: WriteButtonProps) =>
      React.createElement('button', { type: 'button', onClick }, children),
  };
});

const workspaceId = 'ws-1';

const created = { id: 'eq-1' } as unknown as Equipment;

const strings = {
  wizardTitle: 'Equipment wizard',
  name: 'Name',
  method: 'Method',
  allGrain: 'All grain',
  biab: 'BIAB',
  extract: 'Extract',
  batchVolume: 'Batch volume',
  kettleVolume: 'Kettle volume',
  efficiency: 'Efficiency',
  create: 'Create',
  cancel: 'Cancel',
  error: 'The request failed',
  invalidFields: 'Check the volumes',
  fieldInvalid: 'Invalid value',
} as unknown as EquipmentText;

function isBefore(first: HTMLElement, second: HTMLElement): boolean {
  return (first.compareDocumentPosition(second) & Node.DOCUMENT_POSITION_FOLLOWING) !== 0;
}

function renderWizard() {
  const onCreated = vi.fn();
  const onCancel = vi.fn();
  render(
    <EquipmentWizard
      workspaceId={workspaceId}
      strings={strings}
      onCreated={onCreated}
      onCancel={onCancel}
    />,
  );
  return { onCreated, onCancel };
}

beforeEach(() => {
  vi.clearAllMocks();
});

afterEach(() => {
  cleanup();
});

it('EquipmentWizard shows the four questions in order', () => {
  renderWizard();

  const wizard = screen.getByRole('group', { name: strings.wizardTitle });
  expect(within(wizard).getByRole('textbox', { name: strings.name })).toBeTruthy();

  const method = within(wizard).getByRole('combobox', { name: strings.method });
  const batch = within(wizard).getByRole('spinbutton', { name: strings.batchVolume });
  const kettle = within(wizard).getByRole('spinbutton', { name: strings.kettleVolume });
  const efficiency = within(wizard).getByRole('spinbutton', { name: strings.efficiency });

  expect(isBefore(method, batch)).toBe(true);
  expect(isBefore(batch, kettle)).toBe(true);
  expect(isBefore(kettle, efficiency)).toBe(true);
});

it('EquipmentWizard does not go next with an invalid volume', () => {
  const { onCreated } = renderWizard();

  fireEvent.change(screen.getByRole('spinbutton', { name: strings.batchVolume }), {
    target: { value: '0' },
  });
  fireEvent.click(screen.getByRole('button', { name: strings.create }));

  expect(screen.getByRole('alert').textContent).toBe(strings.invalidFields);
  expect(createEquipmentWizard).not.toHaveBeenCalled();
  expect(onCreated).not.toHaveBeenCalled();
});

it('EquipmentWizard submits the answers', async () => {
  vi.mocked(createEquipmentWizard).mockResolvedValue(created);
  const { onCreated } = renderWizard();

  fireEvent.change(screen.getByRole('textbox', { name: strings.name }), {
    target: { value: ' Brewery 20L ' },
  });
  fireEvent.change(screen.getByRole('spinbutton', { name: strings.efficiency }), {
    target: { value: '80' },
  });
  fireEvent.click(screen.getByRole('button', { name: strings.create }));

  expect(createEquipmentWizard).toHaveBeenCalledWith(workspaceId, {
    method: 'all_grain',
    batch_volume_l: 20,
    kettle_volume_l: 30,
    name: 'Brewery 20L',
    efficiency_pct: 80,
  });
  await waitFor(() => expect(onCreated).toHaveBeenCalledWith(created));
});
