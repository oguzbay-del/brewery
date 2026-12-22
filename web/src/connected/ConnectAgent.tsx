import { useState } from 'react';
import { Button } from '../kit/Button/Button';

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
      <h2 id="connect-agent-title">{labels.title}</h2>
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
      <ol>
        {labels.steps.map((step) => (
          <li key={step}>{step}</li>
        ))}
      </ol>
      <p>{labels.cost}</p>
    </section>
  );
}
