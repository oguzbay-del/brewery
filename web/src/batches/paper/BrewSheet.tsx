import { useEffect, useId, useState } from 'react';
import { ApiError } from '../../api/errors';
import { useLocale, useTranslate } from '../../i18n/useText';
import { Button, StateView } from '../../kit';
import { paperTransferHash } from '../../shell/screenLinks';
import { loadSheet, type SheetData } from './sheetApi';
import { sheetGravity, sheetMeasures, sheetNumber, sheetRows } from './sheetModel';
import './brewSheet.css';
import {
  DescList,
  Detail,
  HeaderCell,
  Heading,
  List,
  ListItem,
  PlainTable,
  TableBody,
  TableCell,
  TableHead,
  TableRow,
  Term,
  TextLink,
} from '../../kit/Elements/Elements';

const BLANK_ROWS = 4;

type State =
  | { key: string; status: 'loading' | 'error' | 'denied' }
  | { key: string; status: 'ready'; data: SheetData; preparedAt: Date };

export interface BrewSheetProps {
  workspaceId: string;
  batchId: string;
  load?: typeof loadSheet;
}

/** E05: the printable brew sheet of a batch. The browser prints it or saves it as PDF. */
export default function BrewSheet({ workspaceId, batchId, load = loadSheet }: BrewSheetProps) {
  const t = useTranslate();
  const [attempt, setAttempt] = useState(0);
  const [state, setState] = useState<State | null>(null);
  const key = JSON.stringify([workspaceId, batchId, attempt]);

  useEffect(() => {
    const controller = new AbortController();
    load(workspaceId, batchId, controller.signal).then(
      (data) => {
        if (controller.signal.aborted) return;
        setState({ key, status: 'ready', data, preparedAt: new Date() });
      },
      (error: unknown) => {
        if (controller.signal.aborted) return;
        const denied = error instanceof ApiError && error.status === 403;
        setState({ key, status: denied ? 'denied' : 'error' });
      },
    );
    return () => controller.abort();
  }, [batchId, key, load, workspaceId]);

  const current = state?.key === key ? state : null;

  if (current?.status === 'ready') {
    return <Sheet batchId={batchId} data={current.data} preparedAt={current.preparedAt} />;
  }
  return (
    <section className="brew-sheet-status" aria-label={t('ui.brew_sheet.title')}>
      <Heading level={1}>{t('ui.brew_sheet.title')}</Heading>
      {!current || current.status === 'loading' ? (
        <StateView kind="loading" title={t('ui.brew_sheet.loading')} />
      ) : current.status === 'denied' ? (
        <StateView kind="error" title={t('ui.brew_sheet.denied')} />
      ) : (
        <StateView
          kind="error"
          title={t('ui.brew_sheet.error')}
          action={
            <Button variant="secondary" onPress={() => setAttempt((value) => value + 1)}>
              {t('ui.brew_sheet.retry')}
            </Button>
          }
        />
      )}
    </section>
  );
}

function Sheet({
  batchId,
  data,
  preparedAt,
}: {
  batchId: string;
  data: SheetData;
  preparedAt: Date;
}) {
  const t = useTranslate();
  const locale = useLocale();
  const titleId = useId();
  const { batch, version, summary } = data;
  const rows = sheetRows(data, t, locale);
  const volume = sheetNumber(batch.target_volume_l ?? version.batch_volume_l, locale);
  const recipeVolume = sheetNumber(version.batch_volume_l, locale);
  const brewDate = batch.planned_date
    ? new Intl.DateTimeFormat(locale, { dateStyle: 'medium', timeZone: 'UTC' }).format(
        new Date(batch.planned_date),
      )
    : null;
  const header: [string, string | null][] = [
    ['ui.brew_sheet.brew_date', brewDate],
    ['ui.brew_sheet.equipment', version.equipment_snapshot?.name ?? null],
    ['ui.brew_sheet.target_volume', volume === null ? null : `${volume}\u00A0L`],
    ['ui.brew_sheet.og', sheetGravity(summary.plan?.og_sg, locale)],
    ['ui.brew_sheet.ibu', sheetNumber(summary.plan?.ibu, locale, 0)],
    ['ui.brew_sheet.operator', null],
  ];

  return (
    <article className="brew-sheet" aria-labelledby={titleId}>
      <div className="brew-sheet__toolbar">
        <Button variant="secondary" type="button" onClick={() => window.print()}>
          {t('ui.brew_sheet.print')}
        </Button>
        <TextLink href={paperTransferHash(batchId)}>{t('ui.brew_sheet.back')}</TextLink>
        <p>{t('ui.brew_sheet.paper_hint')}</p>
      </div>
      <div className="brew-sheet__paper">
        <header>
          <Heading level={1} id={titleId}>
            {batch.name} · {batch.code}
          </Heading>
          <DescList className="brew-sheet__facts">
            {header.map(([label, value]) => (
              <div key={label}>
                <Term>{t(label)}</Term>
                <Detail className={value === null ? 'brew-sheet__line' : undefined}>{value}</Detail>
              </div>
            ))}
          </DescList>
        </header>
        <PlainTable>
          <TableHead>
            <TableRow>
              <HeaderCell scope="col" className="brew-sheet__done">
                {t('ui.brew_sheet.done')}
              </HeaderCell>
              <HeaderCell scope="col" className="brew-sheet__step">
                {t('ui.brew_sheet.step')}
              </HeaderCell>
              <HeaderCell scope="col">{t('ui.brew_sheet.plan')}</HeaderCell>
              <HeaderCell scope="col">{t('ui.brew_sheet.started')}</HeaderCell>
              <HeaderCell scope="col">{t('ui.brew_sheet.ended')}</HeaderCell>
              <HeaderCell scope="col" className="brew-sheet__actual">
                {t('ui.brew_sheet.actual')}
              </HeaderCell>
            </TableRow>
          </TableHead>
          <TableBody>
            {rows.map((row) => (
              <TableRow
                key={row.key}
                className={row.number === null ? 'brew-sheet__sub' : undefined}
              >
                <TableCell>
                  <span className="brew-sheet__box" aria-hidden="true" />
                </TableCell>
                <HeaderCell scope="row">
                  {row.number === null ? row.name : `${row.number} · ${row.name}`}
                </HeaderCell>
                <TableCell>{row.plan}</TableCell>
                <TableCell />
                <TableCell />
                <TableCell />
              </TableRow>
            ))}
            {Array.from({ length: BLANK_ROWS }, (_, index) => (
              <TableRow key={`blank-${index}`}>
                <TableCell>
                  <span className="brew-sheet__box" aria-hidden="true" />
                </TableCell>
                <HeaderCell scope="row">
                  <span className="brew-sheet__sr">{t('ui.brew_sheet.blank_row')}</span>
                </HeaderCell>
                <TableCell />
                <TableCell />
                <TableCell />
                <TableCell />
              </TableRow>
            ))}
          </TableBody>
        </PlainTable>
        <List className="brew-sheet__measures" aria-label={t('ui.brew_sheet.measurements')}>
          {sheetMeasures(data, locale).map((measure) => (
            <ListItem key={measure.key}>
              <span>
                {t(`ui.brew_sheet.${measure.key}`)}
                {measure.target === null
                  ? ''
                  : ` · ${t('ui.brew_sheet.target', { value: measure.target })}`}
              </span>
            </ListItem>
          ))}
        </List>
        <footer>
          <p>
            {t('ui.brew_sheet.version', { number: version.number })} ·{' '}
            {t('ui.brew_sheet.blank_hint')}
          </p>
          {recipeVolume !== null && recipeVolume !== volume && (
            <p>{t('ui.brew_sheet.recipe_amounts', { volume: recipeVolume })}</p>
          )}
          <p>
            {t('ui.brew_sheet.printed', {
              date: new Intl.DateTimeFormat(locale, {
                dateStyle: 'medium',
                timeStyle: 'short',
              }).format(preparedAt),
            })}
          </p>
        </footer>
      </div>
    </article>
  );
}
