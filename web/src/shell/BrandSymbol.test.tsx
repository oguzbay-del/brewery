import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';

import { BrandSymbol } from './BrandSymbol';

describe('BrandSymbol', () => {
  it('hides the decorative svg from assistive technology', () => {
    const html = renderToStaticMarkup(<BrandSymbol />);

    expect(html).toContain('aria-hidden="true"');
    expect(html).toContain('focusable="false"');
  });

  it('renders the brand viewBox and four path elements', () => {
    const html = renderToStaticMarkup(<BrandSymbol />);

    expect(html).toContain('viewBox="0 0 130 160"');

    const paths = html.match(/<path\b/g) ?? [];
    expect(paths).toHaveLength(4);
  });
});
