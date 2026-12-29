import { Input as AriaInput, TextArea as AriaTextArea } from 'react-aria-components';
import type { ComponentProps } from 'react';
import '../Button/Button.css';
import './Elements.css';

/*
 * Kit building blocks. Each one takes the props of the element that it draws.
 * The base look has no specificity (:where), so a screen class can change the layout.
 * A list, table, form or group gets the Kit layout only when the caller gives no class.
 */

function join(base: string, className?: string): string {
  return className ? `${base} ${className}` : base;
}

/** `data-look` marks an element without a screen class. */
function look(className?: string): true | undefined {
  return className ? undefined : true;
}

export function Input({
  className,
  ...props
}: Omit<ComponentProps<typeof AriaInput>, 'className'> & { className?: string }) {
  return <AriaInput {...props} className={join('kit-input', className)} />;
}

export function TextArea({
  className,
  ...props
}: Omit<ComponentProps<typeof AriaTextArea>, 'className'> & { className?: string }) {
  return <AriaTextArea {...props} className={join('kit-input', className)} />;
}

export function SelectBox({ className, ...props }: ComponentProps<'select'>) {
  return <select {...props} className={join('kit-select-box', className)} />;
}

export function Option(props: ComponentProps<'option'>) {
  return <option {...props} />;
}

export function OptGroup(props: ComponentProps<'optgroup'>) {
  return <optgroup {...props} />;
}

export function Label({ className, ...props }: ComponentProps<'label'>) {
  return <label {...props} className={join('kit-label', className)} />;
}

export function Form({ className, ...props }: ComponentProps<'form'>) {
  return <form {...props} className={join('kit-form', className)} data-look={look(className)} />;
}

export function FieldSet({ className, ...props }: ComponentProps<'fieldset'>) {
  return (
    <fieldset {...props} className={join('kit-fieldset', className)} data-look={look(className)} />
  );
}

export function Legend({ className, ...props }: ComponentProps<'legend'>) {
  return <legend {...props} className={join('kit-legend', className)} />;
}

export function TextLink({
  look: linkLook = 'text',
  className,
  ...props
}: ComponentProps<'a'> & {
  /** `button`: the secondary Button look for an action that opens another screen. */
  look?: 'text' | 'button';
}) {
  // A plain anchor keeps the browser behavior, also when a handler prevents the navigation.
  return linkLook === 'button' ? (
    <a {...props} data-variant="secondary" className={join('kit-link kit-button', className)} />
  ) : (
    <a {...props} className={join('kit-link', className)} />
  );
}

export function Heading({
  level,
  className,
  ...props
}: ComponentProps<'h1'> & { level: 1 | 2 | 3 | 4 | 5 | 6 }) {
  const Tag = `h${level}` as const;
  return <Tag {...props} className={join('kit-heading', className)} />;
}

export function List({
  ordered = false,
  card = false,
  className,
  ...props
}: ComponentProps<'ul'> & { ordered?: boolean; card?: boolean }) {
  const Tag = (ordered ? 'ol' : 'ul') as 'ul';
  return (
    <Tag
      {...props}
      className={join('kit-list', className)}
      data-look={ordered ? undefined : look(className)}
      data-card={card || undefined}
    />
  );
}

export function ListItem({ className, ...props }: ComponentProps<'li'>) {
  return <li {...props} className={join('kit-list-item', className)} />;
}

export function DescList({ className, ...props }: ComponentProps<'dl'>) {
  return <dl {...props} className={join('kit-desc-list', className)} data-look={look(className)} />;
}

export function Term({ className, ...props }: ComponentProps<'dt'>) {
  return <dt {...props} className={join('kit-term', className)} />;
}

export function Detail({ className, ...props }: ComponentProps<'dd'>) {
  return <dd {...props} className={join('kit-detail', className)} />;
}

export function PlainTable({ className, ...props }: ComponentProps<'table'>) {
  return <table {...props} className={join('kit-table', className)} data-look={look(className)} />;
}

export function TableCaption(props: ComponentProps<'caption'>) {
  return <caption {...props} />;
}

export function TableHead(props: ComponentProps<'thead'>) {
  return <thead {...props} />;
}

export function TableBody(props: ComponentProps<'tbody'>) {
  return <tbody {...props} />;
}

export function TableRow(props: ComponentProps<'tr'>) {
  return <tr {...props} />;
}

export function HeaderCell(props: ComponentProps<'th'>) {
  return <th {...props} />;
}

export function TableCell(props: ComponentProps<'td'>) {
  return <td {...props} />;
}

export function Progress({ className, ...props }: ComponentProps<'progress'>) {
  return <progress {...props} className={join('kit-progress', className)} />;
}
