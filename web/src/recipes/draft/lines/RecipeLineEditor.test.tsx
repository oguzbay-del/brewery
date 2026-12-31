import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { useState } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { RecipeLineSections, VersionInput } from '../api';
import { searchIngredients, type Ingredient } from './api';
import { lineFromIngredient, RecipeLineEditor, SECTIONS } from './RecipeLineEditor';
import { lineEditorText } from './text';

vi.mock('./api', () => ({ searchIngredients: vi.fn() }));

const text = lineEditorText('en');

function Host({
  initial,
  onChange,
  disabled = false,
}: {
  initial: VersionInput;
  onChange: (sections: RecipeLineSections) => void;
  disabled?: boolean;
}) {
  const [draft, setDraft] = useState<VersionInput>(initial);
  return (
    <RecipeLineEditor
      workspaceId="ws-1"
      draft={draft}
      disabled={disabled}
      text={text}
      onChange={(sections) => {
        onChange(sections);
        setDraft((current) => ({ ...current, ...sections }));
      }}
    />
  );
}

function lastCall(mock: ReturnType<typeof vi.fn>): RecipeLineSections {
  const calls = mock.mock.calls;
  return calls[calls.length - 1]?.[0] as RecipeLineSections;
}

beforeEach(() => {
  vi.mocked(searchIngredients).mockReset();
});

afterEach(() => {
  cleanup();
});

describe('RecipeLineEditor', () => {
  it('adds, edits and removes a fermentable line', () => {
    const onChange = vi.fn();
    render(<Host initial={{}} onChange={onChange} />);

    fireEvent.click(screen.getByRole('button', { name: `${text.addLine}: ${text.fermentables}` }));
    expect(lastCall(onChange)).toEqual({ fermentables: [{ amount_kg: 0, grain_type: 'grain' }] });

    const line = screen.getByRole('group', { name: text.lineLabel(text.fermentables, 1) });
    fireEvent.change(within(line).getByRole('textbox', { name: text.name }), {
      target: { value: 'Pale malt' },
    });
    fireEvent.change(within(line).getByRole('textbox', { name: text.amountKg }), {
      target: { value: '4,5' },
    });
    fireEvent.change(within(line).getByRole('combobox', { name: text.usage }), {
      target: { value: 'mash' },
    });
    expect(lastCall(onChange)).toEqual({
      fermentables: [{ amount_kg: 4.5, grain_type: 'grain', name: 'Pale malt', usage: 'mash' }],
    });

    fireEvent.click(
      within(line).getByRole('button', {
        name: `${text.removeLine}: ${text.lineLabel(text.fermentables, 1)}`,
      }),
    );
    expect(lastCall(onChange)).toEqual({ fermentables: [] });
  });

  it('offers the grain types of the contract and saves the selected one', () => {
    const onChange = vi.fn();
    render(<Host initial={{}} onChange={onChange} />);

    fireEvent.click(screen.getByRole('button', { name: `${text.addLine}: ${text.fermentables}` }));
    const select = screen.getByRole('combobox', { name: text.grainType });
    expect(select).toHaveValue('grain');
    expect(
      within(select)
        .getAllByRole('option')
        .map((option) => (option as HTMLOptionElement).value),
    ).toEqual([
      'grain',
      'extract',
      'sugar',
      'adjunct',
      'dry_extract',
      'fruit',
      'juice',
      'honey',
      'acid',
    ]);
    fireEvent.change(select, { target: { value: 'honey' } });
    expect(lastCall(onChange)).toEqual({ fermentables: [{ amount_kg: 0, grain_type: 'honey' }] });
  });

  it('keeps line ids and the properties that the form does not show', () => {
    const onChange = vi.fn();
    render(
      <Host
        initial={{
          hops: [
            {
              id: '0192f1c0-7a3b-7000-8000-000000000001',
              name: 'Cascade',
              amount_kg: 0.03,
              whirlpool_temp_c: 80,
              usage: 'whirlpool',
            },
          ],
        }}
        onChange={onChange}
      />,
    );
    const line = screen.getByRole('group', { name: text.lineLabel(text.hops, 1) });
    fireEvent.change(within(line).getByRole('textbox', { name: text.alphaPct }), {
      target: { value: '5.5' },
    });
    expect(lastCall(onChange)).toEqual({
      hops: [
        {
          id: '0192f1c0-7a3b-7000-8000-000000000001',
          name: 'Cascade',
          amount_kg: 0.03,
          whirlpool_temp_c: 80,
          usage: 'whirlpool',
          alpha_pct: 5.5,
        },
      ],
    });
  });

  it('does not send an invalid or missing required amount', () => {
    const onChange = vi.fn();
    render(
      <Host initial={{ miscs: [{ name: 'Irish moss', amount: 0.005 }] }} onChange={onChange} />,
    );
    const line = screen.getByRole('group', { name: text.lineLabel(text.miscs, 1) });
    const amount = within(line).getByRole('textbox', { name: text.amount });

    fireEvent.change(amount, { target: { value: 'abc' } });
    fireEvent.change(amount, { target: { value: '' } });

    expect(onChange).not.toHaveBeenCalled();
    expect(amount).toHaveAttribute('aria-invalid', 'true');
    expect(within(line).getByText(text.numberInvalid)).toBeInTheDocument();
  });

  it('adds a yeast line from the library', async () => {
    const ingredient = {
      id: 'ing-1',
      kind: 'yeast',
      name: 'US-05',
      source: 'library',
      detail: {
        form: 'dry',
        min_attenuation_pct: 78,
        max_attenuation_pct: 82,
        flocculation: 'medium',
      },
    } as unknown as Ingredient;
    vi.mocked(searchIngredients).mockResolvedValue({ items: [ingredient], next_cursor: null });
    const onChange = vi.fn();
    render(<Host initial={{}} onChange={onChange} />);

    fireEvent.change(screen.getByRole('searchbox', { name: `${text.search}: ${text.yeasts}` }), {
      target: { value: 'us-0' },
    });
    fireEvent.click(await screen.findByRole('button', { name: text.addFromLibrary('US-05') }));

    expect(searchIngredients).toHaveBeenCalledWith('ws-1', 'yeast', 'us-0', expect.anything());
    expect(lastCall(onChange)).toEqual({
      yeasts: [
        {
          name: 'US-05',
          ingredient_id: 'ing-1',
          form: 'dry',
          min_attenuation_pct: 78,
          max_attenuation_pct: 82,
        },
      ],
    });
  });

  it('shows the search error and the empty result', async () => {
    vi.mocked(searchIngredients)
      .mockRejectedValueOnce(new Error('down'))
      .mockResolvedValueOnce({ items: [], next_cursor: null });
    render(<Host initial={{}} onChange={vi.fn()} />);
    const search = screen.getByRole('searchbox', { name: `${text.search}: ${text.hops}` });

    fireEvent.change(search, { target: { value: 'cas' } });
    expect(await screen.findByText(text.searchFailed)).toBeInTheDocument();

    fireEvent.change(search, { target: { value: 'casc' } });
    expect(await screen.findByText(text.noResults)).toBeInTheDocument();
  });

  it('disables every control when the editor is read only', () => {
    render(<Host initial={{ fermentables: [{ amount_kg: 1 }] }} onChange={vi.fn()} disabled />);
    for (const button of screen.getAllByRole('button')) expect(button).toBeDisabled();
    for (const box of screen.getAllByRole('textbox')) expect(box).toBeDisabled();
  });
});

describe('lineFromIngredient', () => {
  it('uses the default usage of a misc when the usage is valid', () => {
    const spec = SECTIONS.find((section) => section.key === 'miscs');
    if (!spec) throw new Error('misc section');
    const line = lineFromIngredient(spec, {
      id: 'ing-2',
      name: 'Whirlfloc',
      detail: { default_usage: 'boil', is_liquid: false, misc_kind: 'fining' },
    } as unknown as Ingredient);
    expect(line).toEqual({
      amount: 0,
      name: 'Whirlfloc',
      ingredient_id: 'ing-2',
      is_liquid: false,
      usage: 'boil',
    });
  });
});
