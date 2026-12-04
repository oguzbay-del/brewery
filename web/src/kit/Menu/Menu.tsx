import { Menu as AriaMenu, MenuItem, MenuTrigger, Popover } from 'react-aria-components';
import type { Key } from 'react-aria-components';
import { Button } from '../Button/Button';
import './Menu.css';

export interface MenuItemOption {
  id: string;
  label: string;
  isDisabled?: boolean;
  destructive?: boolean;
}

export interface MenuProps {
  /** Visible label of the trigger button. */
  label: string;
  items: MenuItemOption[];
  onAction: (id: string) => void;
  isOpen?: boolean;
  onOpenChange?: (isOpen: boolean) => void;
}

export function Menu({ label, items, onAction, isOpen, onOpenChange }: MenuProps) {
  const disabledKeys = items.filter((item) => item.isDisabled).map((item) => item.id);

  return (
    <MenuTrigger isOpen={isOpen} onOpenChange={onOpenChange}>
      <Button variant="secondary">{label}</Button>
      <Popover className="kit-menu-popover" placement="bottom start">
        <AriaMenu
          className="kit-menu"
          aria-label={label}
          disabledKeys={disabledKeys}
          onAction={(key: Key) => onAction(String(key))}
        >
          {items.map((item) => (
            <MenuItem
              key={item.id}
              id={item.id}
              textValue={item.label}
              className="kit-menu-item"
              data-destructive={item.destructive || undefined}
            >
              {item.label}
            </MenuItem>
          ))}
        </AriaMenu>
      </Popover>
    </MenuTrigger>
  );
}
