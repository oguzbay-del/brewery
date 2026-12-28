import { useEffect, useId, useState } from 'react';

import { ScreenTip } from '../help/ScreenTip';
import { listIngredients, type Ingredient } from '../inventory/api';
import type { ImportLineMatch, ImportRecipe } from './api';
import { formatTemplate, type ImportText } from './text';
import { Heading, Input, Label, List, ListItem } from '../kit/Elements/Elements';
import { Button } from '../kit/Button/Button';

/** The choice of the user for one line: a library ingredient, or `null` for the file values. */
export type LineChoice = { id: string; name: string } | null;
export type LineChoices = Record<string, LineChoice>;

export function lineKey(
  recipeIndex: number,
  line: Pick<ImportLineMatch, 'section' | 'index'>,
): string {
  return `${recipeIndex}:${line.section}:${line.index}`;
}

/** The ingredient kind of each line section of the apply body. */
const KINDS: Record<string, string> = {
  fermentables: 'fermentable',
  hops: 'hop',
  yeasts: 'yeast',
  miscs: 'misc',
};

export interface ImportMatchesProps {
  workspaceId: string;
  recipes: ImportRecipe[];
  choices: LineChoices;
  /** Lines whose record was deleted after the preview. */
  gone: ReadonlySet<string>;
  strings: ImportText;
  /** False while the apply runs, after it, and without the permission. */
  editable: boolean;
  onChoose: (key: string, choice: LineChoice | undefined) => void;
}

/** E14: each ingredient of the file with its library match (concept pane `pane-im`). */
export default function ImportMatches({
  workspaceId,
  recipes,
  choices,
  gone,
  strings,
  editable,
  onChoose,
}: ImportMatchesProps) {
  const [open, setOpen] = useState<string | null>(null);
  const toCheck = recipes
    .flatMap((recipe) => recipe.matches.map((line) => ({ recipe, line })))
    .filter(
      ({ recipe, line }) =>
        line.decision !== 'matched' && choices[lineKey(recipe.index, line)] === undefined,
    ).length;

  return (
    <div className="imports__section" data-testid="import-matches">
      <Heading level={3} className="imports__section-title">
        {strings.ingredients}
      </Heading>
      <p className="imports__muted">
        {toCheck === 0 ? strings.checkNone : formatTemplate(strings.checkCount, { count: toCheck })}
      </p>
      {editable && <ScreenTip id="import-matches" />}
      {recipes.map((recipe) => (
        <div key={recipe.index} className="imports__section">
          {recipes.length > 1 && (
            <Heading level={4} className="imports__match-recipe">
              {recipe.name || strings.unnamedRecipe}
            </Heading>
          )}
          <List className="imports__recipes">
            {recipe.matches.map((line) => {
              const key = lineKey(recipe.index, line);
              return (
                <Line
                  key={key}
                  workspaceId={workspaceId}
                  line={line}
                  choice={choices[key]}
                  gone={gone.has(key)}
                  strings={strings}
                  editable={editable}
                  open={editable && open === key}
                  onToggle={() => setOpen(open === key ? null : key)}
                  onChoose={(choice) => {
                    onChoose(key, choice);
                    setOpen(null);
                  }}
                />
              );
            })}
          </List>
        </div>
      ))}
    </div>
  );
}

/** Several records can have one name: the manufacturer tells them apart. */
function recordName(name: string, manufacturer: string | null | undefined): string {
  return manufacturer ? `${name} · ${manufacturer}` : name;
}

function matchText(strings: ImportText, line: ImportLineMatch, choice: LineChoice | undefined) {
  if (choice) return formatTemplate(strings.matchChosen, { name: choice.name });
  if (choice === null || !line.ingredient_id) return strings.matchFile;
  const template =
    line.decision === 'matched_first_of_many' ? strings.matchFirst : strings.matchLibrary;
  return formatTemplate(template, {
    name: recordName(line.ingredient_name ?? line.name, line.ingredient_manufacturer),
  });
}

function Line({
  workspaceId,
  line,
  choice,
  gone,
  strings,
  editable,
  open,
  onToggle,
  onChoose,
}: {
  workspaceId: string;
  line: ImportLineMatch;
  choice: LineChoice | undefined;
  gone: boolean;
  strings: ImportText;
  editable: boolean;
  open: boolean;
  onToggle: () => void;
  onChoose: (choice: LineChoice | undefined) => void;
}) {
  const check = gone || (choice === undefined && line.decision !== 'matched');
  return (
    <ListItem className="imports__match" data-check={check}>
      <div className="imports__match-row">
        <span className="imports__match-text">
          <span className="imports__recipe-name">{line.name}</span>
          <span className="imports__recipe-meta">
            {strings.sections[line.section] ?? line.section} · {matchText(strings, line, choice)}
          </span>
          {gone && (
            <span className="imports__error-message" role="alert">
              {strings.lineGone}
            </span>
          )}
        </span>
        {editable && (
          <Button
            variant="secondary"
            type="button"
            className="imports__button imports__button--ghost"
            aria-expanded={open}
            aria-label={formatTemplate(strings.changeLine, { name: line.name })}
            onClick={onToggle}
          >
            {strings.change}
          </Button>
        )}
      </div>
      {open && (
        <Picker
          workspaceId={workspaceId}
          kind={KINDS[line.section] ?? ''}
          strings={strings}
          onChoose={onChoose}
          canReset={choice !== undefined}
          canUseFile={choice !== null && (choice !== undefined || !!line.ingredient_id)}
        />
      )}
    </ListItem>
  );
}

function Picker({
  workspaceId,
  kind,
  strings,
  canReset,
  canUseFile,
  onChoose,
}: {
  workspaceId: string;
  kind: string;
  strings: ImportText;
  canReset: boolean;
  canUseFile: boolean;
  onChoose: (choice: LineChoice | undefined) => void;
}) {
  const id = useId();
  const [query, setQuery] = useState('');
  const [result, setResult] = useState<{ query: string; items: Ingredient[] | null } | null>(null);
  useEffect(() => {
    const controller = new AbortController();
    listIngredients(workspaceId, { kind, q: query, limit: 20 }, controller.signal).then(
      (page) => {
        if (!controller.signal.aborted) setResult({ query, items: page.items });
      },
      () => {
        if (!controller.signal.aborted) setResult({ query, items: null });
      },
    );
    return () => controller.abort();
  }, [workspaceId, kind, query]);
  const current = result?.query === query ? result : null;

  return (
    <div className="imports__picker">
      <Label className="imports__label" htmlFor={id}>
        {strings.search}
      </Label>
      <Input
        id={id}
        type="search"
        className="imports__select"
        value={query}
        onChange={(event) => setQuery(event.target.value)}
      />
      {!current && <p className="imports__muted">{strings.searching}</p>}
      {current && !current.items && (
        <p className="imports__error-message" role="alert">
          {strings.searchError}
        </p>
      )}
      {current?.items?.length === 0 && <p className="imports__muted">{strings.searchNone}</p>}
      {current?.items && current.items.length > 0 && (
        <List className="imports__options">
          {current.items.map((item) => (
            <ListItem key={item.id}>
              <Button
                variant="secondary"
                type="button"
                className="imports__button imports__button--ghost"
                onClick={() =>
                  onChoose({ id: item.id, name: recordName(item.name, item.manufacturer) })
                }
              >
                {recordName(item.name, item.manufacturer)}
              </Button>
            </ListItem>
          ))}
        </List>
      )}
      <div className="imports__actions">
        {canUseFile && (
          <Button
            variant="secondary"
            type="button"
            className="imports__button imports__button--ghost"
            onClick={() => onChoose(null)}
          >
            {strings.useFile}
          </Button>
        )}
        {canReset && (
          <Button
            variant="secondary"
            type="button"
            className="imports__button imports__button--ghost"
            onClick={() => onChoose(undefined)}
          >
            {strings.useMatch}
          </Button>
        )}
      </div>
    </div>
  );
}
