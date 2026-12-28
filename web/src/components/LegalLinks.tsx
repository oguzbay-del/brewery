import { useLocale, useTranslate } from '../i18n/useText';
import './LegalLinks.css';
import { TextLink } from '../kit/Elements/Elements';

const SITE = 'https://gristora.com';

/** Links to the app privacy policy and terms of use on the GRISTORA website. */
export function LegalLinks() {
  const translate = useTranslate();
  const root = useLocale() === 'tr' ? `${SITE}/tr` : SITE;
  return (
    <p className="legal-links">
      <TextLink href={`${root}/privacy/`} target="_blank" rel="noreferrer">
        {translate('ui.legal.privacy')}
      </TextLink>
      <TextLink href={`${root}/terms/`} target="_blank" rel="noreferrer">
        {translate('ui.legal.terms')}
      </TextLink>
    </p>
  );
}
