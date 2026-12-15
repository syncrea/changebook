import { Component, inject } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { parseReference } from '@changebook/format';

import { ChangeStore } from '../../data/change.store';
import { CommentModeStore } from '../../data/comment-mode.store';
import { provideMockApi } from '../../data/mock/mock-api';
import { planVersionOf } from '../../data/mock/mock-data';
import { SHOUT_PLAN } from '../../data/mock/plan-bundles';
import { ThreadsStore } from '../../data/threads.store';
import { VersionStore } from '../../data/version.store';
import { CommentLayerComponent } from '../comments/comment-layer.component';
import { CodePaneComponent } from './code-pane.component';

const PLAN = SHOUT_PLAN.id;

/** The pane's body for a `code:` reference, in the mock's plan `greet-shout`, with the comment layer. */
@Component({
  selector: 'app-host',
  imports: [CodePaneComponent, CommentLayerComponent],
  template: `
    @if (version.index(); as index) {
      <aside data-cb-composer-area>
        <app-code-pane
          [reference]="reference"
          [parsed]="parsed"
          [index]="index"
          [bundleId]="id"
          [version]="1"
          [threads]="threads.placed()"
        />
        <div data-cb-composer></div>
      </aside>
    }
    <app-comment-layer />
  `,
})
class HostComponent {
  readonly version = inject(VersionStore);
  readonly threads = inject(ThreadsStore);
  readonly id = PLAN;
  readonly reference = 'code:src/greet.ts#L4-L8';
  readonly parsed = (() => {
    const parsed = parseReference(this.reference);
    if (!parsed.ok) throw new Error('not a reference');
    return parsed.value;
  })();
}

describe('the code pane on a file the change does not touch', () => {
  afterEach(() => {
    document.body.innerHTML = '';
  });

  it('shows the whole file, marks the referenced lines and says it is unchanged', async () => {
    TestBed.configureTestingModule({ providers: [provideRouter([])] });
    const fixture = TestBed.createComponent(CodePaneComponent);
    const reference = 'code:src/greet.ts#L4-L8';
    const parsed = parseReference(reference);
    if (!parsed.ok) throw new Error('not a reference');
    fixture.componentRef.setInput('reference', reference);
    fixture.componentRef.setInput('parsed', parsed.value);
    fixture.componentRef.setInput('index', planVersionOf(SHOUT_PLAN).index);
    fixture.componentRef.setInput('bundleId', PLAN);
    fixture.componentRef.setInput('version', 1);
    fixture.componentRef.setInput('threads', []);
    await fixture.whenStable();
    const element = fixture.nativeElement as HTMLElement;
    expect(element.querySelector('app-file-facts')?.textContent).toContain(
      'Unchanged',
    );
    const rows = [...element.querySelectorAll('[data-cb-target]')].map((row) =>
      row.getAttribute('data-cb-target'),
    );
    expect(rows).toEqual(
      [1, 2, 3, 4, 5, 6, 7, 8].map((n) => `code:src/greet.ts#L${n}`),
    );
    const marked = [...element.querySelectorAll('[data-marked]')].map((row) =>
      row.getAttribute('data-cb-target'),
    );
    expect(marked).toEqual(
      [4, 5, 6, 7, 8].map((n) => `code:src/greet.ts#L${n}`),
    );
    // No line of an unchanged file reads as added or deleted.
    expect(element.querySelector('.bg-add, .bg-del')).toBeNull();
  });

  it('takes a comment on one of its lines as a code: range', async () => {
    TestBed.configureTestingModule({
      providers: [
        ChangeStore,
        VersionStore,
        ThreadsStore,
        CommentModeStore,
        provideRouter([{ path: '**', children: [] }]),
        ...provideMockApi({ signedIn: true }),
      ],
    });
    const fixture = TestBed.createComponent(HostComponent);
    document.body.append(fixture.nativeElement as HTMLElement);
    await TestBed.inject(ChangeStore).open(PLAN);
    await TestBed.inject(VersionStore).open(PLAN, 1);
    const threads = TestBed.inject(ThreadsStore);
    await threads.load(PLAN, 1);
    const settle = async (): Promise<void> => {
      await new Promise((resolve) => setTimeout(resolve));
      await fixture.whenStable();
    };
    await settle();
    TestBed.inject(CommentModeStore).set(true);
    await settle();
    const root = fixture.nativeElement as HTMLElement;
    root
      .querySelector('[data-cb-target="code:src/greet.ts#L5"]')
      ?.dispatchEvent(
        new MouseEvent('click', { bubbles: true, cancelable: true }),
      );
    await settle();
    const text = document.querySelector(
      'app-composer textarea',
    ) as HTMLTextAreaElement;
    text.value = 'Read the flags in one pass?';
    text.dispatchEvent(new Event('input'));
    text.dispatchEvent(
      new KeyboardEvent('keydown', {
        key: 'Enter',
        ctrlKey: true,
        bubbles: true,
      }),
    );
    await vi.waitFor(() => expect(threads.drafts()).toHaveLength(1));
    expect(threads.drafts()[0]?.anchor).toMatchObject({
      target: 'code:src/greet.ts#L5',
      snapshot: expect.stringContaining('argv.indexOf') as unknown,
    });
  });
});
