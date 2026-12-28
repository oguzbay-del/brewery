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
import {
  FieldSet,
  HeaderCell,
  Heading,
  Label,
  Legend,
  Option,
  PlainTable,
  SelectBox,
  TableBody,
  TableCell,
  TableHead,
  TableRow,
} from '../../kit/Elements/Elements';
import { Button } from '../../kit/Button/Button';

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
    <FieldSet>
      <Legend>{label}</Legend>
      <Label>
        {guideLabel}
        <SelectBox
          value={choice.guideId}
          onChange={(event) => choice.selectGuide(event.target.value)}
        >
          <Option value="">{labels.chooseGuide}</Option>
          {guides.map((guide) => (
            <Option key={guide.id} value={guide.id}>
              {labels.guide(guide)}
            </Option>
          ))}
        </SelectBox>
      </Label>
      <Label>
        {styleLabel}
        <SelectBox
          value={choice.styleId}
          disabled={choice.guideState?.kind !== 'ready' || choice.styles.length === 0}
          onChange={(event) => choice.selectStyle(event.target.value)}
        >
          <Option value="">{labels.chooseStyle}</Option>
          {choice.styles.map((style) => (
            <Option key={style.id} value={style.id}>
              {labels.style(style)}
            </Option>
          ))}
        </SelectBox>
      </Label>
    </FieldSet>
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
      <Heading level={1} id={titleId}>
        {labels.title}
      </Heading>
      {current?.kind === 'error' ? (
        <StateView
          kind="error"
          title={current.access ? labels.access : labels.error}
          action={
            <Button
              variant="secondary"
              type="button"
              onClick={() => setRetry((value) => value + 1)}
            >
              {labels.retry}
            </Button>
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
                  <Button variant="secondary" type="button" onClick={loadError.retry}>
                    {labels.retry}
                  </Button>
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
                  <PlainTable>
                    <TableHead>
                      <TableRow>
                        <HeaderCell scope="col">{labels.metric}</HeaderCell>
                        <HeaderCell scope="col">{labels.recipe}</HeaderCell>
                        <HeaderCell scope="col">{labels.style(first.style)}</HeaderCell>
                        <HeaderCell scope="col">{labels.style(second.style)}</HeaderCell>
                      </TableRow>
                    </TableHead>
                    <TableBody>
                      {metrics.map((metric) => (
                        <TableRow key={metric}>
                          <HeaderCell scope="row">{labels.metricName(metric)}</HeaderCell>
                          <TableCell>
                            {labels.recipeValue(metric, current.data.values) || labels.missing}
                          </TableCell>
                          <TableCell>
                            {labels.range(metric, first.style!) || labels.missing}
                          </TableCell>
                          <TableCell>
                            {labels.range(metric, second.style!) || labels.missing}
                          </TableCell>
                        </TableRow>
                      ))}
                    </TableBody>
                  </PlainTable>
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
