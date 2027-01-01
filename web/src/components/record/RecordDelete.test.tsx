import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { ApiError } from '../../api/errors';
import { RecordDelete } from './RecordDelete';

vi.mock('../../modules/ModulesProvider', () => ({ useModuleAccess: () => 'on' }));
vi.mock('../../i18n/useText', () => ({ useTranslate: () => (key: string) => key }));

describe('RecordDelete', () => {
  it('says why an occupied tank was not deleted and does not ask to try again', async () => {
    const onStale = vi.fn();
    const refused = Object.assign(Object.create(ApiError.prototype), {
      status: 409,
      errors: [{ field: '/id', code: 'vessel_occupied' }],
    }) as ApiError;
    render(
      <RecordDelete
        moduleId="production"
        name="FV1"
        body="body"
        remove={() => Promise.reject(refused)}
        onDeleted={vi.fn()}
        onStale={onStale}
      />,
    );
    fireEvent.click(screen.getByRole('button', { name: 'ui.record.delete_label' }));
    fireEvent.click(screen.getByRole('button', { name: 'ui.record.delete' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('ui.record.delete_vessel_occupied');
    expect(onStale).not.toHaveBeenCalled();
  });
});
