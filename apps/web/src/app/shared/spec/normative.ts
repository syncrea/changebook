const NORMATIVE = /\b(?:SHALL|MUST|SHOULD)(?: NOT)?\b/g;

/** The classes of a normative word: strong ink, as requirements read in the approved example. */
const STRONG = 'font-semibold text-ink';

/**
 * Sets the normative words (SHALL, MUST, SHOULD, with NOT) of rendered requirement text in strong ink, outside
 * code, links and text already strong. Works on the DOM after rendering, so it adds no markup to sanitize.
 */
export const markNormative = (root: Element): void => {
  const doc = root.ownerDocument;
  const walker = doc.createTreeWalker(root, NodeFilter.SHOW_TEXT);
  const nodes: Text[] = [];
  for (let node = walker.nextNode(); node !== null; node = walker.nextNode())
    if (node.parentElement?.closest('code, a, strong') == null)
      nodes.push(node as Text);
  for (const node of nodes) {
    const text = node.data;
    const matches = [...text.matchAll(NORMATIVE)];
    if (matches.length === 0) continue;
    const parts: Node[] = [];
    let last = 0;
    for (const match of matches) {
      parts.push(doc.createTextNode(text.slice(last, match.index)));
      const strong = doc.createElement('strong');
      strong.className = STRONG;
      strong.textContent = match[0];
      parts.push(strong);
      last = match.index + match[0].length;
    }
    parts.push(doc.createTextNode(text.slice(last)));
    node.replaceWith(...parts);
  }
};
