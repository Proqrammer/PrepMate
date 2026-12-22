import { memo } from 'react';
import ReactMarkdown from 'react-markdown';
import remarkGfm from 'remark-gfm';
import { cx } from '@/utils/cx';
import styles from './Markdown.module.scss';

const REMARK_PLUGINS = [remarkGfm];
// Generated Markdown must not load remote images (tracking pixels, privacy leaks of the reader).
const DISALLOWED_ELEMENTS = ['img'];

// Labels the generator adds (in the subject language) before content that is not in the
// student's materials, e.g. "**Additional explanation (not in your materials):**".
const NOT_IN_MATERIALS_RE =
  /(materials|material|materyal|materiallar|medžiag|материал|матеріал|matériaux|materiales|materiał|unterlagen|المواد|सामग्री|材料)/i;

function textOf(node) {
  if (!node) return '';
  if (node.type === 'text') return node.value;
  return (node.children ?? []).map(textOf).join('');
}

function startsWithMaterialsLabel(node) {
  const first = node?.children?.find((child) => !(child.type === 'text' && !child.value.trim()));
  if (!first || first.type !== 'element' || first.tagName !== 'strong') return false;
  const label = textOf(first).trim();
  return label.endsWith(':') && NOT_IN_MATERIALS_RE.test(label);
}

const COMPONENTS = {
  p: ({ node, ...props }) =>
    startsWithMaterialsLabel(node) ? <p {...props} className={styles.outsideNote} /> : <p {...props} />,
  a: ({ node: _node, ...props }) => <a {...props} target="_blank" rel="noopener noreferrer" />,
  table: ({ node: _node, ...props }) => (
    <div className={styles.tableWrap}>
      <table {...props} />
    </div>
  ),
};

/**
 * Renders generated Markdown safely (raw HTML is not rendered).
 * `rehypePlugins` (optional) transform the rendered tree, e.g. highlights (notes editing).
 */
export const Markdown = memo(function Markdown({ children, className, size = 'md', rehypePlugins, ...rest }) {
  if (!children) return null;
  return (
    <div className={cx(styles.prose, styles[size], className)} {...rest}>
      <ReactMarkdown
        remarkPlugins={REMARK_PLUGINS}
        rehypePlugins={rehypePlugins}
        components={COMPONENTS}
        disallowedElements={DISALLOWED_ELEMENTS}
        unwrapDisallowed
      >
        {children}
      </ReactMarkdown>
    </div>
  );
});
