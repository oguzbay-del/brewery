// Usage: node scripts/check-css.mjs
// A z-index or overflow exception applies to one declaration: put /* allowed: reason */ immediately
// before it, inside it, or after its semicolon on the same line.
import { readdirSync, readFileSync } from 'node:fs';
import { dirname, relative, resolve, sep } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const webRoot = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const tokensPath = resolve(webRoot, '../tasarim-sistemi/tokens.json');
const tokens = JSON.parse(readFileSync(tokensPath, 'utf8'));
if (!Array.isArray(tokens.z?.tokens)) {
  throw new TypeError(`${tokensPath}: expected z.tokens to be an array`);
}
const zTokens = new Set(
  tokens.z.tokens.map((token) => {
    if (typeof token?.name !== 'string' || !token.name.startsWith('z-')) {
      throw new TypeError(`${tokensPath}: z.tokens contains an invalid token name`);
    }
    return `--${token.name}`;
  }),
);
const colorNames = new Set(
  `aliceblue antiquewhite aqua aquamarine azure beige bisque black blanchedalmond blue blueviolet
  brown burlywood cadetblue chartreuse chocolate coral cornflowerblue cornsilk crimson cyan darkblue
  darkcyan darkgoldenrod darkgray darkgreen darkgrey darkkhaki darkmagenta darkolivegreen darkorange
  darkorchid darkred darksalmon darkseagreen darkslateblue darkslategray darkslategrey darkturquoise
  darkviolet deeppink deepskyblue dimgray dimgrey dodgerblue firebrick floralwhite forestgreen fuchsia
  gainsboro ghostwhite gold goldenrod gray green greenyellow grey honeydew hotpink indianred indigo ivory
  khaki lavender lavenderblush lawngreen lemonchiffon lightblue lightcoral lightcyan lightgoldenrodyellow
  lightgray lightgreen lightgrey lightpink lightsalmon lightseagreen lightskyblue lightslategray
  lightslategrey lightsteelblue lightyellow lime limegreen linen magenta maroon mediumaquamarine
  mediumblue mediumorchid mediumpurple mediumseagreen mediumslateblue mediumspringgreen mediumturquoise
  mediumvioletred midnightblue mintcream mistyrose moccasin navajowhite navy oldlace olive olivedrab
  orange orangered orchid palegoldenrod palegreen paleturquoise palevioletred papayawhip peachpuff peru
  pink plum powderblue purple rebeccapurple red rosybrown royalblue saddlebrown salmon sandybrown
  seagreen seashell sienna silver skyblue slateblue slategray slategrey snow springgreen steelblue tan
  teal thistle tomato transparent turquoise violet wheat white whitesmoke yellow yellowgreen`
    .split(/\s+/)
    .filter(Boolean),
);
const colorFunctions = /^(?:rgba?|hsla?|hwb|lab|lch|oklab|oklch|color|device-cmyk)$/i;
const colorProperty =
  /^(?:--[\w-]+|.*color$|background(?:-image)?$|border|outline|box-shadow$|text-shadow$|text-decoration|text-emphasis|column-rule|fill$|stroke$|filter$|caret$|accent|stop-color$|flood-color$|lighting-color$)/i;
const allowed = /^\/\*\s*allowed:\s*\S(?:[\s\S]*?\S)?\s*\*\/$/i;

function maskCss(css) {
  const chars = css.split('');
  const comments = [];
  const mask = (start, end) => {
    for (let j = start; j < end; j++) if (chars[j] !== '\n' && chars[j] !== '\r') chars[j] = ' ';
  };
  for (let i = 0; i < css.length; i++) {
    if (css[i] === '/' && css[i + 1] === '*') {
      const start = i;
      const close = css.indexOf('*/', i + 2);
      i = close === -1 ? css.length - 1 : close + 1;
      comments.push({ start, end: i + 1, text: css.slice(start, i + 1) });
      mask(start, i + 1);
    } else if (css[i] === '"' || css[i] === "'") {
      const start = i;
      const quote = css[i];
      for (i++; i < css.length; i++) {
        if (css[i] === '\\') i++;
        else if (css[i] === quote) break;
      }
      mask(start, Math.min(i + 1, css.length));
    } else if (css[i] === '\\') {
      i++;
    }
  }
  return { text: chars.join(''), comments };
}

function hasRawColor(value, property) {
  // URL contents are not CSS colors, including unquoted SVG fragments.
  value = value.replace(/\burl\(\s*(?:\\.|[^\\)])*\)/gi, ' ');
  if (/(?:^|[^\w-])#(?:[\da-f]{8}|[\da-f]{6}|[\da-f]{4}|[\da-f]{3})(?![\w-])/i.test(value))
    return true;
  for (const match of value.matchAll(/(?:^|[^\w-])([a-z][\w-]*)(\s*\()?/gi)) {
    const name = match[1].toLowerCase();
    if (match[2] && colorFunctions.test(name)) {
      const source = value.slice(match.index + match[0].length);
      if (!/^\s*from\s+var\(\s*--/i.test(source)) return true;
    }
    if (!match[2] && colorProperty.test(property) && colorNames.has(name)) return true;
  }
  return false;
}

export function scanCss(css, { colorOnly = false } = {}) {
  const { text, comments } = maskCss(css);
  const findings = [];
  let start = 0;
  let depth = 0;
  let previousDelimiter = -1;
  const check = (end, delimiter) => {
    const part = text.slice(start, end);
    const match = /^\s*([\w-]+)\s*:\s*([\s\S]*)$/.exec(part);
    if (!match) return;
    const property = match[1].toLowerCase();
    const propertyOffset = start + part.indexOf(match[1]);
    const value = match[2].trim();
    const preceding = comments.filter((c) => c.start >= start && c.end <= propertyOffset).at(-1);
    const precedingIsTrailing =
      preceding &&
      text[previousDelimiter] === ';' &&
      !/[\r\n]/.test(css.slice(previousDelimiter + 1, preceding.start));
    const before =
      preceding &&
      !precedingIsTrailing &&
      !text.slice(preceding.end, propertyOffset).trim() &&
      allowed.test(preceding.text);
    const inside = comments.some(
      (c) => c.start >= propertyOffset && c.end <= end && allowed.test(c.text),
    );
    const after =
      delimiter === ';' &&
      comments.some(
        (c) =>
          c.start >= end + 1 &&
          !/[\r\n]/.test(css.slice(end + 1, c.start)) &&
          !text.slice(end + 1, c.start).trim() &&
          allowed.test(c.text),
      );
    const line = css.slice(0, propertyOffset).split(/\r\n|\r|\n/).length;
    if (hasRawColor(value, property)) findings.push({ line, rule: 'raw color' });
    if (colorOnly || before || inside || after) return;
    if (property === 'z-index') {
      const match = /^var\(\s*(--z-[\w-]+)\s*\)\s*(?:!important\s*)?$/i.exec(value);
      if (!match || !zTokens.has(match[1])) findings.push({ line, rule: 'raw z-index' });
    }
    if (
      /^overflow(?:-[xy]|-inline|-block)?$/.test(property) &&
      /(?:^|[^\w-])hidden(?:$|[^\w-])/i.test(value)
    ) {
      findings.push({ line, rule: 'overflow: hidden' });
    }
  };
  for (let i = 0; i < text.length; i++) {
    const char = text[i];
    if (char === '\\') {
      i++;
    } else if (char === '(' || char === '[') {
      depth++;
    } else if (char === ')' || char === ']') {
      depth = Math.max(0, depth - 1);
    } else if (depth === 0 && (char === ';' || char === '{' || char === '}')) {
      if (char !== '{') check(i, char);
      start = i + 1;
      previousDelimiter = i;
    }
  }
  return findings;
}

export function scanTree(root = webRoot) {
  const src = resolve(root, 'src');
  const findings = [];
  function walk(dir, colorOnly = false) {
    for (const entry of readdirSync(dir, { withFileTypes: true }).sort((a, b) =>
      a.name.localeCompare(b.name),
    )) {
      const path = resolve(dir, entry.name);
      if (entry.isDirectory()) {
        walk(path, colorOnly || path === resolve(src, 'kit'));
      } else if (
        entry.isFile() &&
        entry.name.endsWith('.css') &&
        path !== resolve(src, 'styles/tokens.css')
      ) {
        for (const finding of scanCss(readFileSync(path, 'utf8'), { colorOnly })) {
          findings.push({ path: relative(root, path).split(sep).join('/'), ...finding });
        }
      }
    }
  }
  walk(src);
  return findings;
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  const findings = scanTree();
  for (const { path, line, rule } of findings) console.log(`web/${path}:${line}: ${rule}`);
  console.log(`${findings.length} CSS policy finding(s)`);
  if (findings.length) process.exitCode = 1;
}
