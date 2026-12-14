/** The words on the screen: one line per Text, so a test reads what a parent reads. */
import type ReactTestRenderer from 'react-test-renderer';

type Node = ReturnType<ReactTestRenderer.ReactTestRenderer['toJSON']> | string;

function words(node: Node | Node[]): string {
  if (node === null) {
    return '';
  }
  if (typeof node === 'string') {
    return node;
  }
  if (Array.isArray(node)) {
    return node.map(words).join('\n');
  }
  const children = (node.children ?? []) as Node[];
  const oneLine = children.every(c => typeof c === 'string');
  return children.map(words).join(oneLine ? '' : '\n');
}

export const screenText = (tree: ReactTestRenderer.ReactTestRenderer) =>
  words(tree.toJSON());
