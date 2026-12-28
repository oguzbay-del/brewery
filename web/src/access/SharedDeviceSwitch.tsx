import { useEffect, useId, useState, type FormEvent } from 'react';
import { ApiError } from '../api/errors';
import { Callout, StateView } from '../kit';
import {
  listSharedDeviceMembers,
  switchSharedDeviceMember,
  type MemberTile,
  type SwitchResponse,
} from './sharedDeviceApi';
import './access.css';
import { FieldSet, Form, Heading, Input, Label, Legend } from '../kit/Elements/Elements';
import { Button } from '../kit/Button/Button';

export interface SharedDeviceSwitchLabels {
  title: string;
  selectMember: string;
  pin: string;
  unlock: string;
  unlocking: string;
  loading: string;
  empty: string;
  loadError: string;
  retry: string;
  invalidPin: string;
  locked: string;
  denied: string;
  error: string;
}

export interface SharedDeviceSwitchProps {
  deviceId: string;
  deviceKey: string;
  labels: SharedDeviceSwitchLabels;
  onSwitched: (result: SwitchResponse) => void;
}

type LoadState =
  | { kind: 'loading' }
  | { kind: 'error' }
  | { kind: 'denied' }
  | { kind: 'ready'; members: MemberTile[] };

export function SharedDeviceSwitch(props: SharedDeviceSwitchProps) {
  return (
    <SharedDeviceSwitchSession key={JSON.stringify([props.deviceId, props.deviceKey])} {...props} />
  );
}

function SharedDeviceSwitchSession({
  deviceId,
  deviceKey,
  labels,
  onSwitched,
}: SharedDeviceSwitchProps) {
  const id = useId();
  const [load, setLoad] = useState<LoadState>({ kind: 'loading' });
  const [reload, setReload] = useState(0);
  const [memberId, setMemberId] = useState('');
  const [pin, setPin] = useState('');
  const [submit, setSubmit] = useState<
    'idle' | 'pending' | 'invalid' | 'locked' | 'denied' | 'error'
  >('idle');

  useEffect(() => {
    const controller = new AbortController();
    listSharedDeviceMembers(deviceId, deviceKey, controller.signal).then(
      (members) => {
        if (!controller.signal.aborted) setLoad({ kind: 'ready', members });
      },
      (error: unknown) => {
        if (controller.signal.aborted) return;
        setLoad(
          error instanceof ApiError && (error.status === 401 || error.status === 403)
            ? { kind: 'denied' }
            : { kind: 'error' },
        );
      },
    );
    return () => controller.abort();
  }, [deviceId, deviceKey, reload]);

  function retry() {
    setLoad({ kind: 'loading' });
    setMemberId('');
    setReload((value) => value + 1);
  }

  async function unlock(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (submit === 'pending') return;
    if (!/^\d{6}$/.test(pin) || !memberId) {
      setSubmit('invalid');
      return;
    }
    setSubmit('pending');
    try {
      const result = await switchSharedDeviceMember(deviceId, deviceKey, memberId, pin);
      setPin('');
      setSubmit('idle');
      onSwitched(result);
    } catch (error: unknown) {
      if (error instanceof ApiError && (error.status === 429 || error.code === 'rate_limited')) {
        setPin('');
        setSubmit('locked');
      } else if (error instanceof ApiError && error.status === 401) {
        setPin('');
        setSubmit(
          error.errors.some((issue) => issue.code === 'pin_invalid') ? 'invalid' : 'denied',
        );
      } else if (error instanceof ApiError && error.status === 403) {
        setPin('');
        setSubmit('denied');
      } else {
        setPin('');
        setSubmit('error');
      }
    }
  }

  return (
    <section className="access-screen" aria-labelledby={`${id}-title`}>
      <Heading level={1} id={`${id}-title`}>
        {labels.title}
      </Heading>
      {load.kind === 'loading' && <StateView kind="loading" title={labels.loading} />}
      {load.kind === 'denied' && <Callout tone="warning" title={labels.denied} />}
      {load.kind === 'error' && (
        <StateView
          kind="error"
          title={labels.loadError}
          action={
            <Button variant="secondary" type="button" onClick={retry}>
              {labels.retry}
            </Button>
          }
        />
      )}
      {load.kind === 'ready' && load.members.length === 0 && (
        <StateView kind="empty" title={labels.empty} />
      )}
      {load.kind === 'ready' && load.members.length > 0 && (
        <Form onSubmit={unlock}>
          <FieldSet>
            <Legend>{labels.selectMember}</Legend>
            <div className="access-screen__members">
              {load.members.map((member) => (
                <Label key={member.member_id}>
                  <Input
                    type="radio"
                    name={`${id}-member`}
                    value={member.member_id}
                    checked={memberId === member.member_id}
                    onChange={() => {
                      setMemberId(member.member_id);
                      setPin('');
                    }}
                  />
                  <span>{member.display_name}</span>
                </Label>
              ))}
            </div>
          </FieldSet>
          <Label htmlFor={`${id}-pin`}>{labels.pin}</Label>
          <Input
            id={`${id}-pin`}
            type="password"
            inputMode="numeric"
            autoComplete="one-time-code"
            pattern="[0-9]{6}"
            maxLength={6}
            value={pin}
            disabled={submit === 'pending'}
            onChange={(event) => setPin(event.target.value.replace(/\D/g, ''))}
          />
          {submit === 'invalid' && <Callout tone="error" title={labels.invalidPin} />}
          {submit === 'locked' && <Callout tone="error" title={labels.locked} />}
          {submit === 'denied' && <Callout tone="warning" title={labels.denied} />}
          {submit === 'error' && <Callout tone="error" title={labels.error} />}
          <Button variant="primary" type="submit" isDisabled={submit === 'pending' || !memberId}>
            {submit === 'pending' ? labels.unlocking : labels.unlock}
          </Button>
        </Form>
      )}
    </section>
  );
}
