import { useState } from 'react';
import { createRoot } from 'react-dom/client';
import {
  AlarmMark,
  Button,
  Callout,
  Checkbox,
  ComboBox,
  DataTable,
  DatePicker,
  Dialog,
  FieldGroup,
  FormField,
  Icon,
  ICON_NAMES,
  Menu,
  NumberField,
  Popover,
  RadioGroup,
  SearchField,
  SegmentedControl,
  SelectField,
  StateView,
  StatusBadge,
  SummaryCard,
  Tabs,
  TextField,
  Toggle,
  Tooltip,
} from '../index';
import type { CalloutTone, Selection, StateViewProps, StatusTone } from '../index';
import { TextLink } from '../Elements/Elements';
import { PageHeader } from '../PageHeader/PageHeader';
import { galleryText as text } from './catalog';
import { formatGravity, formatNumber, withUnit } from '../../i18n/numbers';
import '../../styles/tokens.css';
import './gallery.css';

type Theme = (typeof text.themes)[number]['value'];

function Gallery() {
  const [theme, setTheme] = useState<Theme>('light');
  const [notificationsEnabled, setNotificationsEnabled] = useState(false);
  const [actionStatus, setActionStatus] = useState('');
  const [view, setView] = useState<string>(text.segments[0].value);
  const [yeast, setYeast] = useState<string>(text.radioOptions[0].value);
  const [selectedRows, setSelectedRows] = useState<Selection>(new Set());

  return (
    <main className="kit-gallery">
      <header className="kit-gallery-header">
        <h1>{text.title}</h1>
        <SelectField
          label={text.theme}
          value={theme}
          options={text.themes.map((item) => ({ value: item.value, label: item.label }))}
          onChange={(nextValue) => {
            const next = text.themes.find((item) => item.value === nextValue);
            if (next) {
              setTheme(next.value);
              document.documentElement.dataset.theme = next.value;
            }
          }}
        />
      </header>
      <section className="kit-gallery-controls" aria-labelledby="kit-gallery-controls-title">
        <h2 id="kit-gallery-controls-title">{text.controlsTitle}</h2>
        <div className="kit-gallery-control-row">
          <Button onPress={() => setActionStatus(text.actionComplete)}>{text.primaryButton}</Button>
          <Button variant="secondary">{text.secondaryButton}</Button>
          <Button variant="destructive">{text.destructiveButton}</Button>
          <Button variant="plain">{text.plainButton}</Button>
          <Button size="sm" variant="secondary">
            {text.smallButton}
          </Button>
          <TextLink look="button" href="#kit-gallery-controls-title">
            {text.linkButton}
          </TextLink>
          <Button iconOnly variant="secondary" aria-label={text.iconButton}>
            <svg
              aria-hidden="true"
              focusable="false"
              viewBox="0 0 24 24"
              fill="currentColor"
              width="20"
              height="20"
            >
              <circle cx="5" cy="12" r="1.5" />
              <circle cx="12" cy="12" r="1.5" />
              <circle cx="19" cy="12" r="1.5" />
            </svg>
          </Button>
          <Toggle
            label={text.toggleLabel}
            isSelected={notificationsEnabled}
            onChange={setNotificationsEnabled}
          />
          <Dialog
            variant="confirmation"
            trigger={text.dialogTrigger}
            title={text.dialogTitle}
            confirmLabel={text.dialogConfirm}
            cancelLabel={text.dialogCancel}
            onConfirm={() => setActionStatus(text.dialogConfirmed)}
          >
            {text.dialogBody}
          </Dialog>
        </div>
        <output className="kit-gallery-action-status" aria-live="polite">
          {actionStatus}
        </output>
      </section>
      <section className="kit-gallery-controls" aria-labelledby="kit-gallery-forms-title">
        <h2 id="kit-gallery-forms-title">{text.formsTitle}</h2>
        <div className="kit-gallery-control-row">
          <Menu
            label={text.menuLabel}
            items={[...text.menuItems]}
            onAction={(id) => {
              const item = text.menuItems.find((entry) => entry.id === id);
              setActionStatus(`${text.menuActionPrefix}${item?.label ?? id}`);
            }}
          />
          <Popover trigger={text.popoverTrigger} label={text.popoverLabel}>
            {text.popoverBody}
          </Popover>
          <Tooltip content={text.tooltipContent}>
            <Button variant="plain">{text.tooltipTrigger}</Button>
          </Tooltip>
          <SegmentedControl
            label={text.segmentedLabel}
            options={[...text.segments]}
            value={view}
            onChange={setView}
          />
        </div>
        <Tabs label={text.tabsLabel} tabs={[...text.tabs]} defaultSelectedKey="overview" />
        <FieldGroup legend={text.groupLegend} description={text.groupDescription}>
          <TextField
            label={text.textFieldLabel}
            description={text.textFieldDescription}
            defaultValue={text.textFieldValue}
          />
          <NumberField
            label={text.numberFieldLabel}
            description={text.numberFieldDescription}
            unit={text.unit}
            defaultValue={19}
          />
          <Checkbox
            label={text.checkboxLabel}
            description={text.checkboxDescription}
            defaultSelected
          />
          <RadioGroup
            label={text.radioLabel}
            options={[...text.radioOptions]}
            value={yeast}
            onChange={setYeast}
          />
        </FieldGroup>
        <div className="kit-gallery-control-row">
          <ComboBox
            label={text.comboBoxLabel}
            description={text.comboBoxDescription}
            toggleLabel={text.comboBoxToggle}
            emptyLabel={text.comboBoxEmpty}
            options={[...text.comboBoxOptions]}
          />
          <DatePicker
            label={text.datePickerLabel}
            description={text.datePickerDescription}
            openLabel={text.datePickerOpen}
            previousLabel={text.datePickerPrevious}
            nextLabel={text.datePickerNext}
          />
          <SearchField
            label={text.searchFieldLabel}
            clearLabel={text.searchFieldClear}
            defaultValue={text.searchFieldValue}
          />
          <FormField
            label={text.formFieldLabel}
            description={text.formFieldDescription}
            errorMessage={text.formFieldError}
          >
            {({ labelId, descriptionId, errorId }) => (
              <input
                aria-labelledby={labelId}
                aria-describedby={[descriptionId, errorId].filter(Boolean).join(' ')}
                aria-invalid="true"
              />
            )}
          </FormField>
        </div>
        <DataTable
          aria-label={text.tableLabel}
          columns={[
            {
              id: 'name',
              header: text.tableColumns.name,
              isRowHeader: true,
              sortable: true,
              render: (row) => row.name,
            },
            { id: 'style', header: text.tableColumns.style, render: (row) => row.style },
            {
              id: 'temperature',
              header: text.tableColumns.temperature,
              numeric: true,
              render: (row) => `${row.temperature} ${text.unit}`,
            },
          ]}
          rows={[...text.tableRows]}
          selectionMode="multiple"
          selectedKeys={selectedRows}
          onSelectionChange={setSelectedRows}
          selectAllLabel={text.tableSelectAll}
          selectRowLabel={(row) => `${text.tableSelectRow}${row.name}`}
        />
      </section>
      <section className="kit-gallery-controls" aria-labelledby="kit-gallery-icons-title">
        <h2 id="kit-gallery-icons-title">{text.iconsTitle}</h2>
        <div className="kit-gallery-control-row">
          <Icon name="tank" size={16} label={text.iconSizes[0]} />
          <Icon name="tank" size={20} label={text.iconSizes[1]} />
          <Icon name="tank" size={24} label={text.iconSizes[2]} />
          <Button variant="secondary" iconOnly aria-label={text.iconOnlyButton}>
            <Icon name="search" />
          </Button>
        </div>
        <ul className="kit-gallery-icons">
          {ICON_NAMES.map((name) => (
            <li key={name}>
              <Icon name={name} size={24} />
              <Icon name={name} size={16} />
              <span>{name}</span>
            </li>
          ))}
        </ul>
      </section>
      <section aria-label={text.calloutTonesTitle}>
        <h2>{text.calloutTonesTitle}</h2>
        {text.calloutTones.map((item) => (
          <Callout key={item.tone} tone={item.tone} title={item.title} />
        ))}
      </section>
      <section
        className="kit-gallery-controls"
        data-gallery="typography"
        aria-labelledby="kit-gallery-type-title"
      >
        <h2 id="kit-gallery-type-title">{text.typographyTitle}</h2>
        <PageHeader level={3} title={text.headerTitle} description={text.headerDescription} />
        <dl className="kit-gallery-type">
          {text.typeScale.map((item) => (
            <div key={item.style}>
              <dt>{item.label}</dt>
              <dd data-style={item.style}>{item.sample}</dd>
            </div>
          ))}
        </dl>
        <DataTable
          aria-label={text.numbersLabel}
          density="compact"
          columns={[
            {
              id: 'locale',
              header: text.numbersColumns.locale,
              isRowHeader: true,
              render: (row) => row.label,
            },
            {
              id: 'gravity',
              header: text.numbersColumns.gravity,
              numeric: true,
              render: (row) => formatGravity(1.05, row.id),
            },
            {
              id: 'temperature',
              header: text.numbersColumns.temperature,
              numeric: true,
              render: (row) => withUnit(formatNumber(19.2, undefined, row.id), text.unit),
            },
            {
              id: 'volume',
              header: text.numbersColumns.volume,
              numeric: true,
              render: (row) => withUnit(formatNumber(1250.5, undefined, row.id), 'L'),
            },
          ]}
          rows={[...text.numbersRows]}
        />
      </section>
      <div className="kit-gallery-grid">
        {text.cases.map((item) => {
          const tone: CalloutTone = item.id === 'error' ? 'error' : 'info';
          const status: StatusTone = item.id === 'error' ? 'error' : 'neutral';
          const kind: StateViewProps['kind'] =
            item.id === 'error' ? 'error' : item.id === 'normal' ? 'loading' : 'empty';
          const action =
            item.id === 'disabled' ? <button disabled>{text.retry}</button> : undefined;
          const stateTitle =
            kind === 'loading' ? text.loading : kind === 'empty' ? text.empty : item.title;
          return (
            <section key={item.id} className="kit-gallery-case" data-case={item.id}>
              <h2>{item.label}</h2>
              <Callout tone={tone} title={item.title} action={action}>
                {item.detail}
              </Callout>
              <SummaryCard
                label={item.title}
                value={text.value}
                unit={text.unit}
                description={item.detail}
              />
              <StateView kind={kind} title={stateTitle} description={item.detail} action={action} />
              <StatusBadge tone={status} label={item.title} />
              <div className="kit-gallery-alarms">
                <AlarmMark level={1} label={text.alarms[0]} />
                <AlarmMark level={2} label={text.alarms[1]} />
                <AlarmMark level={3} label={item.id === 'long' ? item.title : text.alarms[2]} />
              </div>
            </section>
          );
        })}
      </div>
    </main>
  );
}

const root = document.getElementById('root');
if (!root) throw new Error('Missing gallery root');
createRoot(root).render(<Gallery />);
