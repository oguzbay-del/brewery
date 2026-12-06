import { useCallback, useLayoutEffect, useRef, useState } from 'react';
import {
  Menu,
  MenuItem,
  MenuTrigger,
  Popover,
  Toolbar as AriaToolbar,
} from 'react-aria-components';
import { Button } from '../Button/Button';
import './Toolbar.css';

export interface ToolbarAction {
  id: string;
  label: string;
  onAction: () => void;
  isDisabled?: boolean;
  opensDialog?: boolean;
}

export interface ToolbarProps {
  label: string;
  moreLabel: string;
  primaryActions: ToolbarAction[];
  additionalActions: ToolbarAction[];
  orientation?: 'horizontal' | 'vertical';
}

export function Toolbar({
  label,
  moreLabel,
  primaryActions,
  additionalActions,
  orientation = 'horizontal',
}: ToolbarProps) {
  const container = useRef<HTMLDivElement>(null);
  const measure = useRef<HTMLDivElement>(null);
  const [visible, setVisible] = useState(0);
  const visibleRef = useRef(0);
  const pendingFocus = useRef(false);
  const moreRef = useRef<HTMLButtonElement>(null);
  const toolbarRef = useRef<HTMLDivElement>(null);
  const [menuOpen, setMenuOpen] = useState(false);
  const [frozenItems, setFrozenItems] = useState<ToolbarAction[]>([]);
  const updateVisible = useCallback((next: number) => {
    if (next === visibleRef.current) return;
    const active = document.activeElement;
    const focusedIndex = Number((active as HTMLElement | null)?.dataset.toolbarExtraIndex);
    if (
      active instanceof HTMLElement &&
      active.dataset.toolbarExtraIndex !== undefined &&
      focusedIndex >= next
    ) {
      pendingFocus.current = true;
    }
    visibleRef.current = next;
    setVisible(next);
  }, []);
  useLayoutEffect(() => {
    if (pendingFocus.current) moreRef.current?.focus();
    pendingFocus.current = false;
  }, [visible]);
  useLayoutEffect(() => {
    const root = container.current;
    const ruler = measure.current;
    if (!root || !ruler) return;
    const update = () => {
      const widths = Array.from(ruler.children, (child) => child.getBoundingClientRect().width);
      const gap = Number.parseFloat(getComputedStyle(ruler).columnGap) || 0;
      const primary = widths.slice(0, primaryActions.length).reduce((sum, width) => sum + width, 0);
      const extras = widths.slice(primaryActions.length, -1);
      const more = widths.at(-1) ?? 0;
      const available = root.clientWidth;
      const total =
        primary +
        extras.reduce((sum, width) => sum + width, 0) +
        gap * Math.max(0, primaryActions.length + extras.length - 1);
      if (orientation === 'vertical' || total <= available) {
        updateVisible(extras.length);
        return;
      }
      let used = primary + more + gap * primaryActions.length;
      let count = 0;
      for (const width of extras) {
        if (used + gap + width > available) break;
        used += gap + width;
        count += 1;
      }
      updateVisible(count);
    };
    update();
    if (additionalActions.length === 0) return;
    let frame = 0;
    const observer = new ResizeObserver(() => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(update);
    });
    observer.observe(root);
    observer.observe(ruler);
    Array.from(ruler.children).forEach((child) => observer.observe(child));
    return () => {
      observer.disconnect();
      cancelAnimationFrame(frame);
    };
  }, [primaryActions, additionalActions, moreLabel, orientation, updateVisible]);
  const hidden = additionalActions.slice(visible);
  const menuItems = menuOpen ? frozenItems : hidden;
  const renderButton = (action: ToolbarAction, extraIndex?: number) => (
    <Button
      key={action.id}
      data-toolbar-extra-index={extraIndex}
      variant="secondary"
      isDisabled={action.isDisabled}
      aria-haspopup={action.opensDialog ? 'dialog' : undefined}
      onPress={action.onAction}
    >
      {action.label}
    </Button>
  );
  return (
    <div className="kit-toolbar-container" ref={container}>
      <AriaToolbar
        ref={toolbarRef}
        aria-label={label}
        orientation={orientation}
        className="kit-toolbar"
      >
        {primaryActions.map((action) => renderButton(action))}
        {additionalActions.slice(0, visible).map((action, index) => renderButton(action, index))}
        {(hidden.length > 0 || menuOpen) && (
          <MenuTrigger
            isOpen={menuOpen}
            onOpenChange={(open) => {
              if (open) setFrozenItems(hidden);
              setMenuOpen(open);
              if (!open && hidden.length === 0) {
                requestAnimationFrame(() =>
                  toolbarRef.current
                    ?.querySelector<HTMLButtonElement>('button:not(:disabled)')
                    ?.focus(),
                );
              }
            }}
          >
            <Button ref={moreRef} variant="secondary">
              {moreLabel}
            </Button>
            <Popover className="kit-toolbar-popover">
              <Menu aria-label={moreLabel} className="kit-toolbar-menu" items={menuItems}>
                {(action) => (
                  <MenuItem
                    id={action.id}
                    textValue={action.label}
                    isDisabled={action.isDisabled}
                    aria-haspopup={action.opensDialog ? 'dialog' : undefined}
                    onAction={action.onAction}
                    className="kit-toolbar-menu-item"
                  >
                    {action.label}
                  </MenuItem>
                )}
              </Menu>
            </Popover>
          </MenuTrigger>
        )}
      </AriaToolbar>
      {additionalActions.length > 0 && (
        <div className="kit-toolbar-measure" ref={measure} aria-hidden="true" inert>
          {[...primaryActions, ...additionalActions].map((action) => renderButton(action))}
          <Button variant="secondary">{moreLabel}</Button>
        </div>
      )}
    </div>
  );
}
