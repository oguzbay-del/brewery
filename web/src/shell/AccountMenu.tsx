import { useState } from 'react';
import { Button } from '../kit/Button/Button';
import { SelectField } from '../kit/SelectField/SelectField';
import { signOut } from '../signin/api';
import { signInText } from '../signin/text';
import {
  forgetWorkspaceId,
  useOptionalWorkspace,
  useWorkspaceActions,
} from '../workspace/WorkspaceProvider';
import { forgetReturnHash, SIGNIN_HASH } from './signInLink';

/** The workspace switcher and sign-out of the profile menu. It shows for a signed-in user. */
export function AccountMenu() {
  const workspace = useOptionalWorkspace();
  const { reload } = useWorkspaceActions();
  const text = signInText();
  const [state, setState] = useState<'idle' | 'pending' | 'error'>('idle');

  if (workspace?.status !== 'ready' && workspace?.status !== 'empty') return null;
  const choices = workspace.status === 'ready' ? (workspace.workspaces ?? []) : [];

  function select(id: string): void {
    // The open page can show a record of the previous workspace, so go to Home.
    window.location.hash = '#/';
    reload(id);
  }

  async function leave(): Promise<void> {
    setState('pending');
    try {
      await signOut();
    } catch {
      setState('error');
      return;
    }
    forgetWorkspaceId();
    forgetReturnHash();
    // A page load drops all data that the screens hold in memory.
    window.location.replace(`${window.location.pathname}${SIGNIN_HASH}`);
    window.location.reload();
  }

  return (
    <>
      {workspace.status === 'ready' && choices.length > 1 && (
        <div className="app-shell__preference">
          <SelectField
            label={text.workspace}
            value={workspace.workspaceId}
            onChange={(value) => select(String(value))}
            options={choices.map((item) => ({ value: item.id, label: item.name ?? item.id }))}
          />
        </div>
      )}
      <div className="app-shell__preference">
        <Button
          variant="secondary"
          type="button"
          isDisabled={state === 'pending'}
          onPress={() => void leave()}
        >
          {text.signOut}
        </Button>
        {state === 'error' && <p role="alert">{text.signOutError}</p>}
      </div>
    </>
  );
}
