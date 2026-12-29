import { resolveLocale, type Locale } from '../i18n/catalog';

type StepKind = 'prepare' | 'mash_step' | 'boil' | 'cool' | 'pitch' | 'ferment' | 'package';

/** The names that the server writes when it plans the brew day (`plan_steps`). */
const SERVER_NAMES: Record<Exclude<StepKind, 'mash_step'>, string> = {
  prepare: 'Prepare equipment',
  boil: 'Boil',
  cool: 'Cool and transfer',
  pitch: 'Pitch yeast',
  ferment: 'Fermentation',
  package: 'Package',
};
const SERVER_MASH_NAME = /^Mash step (\d+): (-?\d+(?:\.\d+)?) C$/;

interface StepNameText {
  names: Record<Exclude<StepKind, 'mash_step'>, string>;
  mash: string;
  mashStep: (number: string, temperature: string) => string;
}

const text: Record<Locale, StepNameText> = {
  en: {
    names: SERVER_NAMES,
    mash: 'Mash step',
    mashStep: (number, temperature) => `Mash step ${number}: ${temperature}\u00a0°C`,
  },
  tr: {
    names: {
      prepare: 'Ekipmanı hazırla',
      boil: 'Kaynatma',
      cool: 'Soğutma ve aktarma',
      pitch: 'Maya ekleme',
      ferment: 'Fermantasyon',
      package: 'Paketleme',
    },
    mash: 'Mash adımı',
    mashStep: (number, temperature) => `Mash adımı ${number}: ${temperature}\u00a0°C`,
  },
};

const plainKinds = Object.keys(SERVER_NAMES) as Exclude<StepKind, 'mash_step'>[];

/**
 * Name of a batch step in the interface language. Only the names that the server generates are
 * translated; any other stored name stays unchanged. `kind` is optional because some server
 * views send only the name of the next step. A step without a name shows the name of its kind.
 */
export function batchStepName(
  step: { name?: string | null; kind?: string | null },
  locale: Locale = resolveLocale(),
): string {
  const labels = text[locale];
  const name = step.name ?? '';
  const mash = SERVER_MASH_NAME.exec(name);
  if (mash && (step.kind == null || step.kind === 'mash_step')) {
    const temperature = new Intl.NumberFormat(locale).format(Number(mash[2]));
    return labels.mashStep(mash[1]!, temperature);
  }
  const kind = plainKinds.find((candidate) =>
    name === '' ? candidate === step.kind : name === SERVER_NAMES[candidate],
  );
  if (kind && (step.kind == null || step.kind === kind)) return labels.names[kind];
  if (name === '' && step.kind === 'mash_step') return labels.mash;
  return name;
}
