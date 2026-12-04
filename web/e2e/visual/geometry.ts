import type { Page } from '@playwright/test';

export type GeometryFindingCategory =
  | 'interactive-overlap'
  | 'document-horizontal-overflow'
  | 'element-out-of-viewport'
  | 'clipping'
  | 'alignment';

export type GeometryAlignmentEdge = 'left' | 'right' | 'top' | 'bottom' | 'centerX' | 'centerY';

export interface GeometryBounds {
  x: number;
  y: number;
  width: number;
  height: number;
  top: number;
  right: number;
  bottom: number;
  left: number;
}

export interface GeometryViewport {
  width: number;
  height: number;
}

export interface GeometryElementDescription {
  selector: string;
  tagName: string;
  id: string | null;
  classes: string[];
  role: string | null;
  ariaLabel: string | null;
  text: string;
  bounds: GeometryBounds;
}

export interface GeometryAlignmentGroup {
  name: string;
  selector: string;
  edge: GeometryAlignmentEdge;
  referenceSelector?: string;
  tolerancePx?: number;
}

export interface GeometryClippingException {
  selector: string;
  reason: string;
}

export interface GeometryExceptionCount {
  selector: string;
  reason: string;
  count: number;
}

/**
 * Documented clipping exceptions. Each entry needs a one-line reason. Matches
 * are counted in GeometryReport.exceptions and never in findings.
 */
export const DEFAULT_CLIPPING_EXCEPTIONS: readonly GeometryClippingException[] = [
  {
    selector: '[data-testid="hidden-select-container"]',
    reason:
      'react-aria HiddenSelect form mirror: a 1x1 visually hidden container for native form submit, not user-visible content.',
  },
];

export interface GeometryOptions {
  alignmentGroups?: GeometryAlignmentGroup[];
  tolerancePx?: number;
  clippingExceptions?: readonly GeometryClippingException[];
}

export interface GeometryFinding {
  category: GeometryFindingCategory;
  reason: string;
  message: string;
  viewport: GeometryViewport;
  element?: GeometryElementDescription;
  relatedElements?: GeometryElementDescription[];
  bounds?: GeometryBounds;
  axis?: 'x' | 'y';
  overlapArea?: number;
  overflowPx?: number;
  deltaPx?: number;
  group?: string;
}

export interface GeometryReport {
  viewport: GeometryViewport;
  findings: GeometryFinding[];
  exceptions: GeometryExceptionCount[];
}

/**
 * Collects deterministic browser geometry diagnostics without throwing on the
 * first defect.
 *
 * Assumptions:
 * - The layout viewport is documentElement.clientWidth/clientHeight.
 * - Only horizontal document overflow is reported; ordinary vertical scrolling
 *   is expected.
 * - Overlay exclusions apply to overlap checks only: role="dialog",
 *   role="menu", role="listbox", [data-overlay], and sticky [data-sticky].
 * - Clipping exceptions apply only to clipping checks: [data-scroll-region],
 *   ellipsis elements with an accessible full name, and the documented
 *   DEFAULT_CLIPPING_EXCEPTIONS list (reported separately in `exceptions`).
 */
export async function collectGeometryFindings(
  page: Page,
  options: GeometryOptions = {},
): Promise<GeometryReport> {
  return page.evaluate(
    (inputOptions: GeometryOptions) => {
      const DEFAULT_TOLERANCE_PX = 1;
      const tolerance = inputOptions.tolerancePx ?? DEFAULT_TOLERANCE_PX;
      const viewport: GeometryViewport = {
        width: document.documentElement.clientWidth || window.innerWidth,
        height: document.documentElement.clientHeight || window.innerHeight,
      };
      const findings: GeometryFinding[] = [];
      const clippingExceptions = inputOptions.clippingExceptions ?? [];
      const exceptionCounts = new Map<string, number>();

      const round = (value: number): number => Math.round(value * 100) / 100;

      const toBounds = (rect: DOMRect): GeometryBounds => ({
        x: round(rect.x),
        y: round(rect.y),
        width: round(rect.width),
        height: round(rect.height),
        top: round(rect.top),
        right: round(rect.right),
        bottom: round(rect.bottom),
        left: round(rect.left),
      });

      const escapeCssIdentifier = (value: string): string => {
        if (typeof CSS !== 'undefined' && typeof CSS.escape === 'function') {
          return CSS.escape(value);
        }

        return value.replace(/[^a-zA-Z0-9_-]/g, (character) => `\\${character}`);
      };

      const selectorFor = (element: Element): string => {
        const id = element.getAttribute('id');
        if (id) {
          return `#${escapeCssIdentifier(id)}`;
        }

        const testId = element.getAttribute('data-testid');
        if (testId) {
          const escapedTestId = testId.replace(/\\/g, '\\\\').replace(/"/g, '\\"');
          return `[data-testid="${escapedTestId}"]`;
        }

        const parts: string[] = [];
        let current: Element | null = element;

        while (current && current !== document.documentElement) {
          const currentElement: Element = current;
          const tagName = currentElement.tagName.toLowerCase();
          let part = tagName;
          const parent = currentElement.parentElement;

          if (parent) {
            const siblings = Array.from(parent.children).filter(
              (sibling) => sibling.tagName === currentElement.tagName,
            );

            if (siblings.length > 1) {
              part += `:nth-of-type(${siblings.indexOf(currentElement) + 1})`;
            }
          }

          parts.unshift(part);
          current = parent;
        }

        return parts.length > 0 ? parts.join(' > ') : element.tagName.toLowerCase();
      };

      const describeElement = (element: Element): GeometryElementDescription => {
        const rect = element.getBoundingClientRect();

        return {
          selector: selectorFor(element),
          tagName: element.tagName.toLowerCase(),
          id: element.getAttribute('id'),
          classes: Array.from(element.classList).sort(),
          role: element.getAttribute('role'),
          ariaLabel: element.getAttribute('aria-label'),
          text: (element.textContent ?? '').replace(/\s+/g, ' ').trim().slice(0, 160),
          bounds: toBounds(rect),
        };
      };

      const isVisibleElement = (element: Element): boolean => {
        const rect = element.getBoundingClientRect();
        if (rect.width <= 0 || rect.height <= 0) {
          return false;
        }

        const style = window.getComputedStyle(element);
        if (
          style.display === 'none' ||
          style.visibility === 'hidden' ||
          style.visibility === 'collapse'
        ) {
          return false;
        }

        if (style.opacity !== '' && Number(style.opacity) <= 0) {
          return false;
        }

        return true;
      };

      const hasTextContent = (element: Element): boolean =>
        (element.textContent ?? '').trim().length > 0;

      const hasAccessibleFullName = (element: Element): boolean => {
        if ((element.getAttribute('aria-label') ?? '').trim().length > 0) {
          return true;
        }

        if ((element.getAttribute('title') ?? '').trim().length > 0) {
          return true;
        }

        const labelledBy = element.getAttribute('aria-labelledby');
        if (!labelledBy) {
          return false;
        }

        return labelledBy
          .split(/\s+/)
          .some((id) => (document.getElementById(id)?.textContent ?? '').trim().length > 0);
      };

      const isClippingContainer = (element: Element): boolean => {
        const style = window.getComputedStyle(element);
        const clipsX = style.overflowX === 'hidden' || style.overflowX === 'clip';
        const clipsY = style.overflowY === 'hidden' || style.overflowY === 'clip';

        if (!clipsX && !clipsY) {
          return false;
        }

        const htmlElement = element as HTMLElement;
        const horizontalOverflow =
          clipsX && htmlElement.scrollWidth > htmlElement.clientWidth + tolerance;
        const verticalOverflow =
          clipsY && htmlElement.scrollHeight > htmlElement.clientHeight + tolerance;

        return horizontalOverflow || verticalOverflow;
      };

      const isNamedEllipsis = (element: Element): boolean => {
        const style = window.getComputedStyle(element);
        const clipsX = style.overflowX === 'hidden' || style.overflowX === 'clip';

        return clipsX && style.textOverflow === 'ellipsis' && hasAccessibleFullName(element);
      };

      const findClippingContainer = (element: Element): Element | null => {
        let current: Element | null = element;

        while (current && current !== document.documentElement) {
          if (isClippingContainer(current)) {
            return current;
          }

          current = current.parentElement;
        }

        return null;
      };

      const overlayContext = (element: Element): Element | null => {
        let current: Element | null = element;

        while (current) {
          const role = current.getAttribute('role');
          if (role === 'dialog' || role === 'menu' || role === 'listbox') {
            return current;
          }

          if (current.hasAttribute('data-overlay')) {
            return current;
          }

          if (
            current.hasAttribute('data-sticky') &&
            window.getComputedStyle(current).position === 'sticky'
          ) {
            return current;
          }

          current = current.parentElement;
        }

        return null;
      };

      const sharesAncestry = (first: Element, second: Element): boolean =>
        first.contains(second) || second.contains(first);

      const overlapArea = (first: DOMRect, second: DOMRect): number => {
        const left = Math.max(first.left, second.left);
        const right = Math.min(first.right, second.right);
        const top = Math.max(first.top, second.top);
        const bottom = Math.min(first.bottom, second.bottom);

        if (right <= left || bottom <= top) {
          return 0;
        }

        return (right - left) * (bottom - top);
      };

      const alignmentValue = (rect: DOMRect, edge: GeometryAlignmentEdge): number => {
        if (edge === 'left') {
          return rect.left;
        }

        if (edge === 'right') {
          return rect.right;
        }

        if (edge === 'top') {
          return rect.top;
        }

        if (edge === 'bottom') {
          return rect.bottom;
        }

        if (edge === 'centerX') {
          return rect.left + rect.width / 2;
        }

        return rect.top + rect.height / 2;
      };

      const alignmentAxis = (edge: GeometryAlignmentEdge): 'x' | 'y' =>
        edge === 'left' || edge === 'right' || edge === 'centerX' ? 'x' : 'y';

      const compareText = (first: string, second: string): number => {
        if (first < second) {
          return -1;
        }

        if (first > second) {
          return 1;
        }

        return 0;
      };

      const visibleElements = Array.from(document.querySelectorAll('body *')).filter((element) =>
        isVisibleElement(element),
      );

      const documentWidth = Math.max(
        document.documentElement.scrollWidth,
        document.body ? document.body.scrollWidth : 0,
      );

      if (documentWidth > viewport.width + tolerance) {
        findings.push({
          category: 'document-horizontal-overflow',
          reason: `Document scrollWidth ${round(documentWidth)}px exceeds viewport width ${round(
            viewport.width,
          )}px by ${round(documentWidth - viewport.width)}px.`,
          message: 'The document has unintended horizontal overflow.',
          viewport,
          element: describeElement(document.documentElement),
          bounds: toBounds(document.documentElement.getBoundingClientRect()),
          axis: 'x',
          overflowPx: round(documentWidth - viewport.width),
        });
      }

      const interactiveSelector = [
        'a[href]',
        'button',
        'input:not([type="hidden"])',
        'select',
        'textarea',
        'summary',
        '[contenteditable="true"]',
        '[role="button"]',
        '[role="link"]',
        '[role="checkbox"]',
        '[role="radio"]',
        '[role="switch"]',
        '[role="tab"]',
        '[role="menuitem"]',
        '[role="option"]',
        '[tabindex]:not([tabindex="-1"])',
      ].join(',');

      const interactiveElements = Array.from(document.querySelectorAll(interactiveSelector))
        .filter((element) => isVisibleElement(element))
        .map((element) => ({
          element,
          overlay: overlayContext(element),
          bounds: element.getBoundingClientRect(),
        }));

      for (let index = 0; index < interactiveElements.length; index += 1) {
        const first = interactiveElements[index];
        if (!first) {
          continue;
        }

        for (let otherIndex = index + 1; otherIndex < interactiveElements.length; otherIndex += 1) {
          const second = interactiveElements[otherIndex];
          if (!second) {
            continue;
          }

          if (first.overlay !== second.overlay) {
            continue;
          }

          if (sharesAncestry(first.element, second.element)) {
            continue;
          }

          const area = overlapArea(first.bounds, second.bounds);
          if (area <= tolerance) {
            continue;
          }

          findings.push({
            category: 'interactive-overlap',
            reason: `Interactive elements overlap by ${round(area)}px².`,
            message: 'Visible interactive elements overlap.',
            viewport,
            element: describeElement(first.element),
            relatedElements: [describeElement(second.element)],
            bounds: toBounds(first.bounds),
            overlapArea: round(area),
          });
        }
      }

      for (const element of visibleElements) {
        const rect = element.getBoundingClientRect();
        const leftOverflow = Math.max(0, -rect.left);
        const rightOverflow = Math.max(0, rect.right - viewport.width);

        if (leftOverflow <= tolerance && rightOverflow <= tolerance) {
          continue;
        }

        const overflowPx = Math.max(leftOverflow, rightOverflow);
        findings.push({
          category: 'element-out-of-viewport',
          reason: `Element is ${round(overflowPx)}px outside the horizontal viewport bounds.`,
          message: 'Visible element extends outside the horizontal viewport.',
          viewport,
          element: describeElement(element),
          bounds: toBounds(rect),
          axis: 'x',
          overflowPx: round(overflowPx),
        });
      }

      const clippingContainers = new Set<Element>();

      for (const element of visibleElements) {
        if (!hasTextContent(element)) {
          continue;
        }

        const clippingContainer = findClippingContainer(element);
        if (clippingContainer) {
          clippingContainers.add(clippingContainer);
        }
      }

      for (const clippingContainer of Array.from(clippingContainers)) {
        if (!isVisibleElement(clippingContainer)) {
          continue;
        }

        if (clippingContainer.hasAttribute('data-scroll-region')) {
          continue;
        }

        if (isNamedEllipsis(clippingContainer)) {
          continue;
        }

        const matchedException = clippingExceptions.find((entry) =>
          clippingContainer.matches(entry.selector),
        );
        if (matchedException) {
          exceptionCounts.set(
            matchedException.selector,
            (exceptionCounts.get(matchedException.selector) ?? 0) + 1,
          );
          continue;
        }

        const style = window.getComputedStyle(clippingContainer);
        const htmlElement = clippingContainer as HTMLElement;
        const horizontalOverflow =
          (style.overflowX === 'hidden' || style.overflowX === 'clip') &&
          htmlElement.scrollWidth > htmlElement.clientWidth + tolerance;
        const verticalOverflow =
          (style.overflowY === 'hidden' || style.overflowY === 'clip') &&
          htmlElement.scrollHeight > htmlElement.clientHeight + tolerance;

        const axis: 'x' | 'y' =
          horizontalOverflow && horizontalOverflow >= verticalOverflow ? 'x' : 'y';
        const overflowPx =
          axis === 'x'
            ? htmlElement.scrollWidth - htmlElement.clientWidth
            : htmlElement.scrollHeight - htmlElement.clientHeight;

        findings.push({
          category: 'clipping',
          reason: `Visible content is clipped by ${round(overflowPx)}px on the ${axis} axis.`,
          message: 'Visible text is clipped by an overflow container.',
          viewport,
          element: describeElement(clippingContainer),
          bounds: toBounds(clippingContainer.getBoundingClientRect()),
          axis,
          overflowPx: round(overflowPx),
        });
      }

      for (const group of inputOptions.alignmentGroups ?? []) {
        const elements = Array.from(document.querySelectorAll(group.selector)).filter((element) =>
          isVisibleElement(element),
        );

        if (elements.length === 0) {
          continue;
        }

        const groupTolerance = group.tolerancePx ?? tolerance;
        const referenceElement = group.referenceSelector
          ? Array.from(document.querySelectorAll(group.referenceSelector)).find((element) =>
              isVisibleElement(element),
            )
          : elements[0];

        if (!referenceElement) {
          continue;
        }

        const referenceValue = alignmentValue(referenceElement.getBoundingClientRect(), group.edge);

        for (const element of elements) {
          if (element === referenceElement) {
            continue;
          }

          const value = alignmentValue(element.getBoundingClientRect(), group.edge);
          const delta = value - referenceValue;

          if (Math.abs(delta) <= groupTolerance + 0.01) {
            continue;
          }

          findings.push({
            category: 'alignment',
            reason: `Alignment group "${group.name}" is off by ${round(delta)}px on ${group.edge}.`,
            message: `Elements in alignment group "${group.name}" differ by more than ${round(
              groupTolerance,
            )}px.`,
            viewport,
            element: describeElement(element),
            relatedElements: [describeElement(referenceElement)],
            bounds: toBounds(element.getBoundingClientRect()),
            axis: alignmentAxis(group.edge),
            deltaPx: round(delta),
            group: group.name,
          });
        }
      }

      const categoryOrder: GeometryFindingCategory[] = [
        'interactive-overlap',
        'document-horizontal-overflow',
        'element-out-of-viewport',
        'clipping',
        'alignment',
      ];

      findings.sort((first, second) => {
        const categoryDelta =
          categoryOrder.indexOf(first.category) - categoryOrder.indexOf(second.category);

        if (categoryDelta !== 0) {
          return categoryDelta;
        }

        const firstSelector = first.element?.selector ?? '';
        const secondSelector = second.element?.selector ?? '';
        const selectorDelta = compareText(firstSelector, secondSelector);

        if (selectorDelta !== 0) {
          return selectorDelta;
        }

        return compareText(first.reason, second.reason);
      });

      return {
        viewport,
        findings,
        exceptions: clippingExceptions
          .filter((entry) => exceptionCounts.has(entry.selector))
          .map((entry) => ({
            selector: entry.selector,
            reason: entry.reason,
            count: exceptionCounts.get(entry.selector) ?? 0,
          })),
      };
    },
    { ...options, clippingExceptions: options.clippingExceptions ?? DEFAULT_CLIPPING_EXCEPTIONS },
  );
}
