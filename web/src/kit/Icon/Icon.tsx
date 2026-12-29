import { ICON_SHAPES } from './shapes';
import './Icon.css';

export type IconName = keyof typeof ICON_SHAPES;
export type IconSize = 16 | 20 | 24;

export interface IconProps {
  name: IconName;
  /** The width and height in CSS px. */
  size?: IconSize;
  /**
   * The accessible name, from the text catalog. Set it only when the icon stands alone.
   * Without it the icon is decorative and assistive technology does not read it. In an
   * icon-only `Button`, give the name to the button (`aria-label`), not to the icon.
   */
  label?: string;
}

export const ICON_NAMES = Object.keys(ICON_SHAPES) as IconName[];

/** An outline icon in the color of the text around it. */
export function Icon({ name, size = 20, label }: IconProps) {
  return (
    <svg
      className="kit-icon"
      data-icon={name}
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      // The large size needs a thinner line to keep the weight of the text next to it.
      strokeWidth={size === 24 ? 1.5 : 1.75}
      strokeLinecap="round"
      strokeLinejoin="round"
      focusable="false"
      {...(label ? { role: 'img', 'aria-label': label } : { 'aria-hidden': true })}
    >
      {ICON_SHAPES[name]}
    </svg>
  );
}
