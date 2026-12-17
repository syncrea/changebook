import { Dialog, DIALOG_DATA, DialogRef } from '@angular/cdk/dialog';
import { Component, inject, type Injector } from '@angular/core';
import { DomSanitizer } from '@angular/platform-browser';

import changelog from '../../../../../CHANGELOG.md';
import { ButtonDirective } from './button.directive';
import { openDialog } from './dialog';
import { DialogFrameComponent } from './dialog-frame.component';
import { renderMarkdown, trustHtml } from './render-markdown';

/**
 * The changelog (`CHANGELOG.md`, built into this web), opened from the version in the app bar: the newest release
 * first. The version running is named at the top; a local build between releases runs the last release's version.
 */
@Component({
  selector: 'app-changelog-dialog',
  imports: [ButtonDirective, DialogFrameComponent],
  template: `
    <app-dialog-frame title="Changelog" [width]="680">
      <p class="m-0 mb-4 text-note text-mist">
        This changebook runs
        <span class="font-mono text-charcoal">v{{ version }}</span
        >.
      </p>
      <div
        class="-mx-6 max-h-[min(64vh,720px)] overflow-auto border-y border-seam px-6 py-2 max-phone:-mx-5 max-phone:px-5"
        tabindex="0"
        aria-label="Changes by release"
        [innerHTML]="html"
      ></div>
      <div dialogActions class="contents">
        <button type="button" appButton (click)="ref.close()">Close</button>
      </div>
    </app-dialog-frame>
  `,
})
export class ChangelogDialogComponent {
  readonly ref = inject(DialogRef);
  readonly version = inject<string>(DIALOG_DATA);
  readonly html = trustHtml(
    inject(DomSanitizer),
    renderMarkdown(underTitle(changelog)),
  );
}

/** The changelog's headings one level down, under the dialog's title (`## v0.5.1` an `h3`, its sections `h4`). */
export const underTitle = (markdown: string): string =>
  markdown.replace(/^(#{1,5}) /gm, '#$1 ');

/**
 * Opens the changelog over the page, unless it is open already. The app bar loads this file on the first click, so
 * the dialog and the changelog stay out of the first page's bundle.
 */
export const openChangelogDialog = (
  injector: Injector,
  version: string,
): void => {
  const dialog = injector.get(Dialog);
  if (
    dialog.openDialogs.some(
      (d) => d.componentInstance instanceof ChangelogDialogComponent,
    )
  )
    return;
  openDialog<void, string, ChangelogDialogComponent>(
    dialog,
    ChangelogDialogComponent,
    version,
  );
};
