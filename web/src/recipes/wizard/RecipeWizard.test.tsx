import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  listRecipeWizardOptions,
  type Equipment,
  type RecipeWizardOptions,
  type Style,
  type StyleGuide,
} from './api';
import { RecipeWizard, type RecipeWizardLabels } from './RecipeWizard';

vi.mock('./api', () => ({
  listRecipeWizardOptions: vi.fn(),
}));

const labels: RecipeWizardLabels = {
  title: 'New recipe',
  description: 'Create a blank recipe.',
  form: 'Recipe wizard',
  progress: 'Recipe steps',
  steps: {
    kind: 'Type and method',
    equipment: 'Equipment',
    style: 'Style',
    targets: 'Targets',
    review: 'Review',
  },
  kindLabel: 'Type and method',
  kindDescription: 'Select a supported recipe kind.',
  kindOptions: {
    all_grain: 'All grain',
    extract: 'Extract',
    partial_mash: 'Partial mash',
    cider: 'Cider',
    mead: 'Mead',
    wine: 'Wine',
    seltzer: 'Seltzer',
  },
  equipmentLabel: 'Equipment profile',
  noEquipment: 'No equipment profiles are available.',
  addEquipment: 'Add an equipment profile',
  styleGuideLabel: 'Style guide',
  styleLabel: 'Style',
  noStyleGuides: 'No style guides are available.',
  noStyles: 'No styles are available.',
  selectPlaceholder: 'Select an option',
  targetsDescription: 'Set supported recipe targets.',
  batchVolumeLabel: 'Batch volume',
  originalGravityLabel: 'Original gravity',
  efficiencyLabel: 'Efficiency (%)',
  efficiencyHint: 'Enter the efficiency and the batch volume yourself.',
  bitternessLabel: 'Bitterness',
  colorLabel: 'Color',
  nameLabel: 'Recipe name',
  reviewEmptyValue: 'Not set',
  loading: 'Loading recipe options.',
  loadErrorTitle: 'Recipe options could not be loaded.',
  loadErrorDescription: 'Try again.',
  retry: 'Retry',
  cancel: 'Cancel',
  back: 'Back',
  next: 'Next',
  createDraft: 'Create draft',
  errors: {
    kindRequired: 'Select a type and method.',
    equipmentRequired: 'Select equipment.',
    styleGuideRequired: 'Select a style guide.',
    styleRequired: 'Select a style.',
    batchVolumeRequired: 'Enter the batch volume.',
    efficiencyRequired: 'Enter the efficiency.',
    efficiencyRange: 'Enter an efficiency from 0 to 100.',
    targetInvalid: 'Enter valid target values.',
    nameRequired: 'Enter a recipe name.',
  },
};

const options: RecipeWizardOptions = {
  equipment: [{ id: 'equipment-1', name: 'Kettle' } as Equipment],
  styleGuides: [{ id: 'guide-1', name: 'BJCP' } as StyleGuide],
  styles: [{ id: 'style-1', guide_id: 'guide-1', name: 'Pale Ale' } as Style],
};

function renderWizard(onDraft = vi.fn(), onCancel = vi.fn()) {
  return {
    onDraft,
    onCancel,
    ...render(
      <RecipeWizard
        workspaceId="workspace-1"
        labels={labels}
        onDraft={onDraft}
        onCancel={onCancel}
      />,
    ),
  };
}

function advanceForm() {
  fireEvent.submit(screen.getByRole('form', { name: labels.form }));
}

async function completeWizardToReview(name: string) {
  fireEvent.change(await screen.findByRole('combobox', { name: labels.kindLabel }), {
    target: { value: 'all_grain' },
  });
  advanceForm();
  fireEvent.change(await screen.findByRole('combobox', { name: labels.equipmentLabel }), {
    target: { value: 'equipment-1' },
  });
  advanceForm();
  fireEvent.change(await screen.findByRole('combobox', { name: labels.styleGuideLabel }), {
    target: { value: 'guide-1' },
  });
  fireEvent.change(screen.getByRole('combobox', { name: labels.styleLabel }), {
    target: { value: 'style-1' },
  });
  advanceForm();
  advanceForm();
  fireEvent.change(await screen.findByRole('textbox', { name: labels.nameLabel }), {
    target: { value: name },
  });
}

afterEach(() => {
  vi.clearAllMocks();
});

describe('RecipeWizard', () => {
  it('validates each step, preserves values when going back, and emits a contract-typed draft', async () => {
    vi.mocked(listRecipeWizardOptions).mockResolvedValue(options);
    const { onDraft } = renderWizard();
    const form = await screen.findByRole('form', { name: labels.form });

    advanceForm();
    const validationAlert = await screen.findByRole('alert');
    expect(validationAlert).toHaveTextContent(labels.errors.kindRequired);
    expect(screen.getByRole('combobox', { name: labels.kindLabel })).toHaveAttribute(
      'aria-errormessage',
      validationAlert.id,
    );

    fireEvent.change(screen.getByRole('combobox', { name: labels.kindLabel }), {
      target: { value: 'all_grain' },
    });
    advanceForm();
    fireEvent.change(await screen.findByRole('combobox', { name: labels.equipmentLabel }), {
      target: { value: 'equipment-1' },
    });
    advanceForm();
    fireEvent.change(await screen.findByRole('combobox', { name: labels.styleGuideLabel }), {
      target: { value: 'guide-1' },
    });
    fireEvent.change(screen.getByRole('combobox', { name: labels.styleLabel }), {
      target: { value: 'style-1' },
    });
    advanceForm();

    fireEvent.change(await screen.findByRole('spinbutton', { name: labels.batchVolumeLabel }), {
      target: { value: '20' },
    });
    fireEvent.change(screen.getByRole('spinbutton', { name: labels.originalGravityLabel }), {
      target: { value: '1.05' },
    });
    fireEvent.change(screen.getByRole('spinbutton', { name: labels.bitternessLabel }), {
      target: { value: '35' },
    });
    fireEvent.change(screen.getByRole('spinbutton', { name: labels.colorLabel }), {
      target: { value: '8' },
    });
    advanceForm();

    fireEvent.click(screen.getByRole('button', { name: labels.back }));
    expect(screen.getByRole('spinbutton', { name: labels.batchVolumeLabel })).toHaveValue(20);
    expect(screen.getByRole('spinbutton', { name: labels.originalGravityLabel })).toHaveValue(1.05);
    advanceForm();

    fireEvent.change(screen.getByRole('textbox', { name: labels.nameLabel }), {
      target: { value: '  House pale ale  ' },
    });
    advanceForm();

    await waitFor(() => {
      expect(onDraft).toHaveBeenCalledWith({
        name: 'House pale ale',
        version: {
          kind: 'all_grain',
          equipment_id: 'equipment-1',
          style_id: 'style-1',
          batch_volume_l: 20,
          target_og_sg: 1.05,
          target_ibu: 35,
          target_srm: 8,
        },
      });
    });
    expect(form).toBeInTheDocument();
  });

  it('asks for the efficiency and the volume when no equipment profile gives them', async () => {
    vi.mocked(listRecipeWizardOptions).mockResolvedValue({ ...options, equipment: [] });
    const { onDraft } = renderWizard();
    fireEvent.change(await screen.findByRole('combobox', { name: labels.kindLabel }), {
      target: { value: 'all_grain' },
    });
    advanceForm();
    expect(screen.getByText(labels.noEquipment)).toBeInTheDocument();
    expect(screen.getByRole('link', { name: labels.addEquipment })).toHaveAttribute(
      'href',
      '#/settings/equipment',
    );
    advanceForm();
    fireEvent.change(await screen.findByRole('combobox', { name: labels.styleGuideLabel }), {
      target: { value: 'guide-1' },
    });
    fireEvent.change(screen.getByRole('combobox', { name: labels.styleLabel }), {
      target: { value: 'style-1' },
    });
    advanceForm();

    const volume = screen.getByRole('spinbutton', { name: labels.batchVolumeLabel });
    const efficiency = screen.getByRole('spinbutton', { name: labels.efficiencyLabel });
    // No invented default: the user enters the value.
    expect(efficiency).toHaveValue(null);
    expect(efficiency).toHaveAccessibleDescription(labels.efficiencyHint);

    advanceForm();
    expect(screen.getByRole('alert')).toHaveTextContent(labels.errors.batchVolumeRequired);
    expect(volume).toHaveAttribute('aria-invalid', 'true');
    expect(efficiency).toHaveAttribute('aria-invalid', 'false');

    fireEvent.change(volume, { target: { value: '20' } });
    advanceForm();
    expect(screen.getByRole('alert')).toHaveTextContent(labels.errors.efficiencyRequired);
    expect(efficiency).toHaveAttribute('aria-invalid', 'true');
    expect(volume).toHaveAttribute('aria-invalid', 'false');

    fireEvent.change(efficiency, { target: { value: '101' } });
    advanceForm();
    expect(screen.getByRole('alert')).toHaveTextContent(labels.errors.efficiencyRange);

    fireEvent.change(efficiency, { target: { value: '72' } });
    advanceForm();
    fireEvent.change(screen.getByRole('textbox', { name: labels.nameLabel }), {
      target: { value: 'No kettle' },
    });
    advanceForm();

    expect(onDraft).toHaveBeenCalledWith({
      name: 'No kettle',
      version: { kind: 'all_grain', style_id: 'style-1', batch_volume_l: 20, efficiency_pct: 72 },
    });
  });

  it('does not ask for the efficiency when an equipment profile is selected', async () => {
    vi.mocked(listRecipeWizardOptions).mockResolvedValue(options);
    renderWizard();
    await completeWizardToReview('With kettle');
    expect(screen.queryByText(labels.efficiencyLabel)).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: labels.back }));
    expect(
      screen.queryByRole('spinbutton', { name: labels.efficiencyLabel }),
    ).not.toBeInTheDocument();
  });

  it('keeps the user on the target step when a target is invalid', async () => {
    vi.mocked(listRecipeWizardOptions).mockResolvedValue(options);
    renderWizard();
    await screen.findByRole('form', { name: labels.form });

    fireEvent.change(screen.getByRole('combobox', { name: labels.kindLabel }), {
      target: { value: 'all_grain' },
    });
    advanceForm();
    fireEvent.change(await screen.findByRole('combobox', { name: labels.equipmentLabel }), {
      target: { value: 'equipment-1' },
    });
    advanceForm();
    fireEvent.change(await screen.findByRole('combobox', { name: labels.styleGuideLabel }), {
      target: { value: 'guide-1' },
    });
    fireEvent.change(screen.getByRole('combobox', { name: labels.styleLabel }), {
      target: { value: 'style-1' },
    });
    advanceForm();
    fireEvent.change(await screen.findByRole('spinbutton', { name: labels.batchVolumeLabel }), {
      target: { value: '-1' },
    });
    advanceForm();

    expect(await screen.findByRole('alert')).toHaveTextContent(labels.errors.targetInvalid);
    expect(screen.getByRole('heading', { name: labels.steps.targets })).toBeInTheDocument();
  });

  it('reports an options API failure and retries the real loader', async () => {
    vi.mocked(listRecipeWizardOptions)
      .mockRejectedValueOnce(new Error('Network error'))
      .mockResolvedValueOnce(options);
    renderWizard();

    fireEvent.click(await screen.findByRole('button', { name: labels.retry }));

    expect(await screen.findByRole('combobox', { name: labels.kindLabel })).toBeInTheDocument();
    expect(listRecipeWizardOptions).toHaveBeenCalledTimes(2);
  });

  it('calls the host cancellation callback', async () => {
    vi.mocked(listRecipeWizardOptions).mockResolvedValue(options);
    const { onCancel } = renderWizard();

    fireEvent.click(screen.getByRole('button', { name: labels.cancel }));

    expect(onCancel).toHaveBeenCalledOnce();
  });

  it('resets the step and style selections after a workspace change', async () => {
    const nextOptions: RecipeWizardOptions = {
      equipment: [{ id: 'equipment-2', name: 'New kettle' } as Equipment],
      styleGuides: [{ id: 'guide-2', name: 'New guide' } as StyleGuide],
      styles: [{ id: 'style-2', guide_id: 'guide-2', name: 'New style' } as Style],
    };
    vi.mocked(listRecipeWizardOptions)
      .mockResolvedValueOnce(options)
      .mockResolvedValueOnce(nextOptions);
    const props = { labels, onDraft: vi.fn(), onCancel: vi.fn() };
    const { rerender } = render(<RecipeWizard workspaceId="workspace-1" {...props} />);

    await screen.findByRole('combobox', { name: labels.kindLabel });
    fireEvent.change(screen.getByRole('combobox', { name: labels.kindLabel }), {
      target: { value: 'all_grain' },
    });
    advanceForm();
    fireEvent.change(await screen.findByRole('combobox', { name: labels.equipmentLabel }), {
      target: { value: 'equipment-1' },
    });
    advanceForm();
    fireEvent.change(await screen.findByRole('combobox', { name: labels.styleGuideLabel }), {
      target: { value: 'guide-1' },
    });

    rerender(<RecipeWizard workspaceId="workspace-2" {...props} />);

    expect(await screen.findByRole('combobox', { name: labels.kindLabel })).toHaveValue('');
    expect(screen.getByRole('heading', { name: labels.steps.kind })).toBeInTheDocument();
    expect(
      screen.queryByRole('combobox', { name: labels.styleGuideLabel }),
    ).not.toBeInTheDocument();
    expect(screen.queryByRole('combobox', { name: labels.styleLabel })).not.toBeInTheDocument();
  });

  it('loads the new workspace options without emitting the previous draft', async () => {
    const nextOptions: RecipeWizardOptions = {
      equipment: [{ id: 'equipment-2', name: 'New kettle' } as Equipment],
      styleGuides: [{ id: 'guide-2', name: 'New guide' } as StyleGuide],
      styles: [{ id: 'style-2', guide_id: 'guide-2', name: 'New style' } as Style],
    };
    vi.mocked(listRecipeWizardOptions)
      .mockResolvedValueOnce(options)
      .mockResolvedValueOnce(nextOptions);
    const onDraft = vi.fn();
    const onCancel = vi.fn();
    const props = { labels, onDraft, onCancel };
    const { rerender } = render(<RecipeWizard workspaceId="workspace-1" {...props} />);

    await screen.findByRole('combobox', { name: labels.kindLabel });
    fireEvent.change(screen.getByRole('combobox', { name: labels.kindLabel }), {
      target: { value: 'all_grain' },
    });
    advanceForm();
    fireEvent.change(await screen.findByRole('combobox', { name: labels.equipmentLabel }), {
      target: { value: 'equipment-1' },
    });
    advanceForm();
    fireEvent.change(await screen.findByRole('combobox', { name: labels.styleGuideLabel }), {
      target: { value: 'guide-1' },
    });
    fireEvent.change(screen.getByRole('combobox', { name: labels.styleLabel }), {
      target: { value: 'style-1' },
    });
    advanceForm();
    advanceForm();
    fireEvent.change(await screen.findByRole('textbox', { name: labels.nameLabel }), {
      target: { value: 'House recipe' },
    });

    rerender(<RecipeWizard workspaceId="workspace-2" {...props} />);
    fireEvent.change(await screen.findByRole('combobox', { name: labels.kindLabel }), {
      target: { value: 'all_grain' },
    });
    advanceForm();

    const equipmentSelect = await screen.findByRole('combobox', { name: labels.equipmentLabel });
    expect(equipmentSelect).toHaveValue('');
    expect(within(equipmentSelect).getByRole('option', { name: 'New kettle' })).toHaveValue(
      'equipment-2',
    );
    expect(
      within(equipmentSelect).queryByRole('option', { name: 'Kettle' }),
    ).not.toBeInTheDocument();
    expect(onDraft).not.toHaveBeenCalled();
  });

  it('resets the full draft when the workspace changes at review', async () => {
    const nextOptions: RecipeWizardOptions = {
      equipment: [{ id: 'equipment-2', name: 'New kettle' } as Equipment],
      styleGuides: [{ id: 'guide-2', name: 'New guide' } as StyleGuide],
      styles: [{ id: 'style-2', guide_id: 'guide-2', name: 'New style' } as Style],
    };
    vi.mocked(listRecipeWizardOptions)
      .mockResolvedValueOnce(options)
      .mockResolvedValueOnce(nextOptions);
    const onDraft = vi.fn();
    const props = { labels, onDraft, onCancel: vi.fn() };
    const { rerender } = render(<RecipeWizard workspaceId="workspace-1" {...props} />);

    await completeWizardToReview('Old workspace recipe');
    expect(screen.getByRole('heading', { name: labels.steps.review })).toBeInTheDocument();

    rerender(<RecipeWizard workspaceId="workspace-2" {...props} />);

    expect(await screen.findByRole('combobox', { name: labels.kindLabel })).toHaveValue('');
    expect(screen.getByRole('heading', { name: labels.steps.kind })).toBeInTheDocument();
    expect(screen.queryByRole('textbox', { name: labels.nameLabel })).not.toBeInTheDocument();
    advanceForm();

    expect(await screen.findByRole('alert')).toHaveTextContent(labels.errors.kindRequired);
    expect(onDraft).not.toHaveBeenCalled();
  });

  it('emits one draft per host reset key', async () => {
    vi.mocked(listRecipeWizardOptions).mockResolvedValue(options);
    const onDraft = vi.fn();
    const props = { labels, onDraft, onCancel: vi.fn() };
    const { rerender } = render(<RecipeWizard workspaceId="workspace-1" resetKey={0} {...props} />);

    await completeWizardToReview('First recipe');
    const form = screen.getByRole('form', { name: labels.form });
    fireEvent.submit(form);
    fireEvent.submit(form);

    await waitFor(() => expect(onDraft).toHaveBeenCalledOnce());
    expect(screen.getByRole('button', { name: labels.createDraft })).toBeDisabled();

    rerender(<RecipeWizard workspaceId="workspace-1" resetKey={1} {...props} />);
    await completeWizardToReview('Second recipe');
    advanceForm();

    await waitFor(() => expect(onDraft).toHaveBeenCalledTimes(2));
    expect(onDraft).toHaveBeenLastCalledWith({
      name: 'Second recipe',
      version: {
        kind: 'all_grain',
        equipment_id: 'equipment-1',
        style_id: 'style-1',
      },
    });
  });

  it('uses native form submission for keyboard activation', async () => {
    vi.mocked(listRecipeWizardOptions).mockResolvedValue(options);
    renderWizard();

    const form = await screen.findByRole('form', { name: labels.form });
    fireEvent.submit(form);

    expect(await screen.findByRole('alert')).toHaveTextContent(labels.errors.kindRequired);
  });
});
