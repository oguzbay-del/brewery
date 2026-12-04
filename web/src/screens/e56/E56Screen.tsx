import { useId } from 'react';
import {
  StateView,
  type StateViewProps,
  Button,
  SelectField,
  TextField,
  type SelectFieldProps,
  type TextFieldProps,
} from '../../kit';
import './E56Screen.css';

interface Card {
  id: string;
  title: string;
  description?: string;
  isDisabled?: boolean;
}

interface Action {
  label: string;
  onPress: () => void;
  disabled?: boolean;
}

export type E56ScreenProps = {
  title: string;
  description?: string;
} & (
  | {
      kind: 'ready';
      active: { title: string; cards: Card[] };
      available: { title: string; cards: Card[] };
      views: { title: string; select: SelectFieldProps; name?: TextFieldProps; save?: Action };
      reset?: Action;
      done: Action;
      cardLabel: (action: 'add' | 'remove' | 'up' | 'down', card: Card) => string;
      onAdd: (id: string) => void;
      onRemove: (id: string) => void;
      onMove: (id: string, direction: 'up' | 'down') => void;
      onDropCard?: (id: string, beforeId: string) => void;
    }
  | { kind: 'loading' | 'empty' | 'error' | 'permission'; status: Omit<StateViewProps, 'kind'> }
);

export function E56Screen(props: E56ScreenProps) {
  const titleId = useId();
  const { title, description } = props;

  return (
    <section className="e56-screen" aria-labelledby={titleId}>
      <header>
        <h1 id={titleId}>{title}</h1>
        {description && <p>{description}</p>}
      </header>
      {props.kind === 'ready' ? (
        <>
          <div className="e56-actions">
            {props.reset && (
              <Button
                variant="secondary"
                onPress={props.reset.onPress}
                isDisabled={props.reset.disabled}
              >
                {props.reset.label}
              </Button>
            )}
            <Button onPress={props.done.onPress} isDisabled={props.done.disabled}>
              {props.done.label}
            </Button>
          </div>
          <section className="e56-panel">
            <h2>{props.views.title}</h2>
            <SelectField {...props.views.select} />
            {props.views.name && <TextField {...props.views.name} />}
            {props.views.save && (
              <Button
                variant="secondary"
                onPress={props.views.save.onPress}
                isDisabled={props.views.save.disabled}
              >
                {props.views.save.label}
              </Button>
            )}
          </section>
          <div className="e56-columns">
            <section className="e56-panel">
              <h2>{props.active.title}</h2>
              <ol className="e56-cards">
                {props.active.cards.map((card, index) => (
                  <li
                    key={card.id}
                    draggable={!!props.onDropCard && !card.isDisabled}
                    onDragStart={(event) => {
                      event.dataTransfer.setData('application/x-gristora-dashboard-card', card.id);
                      event.dataTransfer.effectAllowed = 'move';
                    }}
                    onDragOver={(event) => {
                      if (
                        props.onDropCard &&
                        !card.isDisabled &&
                        event.dataTransfer.types.includes('application/x-gristora-dashboard-card')
                      ) {
                        event.preventDefault();
                      }
                    }}
                    onDrop={(event) => {
                      const id = event.dataTransfer.getData(
                        'application/x-gristora-dashboard-card',
                      );
                      if (props.onDropCard && !card.isDisabled && id && id !== card.id) {
                        event.preventDefault();
                        props.onDropCard(id, card.id);
                      }
                    }}
                  >
                    <strong>{card.title}</strong>
                    {card.description && <p>{card.description}</p>}
                    <div className="e56-actions">
                      <Button
                        variant="secondary"
                        isDisabled={card.isDisabled || index === 0}
                        onPress={() => props.onMove(card.id, 'up')}
                      >
                        {props.cardLabel('up', card)}
                      </Button>
                      <Button
                        variant="secondary"
                        isDisabled={card.isDisabled || index === props.active.cards.length - 1}
                        onPress={() => props.onMove(card.id, 'down')}
                      >
                        {props.cardLabel('down', card)}
                      </Button>
                      <Button
                        variant="secondary"
                        isDisabled={card.isDisabled}
                        onPress={() => props.onRemove(card.id)}
                      >
                        {props.cardLabel('remove', card)}
                      </Button>
                    </div>
                  </li>
                ))}
              </ol>
            </section>
            <section className="e56-panel">
              <h2>{props.available.title}</h2>
              <ul className="e56-cards">
                {props.available.cards.map((card) => (
                  <li key={card.id}>
                    <strong>{card.title}</strong>
                    {card.description && <p>{card.description}</p>}
                    <Button
                      variant="secondary"
                      isDisabled={card.isDisabled}
                      onPress={() => props.onAdd(card.id)}
                    >
                      {props.cardLabel('add', card)}
                    </Button>
                  </li>
                ))}
              </ul>
            </section>
          </div>
        </>
      ) : (
        <StateView {...props.status} kind={props.kind === 'permission' ? 'error' : props.kind} />
      )}
    </section>
  );
}
