import { useCallback, useState } from 'react';
import { useTranslate } from '../../i18n/useText';
import { Button, Callout, DataTable, Dialog, SelectField, StatusBadge } from '../../kit';
import { Heading, List, ListItem, TextLink } from '../../kit/Elements/Elements';
import { screenHash } from '../../shell/navigation';
import { useLoad, useSubmit } from '../../trade/hooks';
import { LoadState, TradePage } from '../../trade/parts';
import { runStepUp } from '../e48/api';
import {
  createRole,
  deleteRole,
  giveRole,
  listMembers,
  listRoles,
  memberErrorKey,
  needsPasskey,
  removeMember,
  setMemberStatus,
  takeRole,
  updateRole,
  type Member,
  type NewRole,
  type Role,
} from './api';
import { RoleForm } from './RoleForm';
import './members.css';

export interface MembersScreenProps {
  workspaceId: string;
  /** False while the module is read-only. */
  canWrite: boolean;
  userId: string | null;
}

/** A question before a change that takes access away. */
interface Question {
  title: string;
  body: string;
  confirm: string;
  write: () => Promise<unknown>;
  after?: () => void;
}

/** E41: the members, their roles, and the permissions of the roles (#2280). */
export function MembersScreen({ workspaceId, canWrite, userId }: MembersScreenProps) {
  const t = useTranslate();
  const submit = useSubmit();
  const [memberId, setMemberId] = useState<string | null>(null);
  const [role, setRole] = useState<{ from: Role | null; copy: boolean } | null>(null);
  const [question, setQuestion] = useState<Question | null>(null);
  const [saved, setSaved] = useState(false);
  /** The change that waits for a passkey check. */
  const [waiting, setWaiting] = useState<(() => void) | null>(null);
  const [verifyFailed, setVerifyFailed] = useState(false);
  const data = useLoad(
    useCallback(
      async (signal: AbortSignal) => {
        const [members, roles] = await Promise.all([
          listMembers(workspaceId, signal),
          listRoles(workspaceId, signal),
        ]);
        return { members, roles };
      },
      [workspaceId],
    ),
  );

  const change = async (write: () => Promise<unknown>, after?: () => void) => {
    setSaved(false);
    setWaiting(null);
    setVerifyFailed(false);
    let passkey = false;
    let stale = false;
    const done = await submit.run(async () => {
      try {
        await write();
      } catch (error) {
        passkey = needsPasskey(error);
        stale = memberErrorKey(error) === 'ui.members.stale';
        throw error;
      }
    });
    if (done) {
      setSaved(true);
      after?.();
      data.reload();
    } else if (passkey) {
      setWaiting(() => () => void change(write, after));
    } else if (stale) {
      // The next try needs the new version, so the role form closes too.
      setRole(null);
      data.reload();
    }
  };

  const verify = async () => {
    const next = waiting;
    try {
      await runStepUp();
    } catch {
      setVerifyFailed(true);
      return;
    }
    next?.();
  };

  const notices = (
    <>
      {saved && <Callout tone="success" role="status" title={t('ui.members.saved')} />}
      {waiting ? (
        <Callout
          tone="warning"
          role="alert"
          title={t(verifyFailed ? 'ui.members.verify_failed' : 'ui.members.verify_title')}
          action={<Button onPress={() => void verify()}>{t('ui.members.verify')}</Button>}
        />
      ) : (
        // An open role form shows its own error.
        submit.error !== null &&
        !role && <Callout tone="error" role="alert" title={t(memberErrorKey(submit.error))} />
      )}
    </>
  );

  if (data.status !== 'ready') {
    return (
      <TradePage title={t('ui.members.title')} description={t('ui.members.body')}>
        <LoadState load={data} />
      </TradePage>
    );
  }

  const { members, roles } = data.data;
  const roleName = (id: string) => roles.find((item) => item.id === id)?.name ?? '—';
  const nameOf = (member: Member) => {
    const name = member.display_name ?? t('ui.members.unnamed');
    return member.user_id === userId ? t('ui.members.you', { name }) : name;
  };
  const selected = members.find((member) => member.id === memberId) ?? null;
  const locked = !canWrite || submit.busy;

  const saveRole = (body: NewRole) => {
    const before = role && !role.copy ? role.from : null;
    void change(
      () =>
        before
          ? updateRole(workspaceId, before, { name: body.name, permissions: body.permissions })
          : createRole(workspaceId, body, submit.keyFor(body)),
      () => setRole(null),
    );
  };

  return (
    <TradePage
      title={t('ui.members.title')}
      description={t('ui.members.body')}
      actions={<TextLink href={screenHash('E41')}>{t('ui.members.invite')}</TextLink>}
    >
      {notices}
      <Heading level={2}>{t('ui.members.list')}</Heading>
      <DataTable
        aria-label={t('ui.members.list')}
        rows={members}
        columns={[
          { id: 'name', header: t('ui.members.name'), isRowHeader: true, render: nameOf },
          {
            id: 'status',
            header: t('ui.members.status'),
            render: (member) => (
              <StatusBadge
                tone={member.status === 'active' ? 'success' : 'neutral'}
                label={t(`ui.members.status_${member.status}`)}
              />
            ),
          },
          {
            id: 'roles',
            header: t('ui.members.roles'),
            render: (member) =>
              member.assignments.map((item) => roleName(item.role_id)).join(', ') ||
              t('ui.members.no_role'),
          },
          {
            id: 'actions',
            header: t('ui.members.actions'),
            render: (member) => (
              <Button
                size="sm"
                variant="secondary"
                aria-label={t('ui.members.manage_named', { name: nameOf(member) })}
                onPress={() => setMemberId(member.id)}
              >
                {t('ui.members.manage')}
              </Button>
            ),
          },
        ]}
      />
      {selected && (
        <MemberPanel
          key={selected.id}
          member={selected}
          name={nameOf(selected)}
          self={selected.user_id === userId}
          roles={roles}
          locked={locked}
          onClose={() => setMemberId(null)}
          onGive={(roleId) =>
            void change(() =>
              giveRole(
                workspaceId,
                selected.id,
                roleId,
                submit.keyFor([selected.id, roleId, selected.assignments.map((item) => item.id)]),
              ),
            )
          }
          onTake={(id) => void change(() => takeRole(workspaceId, selected.id, id))}
          onEnable={() => void change(() => setMemberStatus(workspaceId, selected, 'active'))}
          onDisable={() =>
            setQuestion({
              title: t('ui.members.disable_title', { name: nameOf(selected) }),
              body: t('ui.members.disable_body'),
              confirm: t('ui.members.disable'),
              write: () => setMemberStatus(workspaceId, selected, 'disabled'),
            })
          }
          onRemove={() =>
            setQuestion({
              title: t('ui.members.remove_title', { name: nameOf(selected) }),
              body: t('ui.members.remove_body'),
              confirm: t('ui.members.remove'),
              write: () => removeMember(workspaceId, selected.id),
              after: () => setMemberId(null),
            })
          }
        />
      )}
      <Heading level={2}>{t('ui.members.role_list')}</Heading>
      {canWrite && !role && (
        <div className="trade-actions">
          <Button onPress={() => setRole({ from: null, copy: false })}>
            {t('ui.members.new_role')}
          </Button>
        </div>
      )}
      {role && (
        <RoleForm
          key={`${role.from?.id ?? 'new'}:${role.copy}`}
          title={
            role.from && !role.copy
              ? t('ui.members.edit_role_named', { role: role.from.name })
              : t('ui.members.new_role')
          }
          start={{
            name:
              role.from && role.copy
                ? t('ui.members.copy_name', { role: role.from.name })
                : (role.from?.name ?? ''),
            landing_screen: role.from?.landing_screen,
            permissions: role.from?.permissions ?? [],
          }}
          isNew={!role.from || role.copy}
          submit={submit}
          onSave={saveRole}
          onCancel={() => setRole(null)}
        />
      )}
      <DataTable
        aria-label={t('ui.members.role_list')}
        rows={roles}
        columns={[
          {
            id: 'name',
            header: t('ui.members.role'),
            isRowHeader: true,
            render: (item) => item.name,
          },
          {
            id: 'permissions',
            header: t('ui.members.permission_count'),
            numeric: true,
            render: (item) => item.permissions.length,
          },
          {
            id: 'actions',
            header: t('ui.members.actions'),
            render: (item) =>
              canWrite && (
                <div className="trade-actions">
                  <Button
                    size="sm"
                    variant="secondary"
                    isDisabled={locked || role !== null}
                    aria-label={t('ui.members.edit_role_named', { role: item.name })}
                    onPress={() => setRole({ from: item, copy: false })}
                  >
                    {t('ui.members.edit_role')}
                  </Button>
                  <Button
                    size="sm"
                    variant="secondary"
                    isDisabled={locked || role !== null}
                    aria-label={t('ui.members.copy_role_named', { role: item.name })}
                    onPress={() => setRole({ from: item, copy: true })}
                  >
                    {t('ui.members.copy_role')}
                  </Button>
                  <Button
                    size="sm"
                    variant="secondary"
                    isDisabled={locked || role !== null}
                    aria-label={t('ui.members.delete_role_named', { role: item.name })}
                    onPress={() =>
                      setQuestion({
                        title: t('ui.members.delete_role_title', { role: item.name }),
                        body: t('ui.members.delete_role_body'),
                        confirm: t('ui.members.delete_role'),
                        write: () => deleteRole(workspaceId, item.id),
                      })
                    }
                  >
                    {t('ui.members.delete_role')}
                  </Button>
                </div>
              ),
          },
        ]}
      />
      <Dialog
        variant="confirmation"
        isOpen={question !== null}
        onOpenChange={(open) => {
          if (!open) setQuestion(null);
        }}
        title={question?.title ?? ''}
        cancelLabel={t('ui.members.cancel')}
        confirmLabel={question?.confirm ?? ''}
        onConfirm={() => {
          if (question) void change(question.write, question.after);
          setQuestion(null);
        }}
      >
        <p>{question?.body}</p>
      </Dialog>
    </TradePage>
  );
}

function MemberPanel({
  member,
  name,
  self,
  roles,
  locked,
  onClose,
  onGive,
  onTake,
  onEnable,
  onDisable,
  onRemove,
}: {
  member: Member;
  name: string;
  /** The own membership: the server refuses to disable or remove it. */
  self: boolean;
  roles: Role[];
  locked: boolean;
  onClose: () => void;
  onGive: (roleId: string) => void;
  onTake: (assignmentId: string) => void;
  onEnable: () => void;
  onDisable: () => void;
  onRemove: () => void;
}) {
  const t = useTranslate();
  const [roleId, setRoleId] = useState('');
  const held = new Set(
    member.assignments.filter((item) => !item.scope_kind).map((item) => item.role_id),
  );
  const free = roles.filter((item) => !held.has(item.id));
  const chosen = free.some((item) => item.id === roleId) ? roleId : '';
  return (
    <section className="members-panel" aria-label={name}>
      <Heading level={3}>{name}</Heading>
      <List className="members-panel__roles">
        {member.assignments.map((item) => {
          const role = roles.find((candidate) => candidate.id === item.role_id)?.name ?? '—';
          const label = item.scope_kind ? t('ui.members.limited', { role }) : role;
          return (
            <ListItem key={item.id}>
              <span>{label}</span>
              <Button
                size="sm"
                variant="secondary"
                isDisabled={locked}
                aria-label={t('ui.members.take_role_named', { role: label })}
                onPress={() => onTake(item.id)}
              >
                {t('ui.members.take_role')}
              </Button>
            </ListItem>
          );
        })}
      </List>
      <div className="trade-filters">
        <SelectField
          label={t('ui.members.role')}
          value={chosen || null}
          onChange={setRoleId}
          isDisabled={locked || free.length === 0}
          options={free.map((item) => ({ value: item.id, label: item.name }))}
        />
        <Button variant="secondary" isDisabled={locked || !chosen} onPress={() => onGive(chosen)}>
          {t('ui.members.add_role')}
        </Button>
      </div>
      <div className="trade-actions">
        {member.status === 'active' ? (
          !self && (
            <Button variant="secondary" isDisabled={locked} onPress={onDisable}>
              {t('ui.members.disable')}
            </Button>
          )
        ) : (
          <Button variant="secondary" isDisabled={locked} onPress={onEnable}>
            {t('ui.members.enable')}
          </Button>
        )}
        {!self && (
          <Button variant="secondary" isDisabled={locked} onPress={onRemove}>
            {t('ui.members.remove')}
          </Button>
        )}
        <Button variant="secondary" onPress={onClose}>
          {t('ui.members.close')}
        </Button>
      </div>
    </section>
  );
}
