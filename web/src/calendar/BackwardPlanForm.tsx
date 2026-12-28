import { useEffect, useState, type FormEvent } from 'react';
import { resolveLocale } from '../i18n/catalog';
import { formatDay } from '../i18n/dates';
import { createBackwardPlan, listPlanRecipes } from './api';
import type { BackwardPlanResult } from './api';
import type { CalendarText } from './text';
import {
  DescList,
  Detail,
  Form,
  Heading,
  Input,
  Label,
  Option,
  SelectBox,
  Term,
} from '../kit/Elements/Elements';
import { Button } from '../kit/Button/Button';

type Recipes =
  | { workspaceId: string; kind: 'error' }
  | { workspaceId: string; kind: 'ready'; versions: { id: string; label: string }[] };

interface Props {
  workspaceId: string;
  strings: CalendarText;
}

export default function BackwardPlanForm({ workspaceId, strings }: Props) {
  const [recipeVersionId, setRecipeVersionId] = useState('');
  const [readyDate, setReadyDate] = useState('');
  const [result, setResult] = useState<BackwardPlanResult | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const [recipes, setRecipes] = useState<Recipes | null>(null);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    const controller = new AbortController();
    listPlanRecipes(workspaceId, controller.signal).then(
      (items) => {
        if (controller.signal.aborted) return;
        const versions = items.flatMap((recipe) => [
          ...(recipe.approved_version_id
            ? [{ id: recipe.approved_version_id, label: strings.approvedVersion(recipe.name) }]
            : []),
          ...(recipe.draft_version_id
            ? [{ id: recipe.draft_version_id, label: strings.draftVersion(recipe.name) }]
            : []),
        ]);
        setRecipes({ workspaceId, kind: 'ready', versions });
      },
      () => {
        if (!controller.signal.aborted) setRecipes({ workspaceId, kind: 'error' });
      },
    );
    return () => controller.abort();
  }, [workspaceId, strings, attempt]);

  const currentRecipes = recipes?.workspaceId === workspaceId ? recipes : null;
  const versions = currentRecipes?.kind === 'ready' ? currentRecipes.versions : [];
  // A selection from another workspace is not valid here.
  const selectedVersionId = versions.some((version) => version.id === recipeVersionId)
    ? recipeVersionId
    : '';
  const placeholder = !currentRecipes
    ? strings.recipesLoading
    : currentRecipes.kind === 'ready' && versions.length === 0
      ? strings.recipesEmpty
      : strings.chooseRecipe;

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (submitting) return;
    setError(null);
    setResult(null);
    if (!selectedVersionId || !readyDate) {
      setError(strings.error);
      return;
    }
    setSubmitting(true);
    try {
      setResult(
        await createBackwardPlan(workspaceId, {
          recipe_version_id: selectedVersionId,
          ready_date: readyDate,
        }),
      );
    } catch {
      setError(strings.error);
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <section className="calendar__plan">
      <Heading level={2}>{strings.planTitle}</Heading>
      <Form onSubmit={submit} noValidate>
        <Label htmlFor="calendar-version">{strings.recipeVersion}</Label>
        <SelectBox
          id="calendar-version"
          value={selectedVersionId}
          disabled={versions.length === 0}
          onChange={(event) => setRecipeVersionId(event.target.value)}
        >
          <Option value="">{placeholder}</Option>
          {versions.map((version) => (
            <Option key={version.id} value={version.id}>
              {version.label}
            </Option>
          ))}
        </SelectBox>
        {currentRecipes?.kind === 'error' && (
          <div role="alert">
            <p>{strings.recipesError}</p>
            <Button
              variant="secondary"
              type="button"
              onClick={() => {
                setRecipes(null);
                setAttempt((value) => value + 1);
              }}
            >
              {strings.retry}
            </Button>
          </div>
        )}
        <Label htmlFor="calendar-ready">{strings.readyDate}</Label>
        <Input
          id="calendar-ready"
          type="date"
          value={readyDate}
          onChange={(event) => setReadyDate(event.target.value)}
        />
        <Button variant="primary" type="submit" isDisabled={submitting}>
          {strings.plan}
        </Button>
      </Form>
      {error && <p role="alert">{error}</p>}
      {result && (
        <DescList aria-label={strings.planTitle}>
          <Term>{strings.brewDate}</Term>
          <Detail>{formatDay(result.brew_date, resolveLocale())}</Detail>
          <Term>{strings.fermentationDays}</Term>
          <Detail>{result.fermentation_days}</Detail>
          <Term>{strings.conditioningDays}</Term>
          <Detail>{result.conditioning_days}</Detail>
        </DescList>
      )}
    </section>
  );
}
