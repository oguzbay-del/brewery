import { useEffect, useId, useState } from 'react';
import { StateView } from '../../kit';
import {
  getRecipeStyleValues,
  getStyle,
  isAccessError,
  listGuideStyles,
  listStyleGuides,
  type RecipeStyleValues,
  type Style,
  type StyleGuide,
} from './api';
import './style-comparison.css';

type MetricKey = 'og' | 'fg' | 'ibu' | 'color' | 'abv' | 'co2';

export interface StyleComparisonLabels {
  title: string;
  firstGuide: string;
  secondGuide: string;
  firstStyle: string;
  secondStyle: string;
  chooseGuide: string;
  chooseStyle: string;
  loading: string;
  emptyGuides: string;
  emptyStyles: string;
  unavailableValues: string;
  error: string;
  access: string;
  retry: string;
  metric: string;
  recipe: string;
  table: string;
  missing: string;
  guide: (guide: StyleGuide) => string;
  style: (style: Style) => string;
  metricName: (metric: MetricKey) => string;
  recipeValue: (metric: MetricKey, values: RecipeStyleValues) => string;
  range: (metric: MetricKey, style: Style) => string;
}

export interface StyleComparisonProps {
  workspaceId: string;
  recipeVersionId: string;
  recipeValues?: RecipeStyleValues;
  labels: StyleComparisonLabels;
}

type Load<T> =
  { key: string; kind: 'ready'; data: T } | { key: string; kind: 'error'; access: boolean };

const metrics: MetricKey[] = ['og', 'fg', 'ibu', 'color', 'abv', 'co2'];

interface StyleChoice {
  guideId: string;
  guideState: Load<Style[]> | null;
  styles: Style[];
  styleId: string;
  styleState: Load<Style> | null;
  style: Style | null;
  selectGuide: (id: string) => void;
  selectStyle: (id: string) => void;
  retry: () => void;
}

function useStyleChoice(workspaceId: string, initialGuideId: string): StyleChoice {
  const [selectedGuide, setSelectedGuide] = useState({ key: '', id: '' });
  const [selectedStyle, setSelectedStyle] = useState({ key: '', id: '' });
  const [guideRetry, setGuideRetry] = useState(0);
  const [styleRetry, setStyleRetry] = useState(0);
  const [guideState, setGuideState] = useState<Load<Style[]> | null>(null);
  const [styleState, setStyleState] = useState<Load<Style> | null>(null);
  const guideKey = JSON.stringify([workspaceId, initialGuideId, guideRetry]);
  const explicitGuideId = selectedGuide.key === guideKey ? selectedGuide.id : initialGuideId;
  const guideDataKey = JSON.stringify([workspaceId, explicitGuideId, guideRetry]);
  const guideData =
    guideState?.key === guideDataKey && guideState.kind === 'ready' ? guideState.data : [];
  const styleKey = JSON.stringify([workspaceId, explicitGuideId]);
  const explicitStyleId = selectedStyle.key === styleKey ? selectedStyle.id : '';
  const styleId = guideData.some((item) => item.id === explicitStyleId)
    ? explicitStyleId
    : (guideData[0]?.id ?? '');
  const detailKey = JSON.stringify([workspaceId, styleId, styleRetry]);

  useEffect(() => {
    if (!explicitGuideId) return;
    const request = new AbortController();
    listGuideStyles(workspaceId, explicitGuideId, request.signal).then(
      (data) => {
        if (!request.signal.aborted) setGuideState({ key: guideDataKey, kind: 'ready', data });
      },
      (error: unknown) => {
        if (!request.signal.aborted) {
          setGuideState({ key: guideDataKey, kind: 'error', access: isAccessError(error) });
        }
      },
    );
    return () => request.abort();
  }, [workspaceId, explicitGuideId, guideDataKey]);

  useEffect(() => {
    if (!styleId) return;
    const request = new AbortController();
    getStyle(workspaceId, styleId, request.signal).then(
      (data) => {
        if (!request.signal.aborted) {
          if (data.guide_id === explicitGuideId) {
            setStyleState({ key: detailKey, kind: 'ready', data });
          } else {
            setStyleState({ key: detailKey, kind: 'error', access: false });
          }
        }
      },
      (error: unknown) => {
        if (!request.signal.aborted) {
          setStyleState({ key: detailKey, kind: 'error', access: isAccessError(error) });
        }
      },
    );
    return () => request.abort();
  }, [workspaceId, explicitGuideId, styleId, detailKey]);

  const retry = () => {
    if (styleId && styleState?.kind === 'error') setStyleRetry((value) => value + 1);
    else setGuideRetry((value) => value + 1);
  };

  return {
    guideId: explicitGuideId,
    guideState: guideState?.key === guideDataKey ? guideState : null,
    styles: guideData,
    styleId,
    styleState: styleState?.key === detailKey ? styleState : null,
    style: styleState?.key === detailKey && styleState.kind === 'ready' ? styleState.data : null,
    selectGuide: (id) => {
      setSelectedGuide({ key: guideKey, id });
      setSelectedStyle({ key: JSON.stringify([workspaceId, id]), id: '' });
    },
    selectStyle: (id) => setSelectedStyle({ key: styleKey, id }),
    retry,
  };
}

function ChoiceControls({
  label,
  guideLabel,
  styleLabel,
  guides,
  labels,
  choice,
}: {
  label: string;
  guideLabel: string;
  styleLabel: string;
  guides: StyleGuide[];
  labels: StyleComparisonLabels;
  choice: StyleChoice;
}) {
  return (
    <fieldset>
      <legend>{label}</legend>
      <label>
        {guideLabel}
        <select value={choice.guideId} onChange={(event) => choice.selectGuide(event.target.value)}>
          <option value="">{labels.chooseGuide}</option>
          {guides.map((guide) => (
            <option key={guide.id} value={guide.id}>
              {labels.guide(guide)}
            </option>
          ))}
        </select>
      </label>
      <label>
        {styleLabel}
        <select
          value={choice.styleId}
          disabled={choice.guideState?.kind !== 'ready' || choice.styles.length === 0}
          onChange={(event) => choice.selectStyle(event.target.value)}
        >
          <option value="">{labels.chooseStyle}</option>
          {choice.styles.map((style) => (
            <option key={style.id} value={style.id}>
              {labels.style(style)}
            </option>
          ))}
        </select>
      </label>
    </fieldset>
  );
}

export default function StyleComparison({
  workspaceId,
  recipeVersionId,
  recipeValues,
  labels,
}: StyleComparisonProps) {
  const titleId = useId();
  const [retry, setRetry] = useState(0);
  const [initialState, setInitialState] = useState<Load<{
    guides: StyleGuide[];
    values: RecipeStyleValues;
  }> | null>(null);
  const [firstGuideOverride, setFirstGuideOverride] = useState('');
  const [secondGuideOverride, setSecondGuideOverride] = useState('');
  const initialKey = JSON.stringify([workspaceId, recipeVersionId, recipeValues, retry]);

  useEffect(() => {
    const request = new AbortController();
    Promise.all([
      listStyleGuides(workspaceId, request.signal),
      recipeValues
        ? Promise.resolve(recipeValues)
        : getRecipeStyleValues(workspaceId, recipeVersionId, request.signal),
    ]).then(
      ([guides, values]) => {
        if (!request.signal.aborted) {
          setInitialState({ key: initialKey, kind: 'ready', data: { guides, values } });
        }
      },
      (error: unknown) => {
        if (!request.signal.aborted) {
          setInitialState({ key: initialKey, kind: 'error', access: isAccessError(error) });
        }
      },
    );
    return () => request.abort();
  }, [workspaceId, recipeVersionId, recipeValues, initialKey]);

  const current = initialState?.key === initialKey ? initialState : null;
  const guides = current?.kind === 'ready' ? current.data.guides : [];
  const firstGuideId = firstGuideOverride || guides[0]?.id || '';
  const secondGuideId = secondGuideOverride || guides[1]?.id || guides[0]?.id || '';
  const first = useStyleChoice(workspaceId, firstGuideId);
  const second = useStyleChoice(workspaceId, secondGuideId);

  const loadError = [first, second].find(
    (choice) => choice.guideState?.kind === 'error' || choice.styleState?.kind === 'error',
  );
  const access = loadError
    ? (loadError.guideState?.kind === 'error' && loadError.guideState.access) ||
      (loadError.styleState?.kind === 'error' && loadError.styleState.access)
    : false;

  return (
    <section className="style-comparison" aria-labelledby={titleId}>
      <h1 id={titleId}>{labels.title}</h1>
      {current?.kind === 'error' ? (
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
        current.data.guides.length === 0 ? (
          <StateView kind="empty" title={labels.emptyGuides} />
        ) : (
          <>
            <div className="style-comparison__selectors">
              <ChoiceControls
                label={labels.firstGuide}
                guideLabel={labels.firstGuide}
                styleLabel={labels.firstStyle}
                guides={current.data.guides}
                labels={labels}
                choice={{
                  ...first,
                  selectGuide: (id) => {
                    setFirstGuideOverride(id);
                    first.selectGuide(id);
                  },
                }}
              />
              <ChoiceControls
                label={labels.secondGuide}
                guideLabel={labels.secondGuide}
                styleLabel={labels.secondStyle}
                guides={current.data.guides}
                labels={labels}
                choice={{
                  ...second,
                  selectGuide: (id) => {
                    setSecondGuideOverride(id);
                    second.selectGuide(id);
                  },
                }}
              />
            </div>
            {[first, second].some(
              (choice) => choice.guideState?.kind === 'ready' && choice.styles.length === 0,
            ) ? (
              <StateView kind="empty" title={labels.emptyStyles} />
            ) : loadError ? (
              <StateView
                kind="error"
                title={access ? labels.access : labels.error}
                action={
                  <button type="button" onClick={loadError.retry}>
                    {labels.retry}
                  </button>
                }
              />
            ) : first.style && second.style ? (
              <>
                {!Object.values(current.data.values).some((value) => value !== null) && (
                  <p role="status">{labels.unavailableValues}</p>
                )}
                <div
                  className="style-comparison__table"
                  role="region"
                  aria-label={labels.table}
                  tabIndex={0}
                >
                  <table>
                    <thead>
                      <tr>
                        <th scope="col">{labels.metric}</th>
                        <th scope="col">{labels.recipe}</th>
                        <th scope="col">{labels.style(first.style)}</th>
                        <th scope="col">{labels.style(second.style)}</th>
                      </tr>
                    </thead>
                    <tbody>
                      {metrics.map((metric) => (
                        <tr key={metric}>
                          <th scope="row">{labels.metricName(metric)}</th>
                          <td>
                            {labels.recipeValue(metric, current.data.values) || labels.missing}
                          </td>
                          <td>{labels.range(metric, first.style!) || labels.missing}</td>
                          <td>{labels.range(metric, second.style!) || labels.missing}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </>
            ) : (
              <StateView kind="loading" title={labels.loading} />
            )}
          </>
        )
      ) : (
        <StateView kind="loading" title={labels.loading} />
      )}
    </section>
  );
}
