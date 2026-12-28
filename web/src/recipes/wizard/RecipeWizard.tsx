import { useEffect, useId, useRef, useState, type FormEvent, type ReactNode } from 'react';
import type { components } from '../../../../sozlesme/istemci/typescript/src/schema';
import { StateView } from '../../kit';
import { listRecipeWizardOptions, type RecipeWizardOptions } from './api';
import './recipeWizard.css';
import { WIZARD_STEPS, type WizardProgress, type WizardStep, type WizardTargets } from './progress';
import {
  DescList,
  Detail,
  Form,
  Heading,
  Input,
  Label,
  List,
  ListItem,
  Option,
  SelectBox,
  Term,
  TextLink,
} from '../../kit/Elements/Elements';
import { Button } from '../../kit/Button/Button';

const RECIPE_KINDS = [
  'all_grain',
  'extract',
  'partial_mash',
  'cider',
  'mead',
  'wine',
  'seltzer',
] as const satisfies readonly NonNullable<components['schemas']['VersionInput']['kind']>[];

export type RecipeKind = (typeof RECIPE_KINDS)[number];
export type NewRecipe = components['schemas']['NewRecipe'];

type Step = WizardStep;

const STEPS: readonly Step[] = WIZARD_STEPS;

export interface RecipeWizardLabels {
  title: string;
  description: string;
  form: string;
  progress: string;
  steps: Record<Step, string>;
  kindLabel: string;
  kindDescription: string;
  kindOptions: Record<RecipeKind, string>;
  equipmentLabel: string;
  noEquipment: string;
  addEquipment: string;
  styleGuideLabel: string;
  styleLabel: string;
  batchVolumeLabel: string;
  efficiencyLabel: string;
  efficiencyHint: string;
  bitternessLabel: string;
  colorLabel: string;
  noStyleGuides: string;
  noStyles: string;
  selectPlaceholder: string;
  targetsDescription: string;
  originalGravityLabel: string;
  nameLabel: string;
  reviewEmptyValue: string;
  loading: string;
  loadErrorTitle: string;
  loadErrorDescription: string;
  retry: string;
  cancel: string;
  back: string;
  next: string;
  createDraft: string;
  errors: {
    kindRequired: string;
    equipmentRequired: string;
    styleGuideRequired: string;
    styleRequired: string;
    batchVolumeRequired: string;
    efficiencyRequired: string;
    efficiencyRange: string;
    targetInvalid: string;
    nameRequired: string;
  };
}

export interface RecipeWizardProps {
  workspaceId: string;
  resetKey?: number;
  labels: RecipeWizardLabels;
  onDraft: (draft: NewRecipe) => void;
  onCancel: () => void;
  /** A half-finished wizard to continue (E60). */
  initial?: WizardProgress | null;
  /** The values after each change, so that the host can keep a draft. */
  onProgress?: (progress: WizardProgress) => void;
}

type Targets = WizardTargets;

type LoadState =
  | { workspaceId: string; kind: 'loading' }
  | { workspaceId: string; kind: 'error' }
  | { workspaceId: string; kind: 'ready'; options: RecipeWizardOptions };

function parseOptionalNumber(value: string): number | undefined {
  if (value.trim() === '') return undefined;
  const number = Number(value);
  return Number.isFinite(number) ? number : undefined;
}

function buildDraft(
  name: string,
  kind: RecipeKind,
  equipmentId: string,
  styleId: string,
  targets: Targets,
): NewRecipe {
  const batchVolume = parseOptionalNumber(targets.batchVolume);
  // The equipment profile gives the efficiency; without a profile the user enters it.
  const efficiency = equipmentId ? undefined : parseOptionalNumber(targets.efficiency);
  const originalGravity = parseOptionalNumber(targets.originalGravity);
  const bitterness = parseOptionalNumber(targets.bitterness);
  const color = parseOptionalNumber(targets.color);

  return {
    name: name.trim(),
    version: {
      kind,
      ...(equipmentId ? { equipment_id: equipmentId } : {}),
      ...(styleId ? { style_id: styleId } : {}),
      ...(batchVolume !== undefined ? { batch_volume_l: batchVolume } : {}),
      ...(efficiency !== undefined ? { efficiency_pct: efficiency } : {}),
      ...(originalGravity !== undefined ? { target_og_sg: originalGravity } : {}),
      ...(bitterness !== undefined ? { target_ibu: bitterness } : {}),
      ...(color !== undefined ? { target_srm: color } : {}),
    },
  };
}

export function RecipeWizard(props: RecipeWizardProps) {
  const { workspaceId, resetKey = 0 } = props;
  return <RecipeWizardSession key={JSON.stringify([workspaceId, resetKey])} {...props} />;
}

function RecipeWizardSession({
  workspaceId,
  labels,
  onDraft,
  onCancel,
  initial,
  onProgress,
}: RecipeWizardProps) {
  const titleId = useId();
  const errorId = useId();
  const { batchVolumeLabel, bitternessLabel, colorLabel } = labels;
  const [retry, setRetry] = useState(0);
  const [loadState, setLoadState] = useState<LoadState>({ workspaceId, kind: 'loading' });
  const [step, setStep] = useState<Step>(initial?.step ?? 'kind');
  const [kind, setKind] = useState<RecipeKind | ''>(
    RECIPE_KINDS.find((item) => item === initial?.kind) ?? '',
  );
  const [equipmentId, setEquipmentId] = useState(initial?.equipmentId ?? '');
  const [styleGuideId, setStyleGuideId] = useState(initial?.styleGuideId ?? '');
  const [styleId, setStyleId] = useState(initial?.styleId ?? '');
  const [name, setName] = useState(initial?.name ?? '');
  const [targets, setTargets] = useState<Targets>(
    initial?.targets ?? {
      batchVolume: '',
      efficiency: '',
      originalGravity: '',
      bitterness: '',
      color: '',
    },
  );
  const [error, setError] = useState('');
  const [draftHandedOff, setDraftHandedOff] = useState(false);
  const draftHandoffStarted = useRef(false);

  useEffect(() => {
    onProgress?.({ step, kind, equipmentId, styleGuideId, styleId, name, targets });
  }, [onProgress, step, kind, equipmentId, styleGuideId, styleId, name, targets]);

  useEffect(() => {
    const controller = new AbortController();
    listRecipeWizardOptions(workspaceId, controller.signal).then(
      (options) => {
        if (!controller.signal.aborted) setLoadState({ workspaceId, kind: 'ready', options });
      },
      () => {
        if (!controller.signal.aborted) setLoadState({ workspaceId, kind: 'error' });
      },
    );
    return () => controller.abort();
  }, [workspaceId, retry]);

  const currentLoadState: LoadState =
    loadState.workspaceId === workspaceId ? loadState : { workspaceId, kind: 'loading' };
  const currentStepIndex = STEPS.indexOf(step);
  const options = currentLoadState.kind === 'ready' ? currentLoadState.options : null;
  const selectedEquipmentId = options?.equipment.some((item) => item.id === equipmentId)
    ? equipmentId
    : '';
  const selectedStyleGuideId = options?.styleGuides.some((guide) => guide.id === styleGuideId)
    ? styleGuideId
    : '';
  const currentStyles =
    options?.styles.filter((style) => style.guide_id === selectedStyleGuideId) ?? [];
  const selectedStyleId = currentStyles.some((style) => style.id === styleId) ? styleId : '';
  const currentEquipment = options?.equipment.find((item) => item.id === selectedEquipmentId);
  const currentStyleGuide = options?.styleGuides.find((guide) => guide.id === selectedStyleGuideId);
  const currentStyle = currentStyles.find((item) => item.id === selectedStyleId);
  const errorReference = error ? errorId : undefined;
  const volumeOnlyError = error === labels.errors.batchVolumeRequired;
  const efficiencyOnlyError =
    error === labels.errors.efficiencyRequired || error === labels.errors.efficiencyRange;
  const sharedTargetError = Boolean(error) && !volumeOnlyError && !efficiencyOnlyError;

  function validate(): string {
    if (step === 'kind' && !kind) return labels.errors.kindRequired;
    if (step === 'equipment' && options && options.equipment.length > 0 && !currentEquipment) {
      return labels.errors.equipmentRequired;
    }
    if (step === 'style' && options) {
      if (options.styleGuides.length > 0 && !currentStyleGuide) {
        return labels.errors.styleGuideRequired;
      }
      if (currentStyleGuide && currentStyles.length > 0 && !currentStyle) {
        return labels.errors.styleRequired;
      }
    }
    if (step === 'targets') {
      const entries: [string, number | undefined, boolean][] = [
        [targets.batchVolume, parseOptionalNumber(targets.batchVolume), true],
        [targets.originalGravity, parseOptionalNumber(targets.originalGravity), true],
        [targets.bitterness, parseOptionalNumber(targets.bitterness), false],
        [targets.color, parseOptionalNumber(targets.color), false],
      ];
      if (
        entries.some(([raw, parsed, strictlyPositive]) => {
          if (raw.trim() === '') return false;
          return parsed === undefined || (strictlyPositive ? parsed <= 0 : parsed < 0);
        })
      ) {
        return labels.errors.targetInvalid;
      }
      if (!currentEquipment) {
        // The server takes both values from the equipment profile. Without one they are required.
        if (targets.batchVolume.trim() === '') return labels.errors.batchVolumeRequired;
        if (targets.efficiency.trim() === '') return labels.errors.efficiencyRequired;
        const efficiency = parseOptionalNumber(targets.efficiency);
        if (efficiency === undefined || efficiency < 0 || efficiency > 100) {
          return labels.errors.efficiencyRange;
        }
      }
    }
    if (step === 'review' && !name.trim()) return labels.errors.nameRequired;
    return '';
  }

  function submit(event: FormEvent<HTMLFormElement>): void {
    event.preventDefault();
    const validationError = validate();
    setError(validationError);
    if (validationError) return;

    if (step === 'review' && options) {
      if (options.equipment.length > 0 && !currentEquipment) {
        setStep('equipment');
        setError(labels.errors.equipmentRequired);
        return;
      }
      if (options.styleGuides.length > 0 && !currentStyleGuide) {
        setStep('style');
        setError(labels.errors.styleGuideRequired);
        return;
      }
      if (currentStyleGuide && currentStyles.length > 0 && !currentStyle) {
        setStep('style');
        setError(labels.errors.styleRequired);
        return;
      }
    }

    if (currentStepIndex < STEPS.length - 1) {
      setStep(STEPS[currentStepIndex + 1]!);
      return;
    }

    if (kind && !draftHandoffStarted.current) {
      draftHandoffStarted.current = true;
      setDraftHandedOff(true);
      onDraft(buildDraft(name, kind, selectedEquipmentId, selectedStyleId, targets));
    }
  }

  function updateTarget(field: keyof Targets, value: string): void {
    setTargets((current) => ({ ...current, [field]: value }));
    setError('');
  }

  function renderStep(): ReactNode {
    if (!options) return null;

    if (step === 'kind') {
      return (
        <div className="recipe-wizard__field">
          <Label htmlFor={`${titleId}-kind`}>{labels.kindLabel}</Label>
          <p id={`${titleId}-kind-description`}>{labels.kindDescription}</p>
          <SelectBox
            id={`${titleId}-kind`}
            value={kind}
            aria-describedby={`${titleId}-kind-description${error ? ` ${errorId}` : ''}`}
            aria-errormessage={errorReference}
            aria-invalid={Boolean(error)}
            onChange={(event) => {
              setKind(event.target.value as RecipeKind | '');
              setError('');
            }}
          >
            <Option value="">{labels.selectPlaceholder}</Option>
            {RECIPE_KINDS.map((recipeKind) => (
              <Option key={recipeKind} value={recipeKind}>
                {labels.kindOptions[recipeKind]}
              </Option>
            ))}
          </SelectBox>
        </div>
      );
    }

    if (step === 'equipment') {
      return (
        <div className="recipe-wizard__field">
          <Label htmlFor={`${titleId}-equipment`}>{labels.equipmentLabel}</Label>
          {options.equipment.length === 0 ? (
            <>
              <p>{labels.noEquipment}</p>
              <TextLink className="recipe-wizard__link" href="#/settings/equipment">
                {labels.addEquipment}
              </TextLink>
            </>
          ) : (
            <SelectBox
              id={`${titleId}-equipment`}
              value={selectedEquipmentId}
              aria-errormessage={errorReference}
              aria-invalid={Boolean(error)}
              onChange={(event) => {
                setEquipmentId(event.target.value);
                setError('');
              }}
            >
              <Option value="">{labels.selectPlaceholder}</Option>
              {options.equipment.map((item) => (
                <Option key={item.id} value={item.id}>
                  {item.name ?? item.id}
                </Option>
              ))}
            </SelectBox>
          )}
        </div>
      );
    }

    if (step === 'style') {
      return (
        <div className="recipe-wizard__fields">
          <div className="recipe-wizard__field">
            <Label htmlFor={`${titleId}-style-guide`}>{labels.styleGuideLabel}</Label>
            {options.styleGuides.length === 0 ? (
              <p>{labels.noStyleGuides}</p>
            ) : (
              <SelectBox
                id={`${titleId}-style-guide`}
                value={selectedStyleGuideId}
                aria-errormessage={errorReference}
                aria-invalid={Boolean(error)}
                onChange={(event) => {
                  setStyleGuideId(event.target.value);
                  setStyleId('');
                  setError('');
                }}
              >
                <Option value="">{labels.selectPlaceholder}</Option>
                {options.styleGuides.map((guide) => (
                  <Option key={guide.id} value={guide.id}>
                    {guide.name}
                  </Option>
                ))}
              </SelectBox>
            )}
          </div>
          {selectedStyleGuideId && (
            <div className="recipe-wizard__field">
              <Label htmlFor={`${titleId}-style`}>{labels.styleLabel}</Label>
              {currentStyles.length === 0 ? (
                <p>{labels.noStyles}</p>
              ) : (
                <SelectBox
                  id={`${titleId}-style`}
                  value={selectedStyleId}
                  aria-errormessage={errorReference}
                  aria-invalid={Boolean(error)}
                  onChange={(event) => {
                    setStyleId(event.target.value);
                    setError('');
                  }}
                >
                  <Option value="">{labels.selectPlaceholder}</Option>
                  {currentStyles.map((style) => (
                    <Option key={style.id} value={style.id}>
                      {style.code ? `${style.code} · ${style.name}` : style.name}
                    </Option>
                  ))}
                </SelectBox>
              )}
            </div>
          )}
        </div>
      );
    }

    if (step === 'targets') {
      return (
        <div>
          <p>{labels.targetsDescription}</p>
          {!currentEquipment && <p id={`${titleId}-base-hint`}>{labels.efficiencyHint}</p>}
          <div className="recipe-wizard__fields recipe-wizard__targets">
            <Label className="recipe-wizard__field" htmlFor={`${titleId}-volume`}>
              {batchVolumeLabel}
              <Input
                id={`${titleId}-volume`}
                type="number"
                min="0"
                step="any"
                value={targets.batchVolume}
                aria-required={!currentEquipment}
                aria-describedby={currentEquipment ? undefined : `${titleId}-base-hint`}
                aria-errormessage={volumeOnlyError || sharedTargetError ? errorId : undefined}
                aria-invalid={volumeOnlyError || sharedTargetError}
                onChange={(event) => updateTarget('batchVolume', event.target.value)}
              />
            </Label>
            {!currentEquipment && (
              <Label className="recipe-wizard__field" htmlFor={`${titleId}-efficiency`}>
                {labels.efficiencyLabel}
                <Input
                  id={`${titleId}-efficiency`}
                  type="number"
                  min="0"
                  max="100"
                  step="any"
                  value={targets.efficiency}
                  aria-required
                  aria-describedby={`${titleId}-base-hint`}
                  aria-errormessage={efficiencyOnlyError ? errorId : undefined}
                  aria-invalid={efficiencyOnlyError}
                  onChange={(event) => updateTarget('efficiency', event.target.value)}
                />
              </Label>
            )}
            <Label className="recipe-wizard__field" htmlFor={`${titleId}-og`}>
              {labels.originalGravityLabel}
              <Input
                id={`${titleId}-og`}
                type="number"
                min="0"
                step="any"
                value={targets.originalGravity}
                aria-errormessage={sharedTargetError ? errorId : undefined}
                aria-invalid={sharedTargetError}
                onChange={(event) => updateTarget('originalGravity', event.target.value)}
              />
            </Label>
            <Label className="recipe-wizard__field" htmlFor={`${titleId}-ibu`}>
              {bitternessLabel}
              <Input
                id={`${titleId}-ibu`}
                type="number"
                min="0"
                step="any"
                value={targets.bitterness}
                aria-errormessage={sharedTargetError ? errorId : undefined}
                aria-invalid={sharedTargetError}
                onChange={(event) => updateTarget('bitterness', event.target.value)}
              />
            </Label>
            <Label className="recipe-wizard__field" htmlFor={`${titleId}-color`}>
              {colorLabel}
              <Input
                id={`${titleId}-color`}
                type="number"
                min="0"
                step="any"
                value={targets.color}
                aria-errormessage={sharedTargetError ? errorId : undefined}
                aria-invalid={sharedTargetError}
                onChange={(event) => updateTarget('color', event.target.value)}
              />
            </Label>
          </div>
        </div>
      );
    }

    return (
      <div className="recipe-wizard__fields">
        <div className="recipe-wizard__field">
          <Label htmlFor={`${titleId}-name`}>{labels.nameLabel}</Label>
          <Input
            id={`${titleId}-name`}
            maxLength={200}
            value={name}
            aria-errormessage={errorReference}
            aria-invalid={Boolean(error)}
            onChange={(event) => {
              setName(event.target.value);
              setError('');
            }}
          />
        </div>
        <DescList className="recipe-wizard__summary">
          <div>
            <Term>{labels.kindLabel}</Term>
            <Detail>{kind ? labels.kindOptions[kind] : labels.reviewEmptyValue}</Detail>
          </div>
          <div>
            <Term>{labels.equipmentLabel}</Term>
            <Detail>{currentEquipment?.name ?? labels.reviewEmptyValue}</Detail>
          </div>
          <div>
            <Term>{labels.styleLabel}</Term>
            <Detail>{currentStyle?.name ?? labels.reviewEmptyValue}</Detail>
          </div>
          <div>
            <Term>{batchVolumeLabel}</Term>
            <Detail>{targets.batchVolume || labels.reviewEmptyValue}</Detail>
          </div>
          {!currentEquipment && (
            <div>
              <Term>{labels.efficiencyLabel}</Term>
              <Detail>{targets.efficiency || labels.reviewEmptyValue}</Detail>
            </div>
          )}
          <div>
            <Term>{labels.originalGravityLabel}</Term>
            <Detail>{targets.originalGravity || labels.reviewEmptyValue}</Detail>
          </div>
          <div>
            <Term>{bitternessLabel}</Term>
            <Detail>{targets.bitterness || labels.reviewEmptyValue}</Detail>
          </div>
          <div>
            <Term>{colorLabel}</Term>
            <Detail>{targets.color || labels.reviewEmptyValue}</Detail>
          </div>
        </DescList>
      </div>
    );
  }

  return (
    <section className="recipe-wizard" aria-labelledby={titleId} data-state={currentLoadState.kind}>
      <header className="recipe-wizard__header">
        <div>
          <Heading level={1} id={titleId}>
            {labels.title}
          </Heading>
          <p>{labels.description}</p>
        </div>
        <Button
          variant="secondary"
          type="button"
          className="recipe-wizard__secondary"
          onClick={onCancel}
        >
          {labels.cancel}
        </Button>
      </header>

      {currentLoadState.kind === 'loading' && <StateView kind="loading" title={labels.loading} />}
      {currentLoadState.kind === 'error' && (
        <StateView
          kind="error"
          title={labels.loadErrorTitle}
          description={labels.loadErrorDescription}
          action={
            <Button
              variant="secondary"
              type="button"
              onClick={() => {
                setLoadState({ workspaceId, kind: 'loading' });
                setRetry((current) => current + 1);
              }}
            >
              {labels.retry}
            </Button>
          }
        />
      )}
      {currentLoadState.kind === 'ready' && (
        <Form aria-label={labels.form} className="recipe-wizard__form" onSubmit={submit} noValidate>
          <List ordered className="recipe-wizard__progress" aria-label={labels.progress}>
            {STEPS.map((item, index) => (
              <ListItem key={item} aria-current={item === step ? 'step' : undefined}>
                <span aria-hidden="true">{index + 1}</span>
                <span>{labels.steps[item]}</span>
              </ListItem>
            ))}
          </List>
          <section className="recipe-wizard__step" aria-labelledby={`${titleId}-step`}>
            <Heading level={2} id={`${titleId}-step`}>
              {labels.steps[step]}
            </Heading>
            {error && (
              <p id={errorId} className="recipe-wizard__error" role="alert">
                {error}
              </p>
            )}
            {renderStep()}
          </section>
          <footer className="recipe-wizard__actions">
            <Button
              variant="secondary"
              type="button"
              className="recipe-wizard__secondary"
              onClick={() => {
                setError('');
                setStep(STEPS[currentStepIndex - 1]!);
              }}
              isDisabled={currentStepIndex === 0}
            >
              {labels.back}
            </Button>
            <Button
              variant="primary"
              type="submit"
              className="recipe-wizard__primary"
              isDisabled={draftHandedOff}
            >
              {step === 'review' ? labels.createDraft : labels.next}
            </Button>
          </footer>
        </Form>
      )}
    </section>
  );
}
