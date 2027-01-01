import { useTranslate } from '../i18n/useText';
import { TextLink } from '../kit/Elements/Elements';
import { CUSTOMERS_HASH } from '../shell/screenLinks';
import { importCustomers } from './api';
import { CsvImportForm } from './CsvImportForm';
import { TradePage } from './parts';

/** E65: imports customer cards from a CSV file. */
export function CustomerImportScreen({ workspaceId }: { workspaceId: string }) {
  const t = useTranslate();
  return (
    <TradePage
      title={t('ui.customer.import')}
      actions={<TextLink href={CUSTOMERS_HASH}>{t('ui.customer.title')}</TextLink>}
    >
      <CsvImportForm
        texts="ui.customer"
        send={(body, key) => importCustomers(workspaceId, body, key)}
      />
    </TradePage>
  );
}
