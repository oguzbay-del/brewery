import { useState } from 'react';
import { createRoot } from 'react-dom/client';
import {
  AlarmMark,
  Button,
  Callout,
  Dialog,
  SelectField,
  StateView,
  StatusBadge,
  SummaryCard,
  Toggle,
} from '../index';
import type { CalloutTone, StateViewProps, StatusTone } from '../index';
import { galleryText as text } from './catalog';
import '../../styles/tokens.css';
import './gallery.css';

type Theme = (typeof text.themes)[number]['value'];

function Gallery() {
  const [theme, setTheme] = useState<Theme>('light');
  const [notificationsEnabled, setNotificationsEnabled] = useState(false);
  const [actionStatus, setActionStatus] = useState('');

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
          <Button iconOnly aria-label={text.iconButton}>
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
