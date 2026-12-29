import { expect, it } from 'vitest';
import { batchStepName } from './stepNames';

it.each([
  ['prepare', 'Prepare equipment', 'Ekipmanı hazırla'],
  ['boil', 'Boil', 'Kaynatma'],
  ['cool', 'Cool and transfer', 'Soğutma ve aktarma'],
  ['pitch', 'Pitch yeast', 'Maya ekleme'],
  ['ferment', 'Fermentation', 'Fermantasyon'],
  ['package', 'Package', 'Paketleme'],
])('names the planned %s step in both languages', (kind, name, turkish) => {
  expect(batchStepName({ kind, name }, 'tr')).toBe(turkish);
  expect(batchStepName({ kind, name }, 'en')).toBe(name);
  // Some server views send only the name.
  expect(batchStepName({ name }, 'tr')).toBe(turkish);
  expect(batchStepName({ kind, name: '' }, 'tr')).toBe(turkish);
});

it('keeps the number and the temperature of a mash step', () => {
  const step = { kind: 'mash_step', name: 'Mash step 2: 66.5 C' };
  expect(batchStepName(step, 'tr')).toBe('Mash adımı 2: 66,5\u00a0°C');
  expect(batchStepName(step, 'en')).toBe('Mash step 2: 66.5\u00a0°C');
  expect(batchStepName({ kind: 'mash_step', name: '' }, 'tr')).toBe('Mash adımı');
});

it('does not change a name that the server did not generate', () => {
  expect(batchStepName({ kind: 'boil', name: 'Long boil' }, 'tr')).toBe('Long boil');
  expect(batchStepName({ kind: 'dry_hop', name: 'Boil' }, 'tr')).toBe('Boil');
  expect(batchStepName({ name: 'Dry hop' }, 'tr')).toBe('Dry hop');
  expect(batchStepName({}, 'tr')).toBe('');
});
