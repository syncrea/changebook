import { renderMarkdown } from '../render-markdown';
import { markNormative } from './normative';

const render = (text: string): HTMLElement => {
  const host = document.createElement('div');
  host.innerHTML = renderMarkdown(text);
  markNormative(host);
  return host;
};

describe('the normative words of a requirement', () => {
  it('sets SHALL, MUST and SHOULD (with NOT) strong, not inside code', () => {
    const host = render('It SHALL NOT fail, `SHALL` stays code.');
    expect(
      [...host.querySelectorAll('strong')].map((s) => s.textContent),
    ).toEqual(['SHALL NOT']);
  });

  it('leaves the words of a reference chip alone', () => {
    const host = render('It MUST call [the MUST case](spec:greeting#greets)');
    expect(
      [...host.querySelectorAll('strong')].map((s) => s.textContent),
    ).toEqual(['MUST']);
    expect(host.querySelector('a[data-ref]')?.textContent).toContain(
      'the MUST case',
    );
  });
});
