import { cloneElement, createElement, Fragment, isValidElement, useSyncExternalStore } from 'react';
import { formatParam, getMessage, getT, subscribe } from './core.js';
import { parseRich } from './rich.js';

/** Tags that render as plain HTML elements without being passed in `components`. */
const PLAIN = new Set(['strong', 'em', 'code', 'kbd']);

/**
 * A message with inline elements: <Trans k="auth.agree" values={{ name }} components={{ terms: <Link to="/terms" /> }} />
 * for "I agree to the <terms>Terms of use</terms>, {name}". Values may be React nodes. No HTML is ever parsed
 * or injected: tags are looked up in `components` (or PLAIN).
 */
export function Trans({ k, values = {}, components = {} }) {
  useSyncExternalStore(subscribe, getT, getT);
  const render = (nodes) =>
    nodes.map((node, index) => {
      if (typeof node === 'string') return node;
      if (node.value) {
        if (!(node.value in values)) return `{${node.value}}`;
        const value = values[node.value];
        return <Fragment key={index}>{isValidElement(value) || Array.isArray(value) ? value : formatParam(value)}</Fragment>;
      }
      const children = render(node.children);
      const component = components[node.tag];
      if (component) return cloneElement(component, { key: index }, ...children);
      return PLAIN.has(node.tag) ? createElement(node.tag, { key: index }, ...children) : <Fragment key={index}>{children}</Fragment>;
    });
  return <>{render(parseRich(getMessage(k, values)))}</>;
}
