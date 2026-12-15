import { Component, computed, input } from '@angular/core';
import {
  formatReference,
  type FileParts,
  type VersionIndex,
} from '@changebook/format';
import type { Thread } from '@changebook/format/contract';

import { dockLinesOf } from './lines';

/**
 * Stand-ins for the parts other builders render, carrying only the comment-target convention (apps/web/README.md
 * "Comment targets and docking"): walkthrough steps and blocks, a diagram with one node, the lines of the first
 * file's diff with a pin slot and dock slots, and a requirement. For the comment layer's specs.
 */
@Component({
  selector: 'app-comment-fixture',
  template: `
    <article class="sheet px-sheet py-10">
      @for (step of steps(); track step.slug) {
        <h2 [attr.data-cb-target]="'walk:' + step.slug">
          {{ step.heading || 'Intro' }}
        </h2>
        @for (block of step.blocks; track block.n) {
          @if (block.diagram; as diagram) {
            <figure [attr.data-cb-target]="'walk:' + step.slug + '/' + block.n">
              <svg width="300" height="60" aria-label="diagram">
                @for (node of diagram.nodes; track node.id; let i = $index) {
                  <g
                    [attr.data-cb-target]="
                      'walk:' + step.slug + '/' + block.n + '/' + node.id
                    "
                  >
                    <rect [attr.x]="i * 100" y="10" width="90" height="40" />
                    <text [attr.x]="i * 100 + 4" y="34">{{ node.label }}</text>
                  </g>
                }
              </svg>
            </figure>
          } @else {
            <p [attr.data-cb-target]="'walk:' + step.slug + '/' + block.n">
              {{ block.text }} <a href="/elsewhere" data-ref="link">a link</a>
            </p>
          }
        }
      }
    </article>
    <section class="sheet">
      <table>
        <tbody>
          @for (line of lines(); track line.ref) {
            <tr [attr.data-cb-target]="line.ref">
              <td>{{ line.n }}</td>
              <td><span data-cb-pin></span>{{ line.text }}</td>
            </tr>
            @if (line.docked) {
              <tr>
                <td colspan="2"><div [attr.data-cb-dock]="line.ref"></div></td>
              </tr>
            }
          }
        </tbody>
      </table>
    </section>
    <section class="sheet">
      <div data-cb-target="spec:greeting#greet-by-name">Greet by name</div>
    </section>
  `,
})
export class CommentFixtureComponent {
  readonly index = input.required<VersionIndex>();
  /** The parts of the version's files: the first file's diff gives the lines. */
  readonly parts = input.required<FileParts>();
  readonly threads = input<readonly Thread[]>([]);

  readonly steps = computed(() => this.index().walkthrough?.steps ?? []);
  readonly lines = computed(() => {
    const path = this.index().files[0]?.path;
    const file = path === undefined ? undefined : this.parts()(path)?.diff;
    if (file === undefined) return [];
    const docked = dockLinesOf(this.threads(), file.path);
    return file.hunks.flatMap((hunk) =>
      hunk.lines.map((line) => {
        const side = line.kind === 'del' ? 'old' : 'new';
        const n = (side === 'old' ? line.oldLine : line.newLine) ?? 0;
        const ref = formatReference({
          kind: 'patch',
          path: file.path,
          lines: { side, first: n, last: n },
        });
        return { ref, n, text: line.text, docked: docked.has(ref) };
      }),
    );
  });
}
