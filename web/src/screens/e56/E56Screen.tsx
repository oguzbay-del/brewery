import { useId, type ReactNode } from 'react';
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
import { Heading, List, ListItem } from '../../kit/Elements/Elements';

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
      /** Messages above the editor. */
      notice?: ReactNode;
      /** `empty`: the text of a list without cards. */
      active: { title: string; cards: Card[]; empty?: string };
      available: { title: string; cards: Card[] };
      views: {
        title: string;
        page?: SelectFieldProps;
        select: SelectFieldProps;
        name?: TextFieldProps;
        save?: Action;
        makeDefault?: Action;
        remove?: Action;
      };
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
        <Heading level={1} id={titleId}>
          {title}
        </Heading>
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
          {props.notice}
          <section className="e56-panel">
            <Heading level={2}>{props.views.title}</Heading>
            {props.views.page && <SelectField {...props.views.page} />}
            <SelectField {...props.views.select} />
            {props.views.name && <TextField {...props.views.name} />}
            <div className="e56-actions">
              {[props.views.save, props.views.makeDefault, props.views.remove].map(
                (action, index) =>
                  action && (
                    <Button
                      key={index}
                      variant="secondary"
                      onPress={action.onPress}
                      isDisabled={action.disabled}
                    >
                      {action.label}
                    </Button>
                  ),
              )}
            </div>
          </section>
          <div className="e56-columns">
            <section className="e56-panel">
              <Heading level={2}>{props.active.title}</Heading>
              {props.active.cards.length === 0 && props.active.empty && <p>{props.active.empty}</p>}
              <List ordered className="e56-cards">
                {props.active.cards.map((card, index) => (
                  <ListItem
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
                  </ListItem>
                ))}
              </List>
            </section>
            <section className="e56-panel">
              <Heading level={2}>{props.available.title}</Heading>
              <List className="e56-cards">
                {props.available.cards.map((card) => (
                  <ListItem key={card.id}>
                    <strong>{card.title}</strong>
                    {card.description && <p>{card.description}</p>}
                    <Button
                      variant="secondary"
                      isDisabled={card.isDisabled}
                      onPress={() => props.onAdd(card.id)}
                    >
                      {props.cardLabel('add', card)}
                    </Button>
                  </ListItem>
                ))}
              </List>
            </section>
          </div>
        </>
      ) : (
        <StateView {...props.status} kind={props.kind === 'permission' ? 'error' : props.kind} />
      )}
    </section>
  );
}
