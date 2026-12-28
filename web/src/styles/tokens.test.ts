import tokensJson from '../../../tasarim-sistemi/tokens.json?raw';
import { describe, expect, it } from 'vitest';

type Token = { name: string; value: string };
type TypeStyle = { name: string; fontSize: string; fontWeight: number };
type Tokens = Record<string, { tokens: Token[] }> & {
  web: { type: TypeStyle[]; density: Token[] };
};

const tokens = JSON.parse(tokensJson) as Tokens;

const find = (group: string, name: string): string => {
  const token = tokens[group]?.tokens.find((t) => t.name === name);
  if (!token) throw new Error(`token ${name} missing in group ${group}`);
  return token.value;
};
const px = (group: string, name: string): number => Number.parseFloat(find(group, name));

describe('structural tokens', () => {
  it('bp-sidebar is sidebar-ideal plus content-min', () => {
    expect(px('layout', 'bp-sidebar')).toBe(
      px('layout', 'sidebar-ideal') + px('layout', 'content-min'),
    );
  });

  it('bp-inspector adds inspector-ideal to bp-sidebar', () => {
    expect(px('layout', 'bp-inspector')).toBe(
      px('layout', 'sidebar-ideal') + px('layout', 'content-min') + px('layout', 'inspector-ideal'),
    );
  });

  it('z values increase strictly in the listed order', () => {
    const order = [
      'z-base',
      'z-sticky',
      'z-sidebar-overlay',
      'z-popover',
      'z-sheet',
      'z-dialog',
      'z-toast',
      'z-skip-link',
    ];
    const values = order.map((name) => Number(find('z', name)));
    for (let i = 1; i < values.length; i += 1) {
      expect(values[i]).toBeGreaterThan(values[i - 1] ?? Infinity);
    }
  });
});

describe('web type and density scale', () => {
  const style = (name: string): TypeStyle => {
    const found = tokens.web.type.find((item) => item.name === name);
    if (!found) throw new Error(`web type style ${name} missing`);
    return found;
  };
  const size = (name: string) => Number.parseFloat(style(name).fontSize);

  it('steps down from title 1 to footnote', () => {
    expect(size('w-title-1')).toBeGreaterThan(size('w-title-2'));
    expect(size('w-title-2')).toBeGreaterThan(size('w-title-3'));
    expect(size('w-title-3')).toBeGreaterThan(size('w-headline'));
    expect(size('w-body')).toBeGreaterThan(size('w-footnote'));
  });

  it('separates h1 from h2 by size and by weight', () => {
    expect(size('w-title-1') / size('w-title-2')).toBeGreaterThanOrEqual(1.25);
    expect(style('w-title-1').fontWeight).toBeGreaterThan(style('w-title-2').fontWeight);
  });
});
