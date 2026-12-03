import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { AlternativeRecipeForm } from '../../recipes/alternative';
import { InvitationScreen, SharedDeviceSwitch } from '../../access';
import '../../styles/tokens.css';
import './visual.css';

const nativeFetch = globalThis.fetch;
globalThis.fetch = async (input, init) => {
  const url = String(input);
  if (url.includes('/shared-devices/') && url.endsWith('/members')) {
    return new Response(
      JSON.stringify([
        { member_id: 'member-1', display_name: 'Sam Brewer' },
        { member_id: 'member-2', display_name: 'Avery Miller' },
      ]),
    );
  }
  if (url.endsWith('/roles')) {
    return new Response(
      JSON.stringify({
        items: [
          {
            id: 'role-1',
            name: 'Operator',
            permissions: ['batch.record'],
            version: 1,
            created_at: '2026-12-01T10:00:00Z',
            updated_at: '2026-12-01T10:00:00Z',
          },
        ],
      }),
    );
  }
  if (url.endsWith('/invitations')) {
    return new Response(JSON.stringify({ items: [] }));
  }
  return nativeFetch(input, init);
};

const alternativeLabels = {
  title: 'Alternative recipe',
  description: 'Create a server-calculated mead, cider or seltzer draft.',
  name: 'Recipe name',
  kind: 'Kind',
  kinds: { mead: 'Mead', cider: 'Cider', seltzer: 'Seltzer' },
  batchVolume: 'Batch volume (L)',
  efficiency: 'Efficiency (%)',
  targetGravity: 'Target gravity (SG)',
  create: 'Create draft',
  creating: 'Creating',
  invalidForm: 'Enter a name and a positive batch volume.',
  denied: 'You cannot create recipes.',
  readOnly: 'This workspace is read-only.',
  error: 'The draft could not be created.',
  created: 'Draft created.',
};

const switchLabels = {
  title: 'Who is brewing?',
  selectMember: 'Select member',
  pin: 'Six-digit PIN',
  unlock: 'Unlock',
  unlocking: 'Unlocking',
  loading: 'Loading members',
  empty: 'No members have a PIN.',
  loadError: 'Members did not load.',
  retry: 'Retry',
  invalidPin: 'Enter the correct six-digit PIN.',
  locked: 'This member is temporarily locked.',
  denied: 'The shared device key is invalid.',
  error: 'The switch failed.',
};

const invitationLabels = {
  title: 'Invite users',
  email: 'Email',
  role: 'Role',
  scope: 'Scope',
  workspaceScope: 'Workspace',
  send: 'Send invitation',
  sending: 'Sending',
  pendingTitle: 'Pending invitations',
  noInvitations: 'No pending invitations.',
  invitation: (role: string, expires: string) => `${role} until ${expires}`,
  revoke: 'Revoke',
  revoking: 'Revoking',
  loading: 'Loading invitations',
  emptyRoles: 'No role is available.',
  loadError: 'Invitations did not load.',
  retry: 'Retry',
  invalidEmail: 'Enter a valid email and role.',
  denied: 'You cannot manage users.',
  stepUp: 'Verify your identity again.',
  error: 'The request failed.',
  sent: 'Invitation sent.',
  sentNoMail: 'Invitation created, but mail was not sent.',
  revoked: 'Invitation revoked.',
  readOnly: 'This workspace is read-only.',
};

function noop() {}

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <main className="web04-visual">
      <AlternativeRecipeForm
        workspaceId="workspace-1"
        canWrite
        labels={alternativeLabels}
        onCreated={noop}
      />
      <SharedDeviceSwitch
        deviceId="device-1"
        deviceKey="visual-evidence-device-key"
        labels={switchLabels}
        onSwitched={noop}
      />
      <InvitationScreen
        workspaceId="workspace-1"
        canWrite
        scopes={[{ id: 'batch-1', kind: 'batch', label: 'Citra Pale Ale #12' }]}
        labels={invitationLabels}
      />
    </main>
  </StrictMode>,
);
