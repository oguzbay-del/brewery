import { useState } from 'react';
import { Button } from '../kit/Button/Button';
import { Heading, List, ListItem } from '../kit/Elements/Elements';

export interface ConnectAgentLabels {
  title: string;
  intro: string;
  address: string;
  copy: string;
  copied: string;
  copyError: string;
  steps: string[];
  cost: string;
}

/** How to connect an AI agent of the user: the MCP address and the steps. */
export function ConnectAgent({ url, labels }: { url: string; labels: ConnectAgentLabels }) {
  const [copy, setCopy] = useState<'idle' | 'copied' | 'error'>('idle');

  async function copyAddress() {
    try {
      await navigator.clipboard.writeText(url);
      setCopy('copied');
    } catch {
      setCopy('error');
    }
  }

  return (
    <section className="connected-apps__agent" aria-labelledby="connect-agent-title">
      <Heading level={2} id="connect-agent-title">
        {labels.title}
      </Heading>
      <p>{labels.intro}</p>
      <p className="connected-apps__address-label">{labels.address}</p>
      <div className="connected-apps__address">
        <code>{url}</code>
        <Button variant="secondary" onPress={() => void copyAddress()}>
          {labels.copy}
        </Button>
      </div>
      <p className="connected-apps__copy-status" aria-live="polite">
        {copy === 'copied' ? labels.copied : copy === 'error' ? labels.copyError : ''}
      </p>
      <List ordered>
        {labels.steps.map((step) => (
          <ListItem key={step}>{step}</ListItem>
        ))}
      </List>
      <p>{labels.cost}</p>
    </section>
  );
}
