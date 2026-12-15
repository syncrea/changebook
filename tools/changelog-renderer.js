// The changelog renderer of Nx release (`release.changelog.workspaceChangelog.renderer` in nx.json), copied from
// origami: Nx's default renderer with the heading `## v<version> — <YYYY-MM-DD>` and no authors, so every entry of
// `CHANGELOG.md` is written for people and `scripts/changelog-section.mjs` can cut a version's section out of it
// for the GitHub release.
import nxRenderer from 'nx/release/changelog-renderer';

/** Nx ships the renderer as CommonJS with a default export. */
const DefaultChangelogRenderer = nxRenderer.default ?? nxRenderer;

export default class ChangelogRenderer extends DefaultChangelogRenderer {
  /** `## v0.4.0 — 2026-12-15`: the version and the day of the release. */
  renderVersionTitle() {
    const version = String(this.changelogEntryVersion).replace(/^v/, '');
    const date = new Date().toISOString().slice(0, 10);
    return `## v${version} — ${date}`;
  }

  /** No authors and no thanks: the entries say what people get. */
  shouldRenderAuthors() {
    return false;
  }
}
