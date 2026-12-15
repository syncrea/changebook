import { pickOfSelection, rangeOfQuote } from './dom';

describe('selections in targets', () => {
  const page = (): HTMLElement => {
    document.body.innerHTML = `
      <p data-cb-target="walk:first/1">An empty name <code>falls back</code> to <b>world</b> too.<button data-cb-ui="pin">1</button></p>
      <p data-cb-target="walk:first/2">The second paragraph.</p>`;
    return document.body;
  };
  const select = (
    start: Node,
    startOffset: number,
    end: Node,
    endOffset: number,
  ): Selection => {
    const range = document.createRange();
    range.setStart(start, startOffset);
    range.setEnd(end, endOffset);
    const selection = document.getSelection() as Selection;
    selection.removeAllRanges();
    selection.addRange(range);
    return selection;
  };

  it('turns a selection inside one target into a quote with the text around it, without the pin', () => {
    const body = page();
    const [first] = body.querySelectorAll('p');
    const code = first?.querySelector('code')?.firstChild as Text;
    const bold = first?.querySelector('b')?.firstChild as Text;
    const pick = pickOfSelection(select(code, 0, bold, 5));
    expect(pick.kind).toBe('quote');
    if (pick.kind !== 'quote') return;
    expect(pick.quote).toEqual({
      exact: 'falls back to world',
      prefix: 'An empty name ',
      suffix: ' too.',
    });
    expect(rangeOfQuote(pick.element, pick.quote)?.toString()).toBe(
      'falls back to world',
    );
  });

  it('opens nothing for a selection across two targets', () => {
    const body = page();
    const [first, second] = body.querySelectorAll('p');
    const pick = pickOfSelection(
      select(first?.firstChild as Text, 3, second?.firstChild as Text, 4),
    );
    expect(pick.kind).toBe('across');
  });

  it('quotes a selection across two items of one list on the list (the spec scenario "Across two items of one list")', () => {
    document.body.innerHTML = `
      <div data-cb-target="walk:first/2"><ul>
        <li data-cb-target="walk:first/2~1">One item</li>
        <li data-cb-target="walk:first/2~2">Two items</li>
      </ul></div>`;
    const [one, two] = document.querySelectorAll('li');
    const pick = pickOfSelection(
      select(one?.firstChild as Text, 4, two?.firstChild as Text, 3),
    );
    expect(pick.kind).toBe('quote');
    if (pick.kind !== 'quote') return;
    expect(pick.element.getAttribute('data-cb-target')).toBe('walk:first/2');
    expect(pick.quote.exact).toMatch(/^item\s+Two$/);
  });
});
