import { useEffect, useId, useState } from 'react';
import { ApiError } from '../../api/errors';
import { StateView } from '../../kit';
import { compareVersions, listVersions, type Comparison, type RecipeVersion } from './api';
import './comparison.css';

export interface RecipeComparisonLabels {
  title: string;
  firstVersion: string;
  secondVersion: string;
  chooseVersion: string;
  loading: string;
  emptyVersions: string;
  emptyDifferences: string;
  error: string;
  access: string;
  retry: string;
  onlyDifferences: string;
  onlyDifferencesUnavailable: string;
  field: string;
  first: string;
  second: string;
  change: string;
  changed: string;
  added: string;
  removed: string;
  header: string;
  summary: string;
  missing: string;
  version: (version: RecipeVersion) => string;
  section: (section: string) => string;
  fieldName: (section: string, field: string) => string;
  value: (section: string, field: string, value: unknown) => string;
}

export interface RecipeComparisonProps {
  workspaceId: string;
  firstRecipeId: string;
  secondRecipeId: string;
  labels: RecipeComparisonLabels;
}

type Load<T> =
  { key: string; kind: 'ready'; data: T } | { key: string; kind: 'error'; access: boolean };

function accessError(error: unknown): boolean {
  return error instanceof ApiError && (error.status === 401 || error.status === 403);
}

function VersionSelect({
  workspaceId,
  recipeId,
  label,
  labels,
  selected,
  onSelect,
}: {
  workspaceId: string;
  recipeId: string;
  label: string;
  labels: RecipeComparisonLabels;
  selected: string;
  onSelect: (id: string) => void;
}) {
  const [retry, setRetry] = useState(0);
  const [state, setState] = useState<Load<RecipeVersion[]> | null>(null);
  const key = JSON.stringify([workspaceId, recipeId, retry]);
  useEffect(() => {
    const request = new AbortController();
    listVersions(workspaceId, recipeId, request.signal).then(
      (data) => {
        if (!request.signal.aborted) setState({ key, kind: 'ready', data });
      },
      (error: unknown) => {
        if (!request.signal.aborted) setState({ key, kind: 'error', access: accessError(error) });
      },
    );
    return () => request.abort();
  }, [workspaceId, recipeId, key]);
  const current = state?.key === key ? state : null;
  return (
    <div>
      {current?.kind === 'ready' ? (
        current.data.length ? (
          <label>
            {label}
            <select value={selected} onChange={(event) => onSelect(event.target.value)}>
              <option value="">{labels.chooseVersion}</option>
              {current.data.map((item) => (
                <option key={item.id} value={item.id}>
                  {labels.version(item)}
                </option>
              ))}
            </select>
          </label>
        ) : (
          <StateView kind="empty" title={labels.emptyVersions} />
        )
      ) : current?.kind === 'error' ? (
        <StateView
          kind="error"
          title={current.access ? labels.access : labels.error}
          action={
            <button type="button" onClick={() => setRetry((value) => value + 1)}>
              {labels.retry}
            </button>
          }
        />
      ) : (
        <StateView kind="loading" title={labels.loading} />
      )}
    </div>
  );
}

interface Row {
  name: string;
  a: string;
  b: string;
  change: string;
}

function rowsFor(comparison: Comparison, labels: RecipeComparisonLabels): Row[] {
  const rows: Row[] = [];
  function addFields(section: string, prefix: string, fields: Comparison['fields']) {
    for (const item of fields) {
      rows.push({
        name: `${prefix} · ${labels.fieldName(section, item.field)}`,
        a: item.a == null ? labels.missing : labels.value(section, item.field, item.a),
        b: item.b == null ? labels.missing : labels.value(section, item.field, item.b),
        change: labels.changed,
      });
    }
  }
  addFields('header', labels.header, comparison.fields);
  for (const [section, lines] of Object.entries(comparison.lines)) {
    for (const item of lines.changed) {
      addFields(section, `${labels.section(section)} · ${item.key}`, item.fields);
    }
    for (const [kind, items] of [
      ['added', lines.added],
      ['removed', lines.removed],
    ] as const) {
      for (const item of items) {
        const identity =
          typeof item.name === 'string'
            ? item.name
            : typeof item.agent === 'string'
              ? item.agent
              : '';
        const prefix = identity
          ? `${labels.section(section)} · ${identity}`
          : labels.section(section);
        for (const [field, value] of Object.entries(item)) {
          if (field === 'id' || field === 'position') continue;
          const text = value == null ? labels.missing : labels.value(section, field, value);
          rows.push({
            name: `${prefix} · ${labels.fieldName(section, field)}`,
            a: kind === 'removed' ? text : labels.missing,
            b: kind === 'added' ? text : labels.missing,
            change: labels[kind],
          });
        }
      }
    }
  }
  addFields('summary', labels.summary, comparison.summary);
  return rows;
}

export default function RecipeComparison(props: RecipeComparisonProps) {
  const key = JSON.stringify([props.workspaceId, props.firstRecipeId, props.secondRecipeId]);
  return <ComparisonForRecipes key={key} {...props} />;
}

function ComparisonForRecipes({
  workspaceId,
  firstRecipeId,
  secondRecipeId,
  labels,
}: RecipeComparisonProps) {
  const titleId = useId();
  const [first, setFirst] = useState({ key: '', id: '', generation: 0 });
  const [second, setSecond] = useState({ key: '', id: '', generation: 0 });
  const [retry, setRetry] = useState(0);
  const [state, setState] = useState<Load<Comparison> | null>(null);
  const firstKey = JSON.stringify([workspaceId, firstRecipeId]);
  const secondKey = JSON.stringify([workspaceId, secondRecipeId]);
  const a = first.key === firstKey ? first.id : '';
  const b = second.key === secondKey ? second.id : '';
  const key = JSON.stringify([
    workspaceId,
    firstRecipeId,
    secondRecipeId,
    a,
    b,
    first.generation,
    second.generation,
    retry,
  ]);

  useEffect(() => {
    if (!a || !b) return;
    const request = new AbortController();
    compareVersions(workspaceId, a, b, request.signal).then(
      (data) => {
        if (!request.signal.aborted) {
          if (data.a.recipe_id !== firstRecipeId || data.b.recipe_id !== secondRecipeId) {
            setState({ key, kind: 'error', access: false });
          } else {
            setState({ key, kind: 'ready', data });
          }
        }
      },
      (error: unknown) => {
        if (!request.signal.aborted) setState({ key, kind: 'error', access: accessError(error) });
      },
    );
    return () => request.abort();
  }, [workspaceId, firstRecipeId, secondRecipeId, a, b, key]);

  const current = state?.key === key ? state : null;
  const rows = current?.kind === 'ready' ? rowsFor(current.data, labels) : [];
  return (
    <section className="recipe-comparison" aria-labelledby={titleId}>
      <h1 id={titleId}>{labels.title}</h1>
      <div className="recipe-comparison__selectors">
        <VersionSelect
          workspaceId={workspaceId}
          recipeId={firstRecipeId}
          label={labels.firstVersion}
          labels={labels}
          selected={a}
          onSelect={(id) =>
            setFirst((current) => ({ key: firstKey, id, generation: current.generation + 1 }))
          }
        />
        <VersionSelect
          workspaceId={workspaceId}
          recipeId={secondRecipeId}
          label={labels.secondVersion}
          labels={labels}
          selected={b}
          onSelect={(id) =>
            setSecond((current) => ({ key: secondKey, id, generation: current.generation + 1 }))
          }
        />
      </div>
      {a && b ? (
        current?.kind === 'error' ? (
          <StateView
            kind="error"
            title={current.access ? labels.access : labels.error}
            action={
              <button type="button" onClick={() => setRetry((value) => value + 1)}>
                {labels.retry}
              </button>
            }
          />
        ) : current?.kind === 'ready' ? (
          <>
            <label className="recipe-comparison__toggle">
              <input
                type="checkbox"
                checked
                disabled
                readOnly
                aria-describedby={`${titleId}-differences`}
              />
              {labels.onlyDifferences}
            </label>
            <p id={`${titleId}-differences`}>{labels.onlyDifferencesUnavailable}</p>
            {rows.length ? (
              <div
                className="recipe-comparison__table"
                role="region"
                aria-label={labels.title}
                data-scroll-region
                tabIndex={0}
              >
                <table>
                  <thead>
                    <tr>
                      <th scope="col">{labels.field}</th>
                      <th scope="col">{labels.first}</th>
                      <th scope="col">{labels.second}</th>
                      <th scope="col">{labels.change}</th>
                    </tr>
                  </thead>
                  <tbody>
                    {rows.map((row, index) => (
                      <tr key={index}>
                        <th scope="row">{row.name}</th>
                        <td>{row.a}</td>
                        <td>{row.b}</td>
                        <td>{row.change}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            ) : (
              <StateView kind="empty" title={labels.emptyDifferences} />
            )}
          </>
        ) : (
          <StateView kind="loading" title={labels.loading} />
        )
      ) : null}
    </section>
  );
}
