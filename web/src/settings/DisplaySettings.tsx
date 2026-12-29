import { setLocale, useLocale } from '../i18n/locale';
import { useText } from '../i18n/useText';
import { Heading } from '../kit/Elements/Elements';
import { SelectField } from '../kit/SelectField/SelectField';
import { useOptionalTheme, type ThemeChoice } from '../shell/ThemeProvider';
import './DisplaySettings.css';

/** Settings > Appearance: theme and language. The browser keeps both choices. */
export function DisplaySettings() {
  const theme = useOptionalTheme();
  const locale = useLocale();
  const title = useText('ui.settings.appearance');
  const themeLabel = useText('ui.theme.label');
  const light = useText('ui.theme.light');
  const dark = useText('ui.theme.dark');
  const highContrast = useText('ui.theme.high_contrast');
  const language = useText('ui.shell.language');
  const turkish = useText('ui.shell.language_tr');
  const english = useText('ui.shell.language_en');
  if (!theme) return null;
  return (
    <section className="display-settings" aria-labelledby="display-settings-heading">
      <Heading level={2} id="display-settings-heading">
        {title}
      </Heading>
      <div className="display-settings__fields">
        <SelectField
          label={themeLabel}
          value={theme.theme}
          onChange={(value) => theme.setTheme(value as ThemeChoice)}
          options={[
            { value: 'light', label: light },
            { value: 'dark', label: dark },
            { value: 'high-contrast', label: highContrast },
          ]}
        />
        <SelectField
          label={language}
          value={locale}
          onChange={(value) => setLocale(value === 'tr' ? 'tr' : 'en')}
          options={[
            { value: 'tr', label: turkish, lang: 'tr' },
            { value: 'en', label: english, lang: 'en' },
          ]}
        />
      </div>
    </section>
  );
}
