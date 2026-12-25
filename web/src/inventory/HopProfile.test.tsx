import { render, screen } from '@testing-library/react';
import { beforeEach, expect, it } from 'vitest';
import { setLocale } from '../i18n/locale';
import type { Ingredient } from './api';
import { HopProfile } from './HopProfile';

function show(detail: object) {
  render(<HopProfile detail={detail as Ingredient['detail']} />);
}

const citra = {
  alpha_pct: 12.7,
  alpha_min_pct: 11,
  alpha_max_pct: 14.3,
  total_oil_min_ml_per_100g: null,
  total_oil_max_ml_per_100g: 2.8,
  myrcene_pct: 47.3,
  humulene_pct: 10.6,
  aroma: ['grapefruit', 'stone_fruit'],
};

beforeEach(() => setLocale('en'));

it('shows the alpha range, the oils and the aroma', () => {
  show(citra);
  expect(screen.getByText('11–14.3%')).toBeInTheDocument();
  expect(screen.getByText('up to 2.8 mL/100 g')).toBeInTheDocument();
  expect(screen.getByText('Oil shares: Myrcene 47.3%, Humulene 10.6%')).toBeInTheDocument();
  expect(screen.getByText('grapefruit, stone fruit')).toBeInTheDocument();
});

it('uses the Turkish texts and number format', () => {
  setLocale('tr');
  show({ ...citra, total_oil_min_ml_per_100g: 2.2 });
  expect(screen.getByText('%11–14,3')).toBeInTheDocument();
  expect(screen.getByText('2,2–2,8 mL/100 g')).toBeInTheDocument();
  expect(screen.getByText('greyfurt, sert çekirdekli meyve')).toBeInTheDocument();
});

it('shows one value when both limits are equal', () => {
  show({ total_oil_min_ml_per_100g: 1.1, total_oil_max_ml_per_100g: 1.1 });
  expect(screen.getByText('1.1 mL/100 g')).toBeInTheDocument();
});

it('says so when the source gives nothing, and shows no alpha range', () => {
  show({ alpha_pct: 5.5, aroma: null });
  expect(screen.getAllByText('The source gives no data.')).toHaveLength(2);
  expect(screen.queryByText('Alpha acid')).not.toBeInTheDocument();
});
