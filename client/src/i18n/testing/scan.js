/** Test helpers: parse the client sources and find user-facing text and translation keys (R3-D). */
import { readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { parse } from 'espree';

export const SRC = fileURLToPath(new URL('../../', import.meta.url));

export const sourceFiles = () =>
  readdirSync(SRC, { recursive: true })
    .map((file) => file.split(path.sep).join('/'))
    .filter((file) => /\.jsx?$/.test(file) && !/\.test\.js$/.test(file) && !file.startsWith('i18n/'))
    .sort();

export const parseFile = (file) => {
  const code = readFileSync(path.join(SRC, file), 'utf8');
  return { code, ast: parse(code, { ecmaVersion: 'latest', sourceType: 'module', ecmaFeatures: { jsx: true }, loc: true, range: true }) };
};

/** Depth-first walk; `visit(node, parents)` may return false to skip the children. */
export function walk(node, visit, parents = []) {
  if (!node || typeof node.type !== 'string') return;
  if (visit(node, parents) === false) return;
  for (const [key, value] of Object.entries(node)) {
    if (key === 'loc' || key === 'range') continue;
    for (const child of Array.isArray(value) ? value : [value]) if (child && typeof child.type === 'string') walk(child, visit, [...parents, node]);
  }
}

const hasWords = (text) => /\p{L}{2}/u.test(text);
/** Attributes and props whose text a person sees or hears. */
const TEXT_PROPS = new Set([
  'alt', 'title', 'label', 'placeholder', 'hint', 'description', 'message', 'legend', 'subtitle', 'suffix', 'summary', 'caption', 'text', 'heading',
  'confirmLabel', 'cancelLabel', 'exitLabel', 'valueText', 'valueLabel', 'partLabel', 'aria-label', 'aria-description', 'aria-roledescription', 'aria-valuetext',
]);
const TOAST = new Set(['success', 'error', 'info', 'warning']);
/** Calls whose string arguments are shown: setError('…'), useDocumentTitle('…'), showLocalNotification('…'). */
const TEXT_CALLS = /^(useDocumentTitle|showLocalNotification|getErrorMessage|set\w*(Error|Message|Announcement))$/;
const LOOKS_LIKE_A_KEY = /^[a-z][A-Za-z]*(\.\w+)+$/;

/** Hard-coded text of one file: [{ line, text }]. */
export function hardCodedText(file) {
  const { ast } = parseFile(file);
  const found = [];
  const add = (node, text) => {
    const clean = text.replace(/\s+/g, ' ').trim();
    if (hasWords(clean) && !LOOKS_LIKE_A_KEY.test(clean)) found.push({ line: node.loc.start.line, text: clean });
  };
  const literals = (node, report) =>
    walk(node, (child, parents) => {
      // The value of a comparison, a lookup key or a nested call is not shown.
      if (['CallExpression', 'MemberExpression', 'BinaryExpression', 'JSXElement', 'JSXFragment', 'ArrowFunctionExpression', 'FunctionExpression'].includes(child.type)) {
        if (child.type !== 'BinaryExpression' || child.operator !== '+') return false;
      }
      if (child.type === 'ConditionalExpression') {
        literals(child.consequent, report);
        literals(child.alternate, report);
        return false;
      }
      if (child.type === 'Literal' && typeof child.value === 'string' && !(parents.at(-1)?.type === 'Property' && parents.at(-1).key === child)) report(child, child.value);
      if (child.type === 'TemplateLiteral') child.quasis.forEach((quasi) => report(quasi, quasi.value.cooked));
      return undefined;
    });

  walk(ast, (node, parents) => {
    const parent = parents.at(-1);
    if (node.type === 'ImportDeclaration') return false;
    if (node.type === 'JSXText') add(node, node.value);
    if (node.type === 'JSXExpressionContainer' && /^JSX(Element|Fragment)$/.test(parent?.type)) literals(node.expression, add);
    if (node.type === 'JSXAttribute' && TEXT_PROPS.has(node.name.name) && node.value) {
      if (node.value.type === 'Literal') add(node, String(node.value.value));
      else literals(node.value.expression, add);
    }
    if (node.type === 'Property' && !node.computed && TEXT_PROPS.has(node.key.name ?? node.key.value)) literals(node.value, add);
    if (node.type === 'CallExpression') {
      const { callee } = node;
      const shown = callee.type === 'Identifier' ? TEXT_CALLS.test(callee.name) : callee.object?.name === 'toast' && TOAST.has(callee.property?.name);
      if (shown) node.arguments.forEach((argument) => argument.type !== 'ObjectExpression' && literals(argument, add));
    }
    return undefined;
  });
  return found;
}

/** Keys used in the sources: exact ones, and the fixed start of keys built with a template literal. */
export function usedKeys() {
  const exact = new Map();
  const prefixes = new Map();
  for (const file of [...sourceFiles(), 'i18n/serverText.js', 'i18n/serverRules.js', 'i18n/index.js']) {
    walk(parseFile(file).ast, (node, parents) => {
      if (node.type === 'Literal' && typeof node.value === 'string' && /^[a-z]\w*(\.\w+)+$/i.test(node.value)) exact.set(node.value, file);
      const inT = parents.at(-1)?.type === 'CallExpression' && ['t', 'hasMessage'].includes(parents.at(-1).callee.name);
      if (node.type === 'TemplateLiteral' && inT && node.quasis.length > 1) prefixes.set(node.quasis[0].value.cooked, file);
      return undefined;
    });
  }
  return { exact, prefixes };
}
