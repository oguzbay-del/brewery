import { Button as AriaButton, type ButtonProps as AriaButtonProps } from 'react-aria-components';
import { forwardRef, type ComponentProps, type ReactNode } from 'react';
import './Button.css';

export type ButtonVariant = 'primary' | 'secondary' | 'destructive' | 'plain';
export type ButtonSize = 'regular' | 'sm';

type ButtonBaseProps = Omit<AriaButtonProps, 'aria-label' | 'children' | 'className' | 'style'> & {
  children: ReactNode;
  className?: string;
  size?: ButtonSize;
  variant?: ButtonVariant;
  /** React Aria drops this attribute; the Kit puts it on the element. */
  'aria-busy'?: boolean;
};

export type ButtonProps =
  | (ButtonBaseProps & { 'aria-label': string; iconOnly: true })
  | (ButtonBaseProps & { 'aria-label'?: string; iconOnly?: false });

export const Button = forwardRef<HTMLButtonElement, ButtonProps>(function Button(
  {
    variant = 'primary',
    size = 'regular',
    iconOnly = false,
    className,
    'aria-busy': ariaBusy,
    ...props
  },
  ref,
) {
  const classes = ['kit-button', className].filter(Boolean).join(' ');

  return (
    <AriaButton
      {...props}
      ref={ref}
      className={classes}
      data-variant={variant}
      data-size={size}
      data-icon-only={iconOnly || undefined}
      {...(ariaBusy === undefined
        ? {}
        : {
            render: (domProps: ComponentProps<'button'>) => (
              <button {...domProps} aria-busy={ariaBusy} />
            ),
          })}
    />
  );
});
