/**
 * Splits a message with `<tag>…</tag>` and `{placeholder}` into a tree (pure, used by <Trans>):
 * [ 'text', { value: 'name' }, { tag: 'link', children: […] } ]. Tags never carry attributes and are only
 * names for components given in code, so a translation can never inject markup.
 */
const TOKEN = /<(\/?)([a-zA-Z]\w*)>|\{(\w+)\}/g;

export function parseRich(message) {
  const root = [];
  const stack = [{ tag: null, children: root }];
  let last = 0;
  const top = () => stack[stack.length - 1];
  for (const match of message.matchAll(TOKEN)) {
    if (match.index > last) top().children.push(message.slice(last, match.index));
    last = match.index + match[0].length;
    const [, closing, tag, value] = match;
    if (value) top().children.push({ value });
    else if (!closing) {
      const node = { tag, children: [] };
      top().children.push(node);
      stack.push(node);
    } else if (stack.length > 1 && top().tag === tag) stack.pop();
    else throw new Error(`Unexpected </${tag}> in message: ${message}`);
  }
  if (last < message.length) top().children.push(message.slice(last));
  if (stack.length > 1) throw new Error(`Unclosed <${top().tag}> in message: ${message}`);
  return root;
}
