import { useLayoutEffect, useRef, useState } from 'react';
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
        setVisible(extras.length);
        return;
      }
      let used = primary + more + gap * primaryActions.length;
      let count = 0;
      for (const width of extras) {
        if (used + gap + width > available) break;
        used += gap + width;
        count += 1;
      }
      setVisible(count);
    };
    update();
    const observer = new ResizeObserver(update);
    observer.observe(root);
    observer.observe(ruler);
    Array.from(ruler.children).forEach((child) => observer.observe(child));
    return () => observer.disconnect();
  }, [primaryActions, additionalActions, moreLabel, orientation]);
  const hidden = additionalActions.slice(visible);
  const renderButton = (action: ToolbarAction) => (
    <Button
      key={action.id}
      variant="secondary"
      isDisabled={action.isDisabled}
      onPress={action.onAction}
    >
      {action.label}
    </Button>
  );
  return (
    <div className="kit-toolbar-container" ref={container}>
      <AriaToolbar aria-label={label} orientation={orientation} className="kit-toolbar">
        {primaryActions.map(renderButton)}
        {additionalActions.slice(0, visible).map(renderButton)}
        {hidden.length > 0 && (
          <MenuTrigger>
            <Button variant="secondary">{moreLabel}</Button>
            <Popover className="kit-toolbar-popover">
              <Menu aria-label={moreLabel} className="kit-toolbar-menu" items={hidden}>
                {(action) => (
                  <MenuItem
                    id={action.id}
                    textValue={action.label}
                    isDisabled={action.isDisabled}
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
      <div className="kit-toolbar-measure" ref={measure} aria-hidden="true" inert>
        {[...primaryActions, ...additionalActions].map(renderButton)}
        <Button variant="secondary">{moreLabel}</Button>
      </div>
    </div>
  );
}
