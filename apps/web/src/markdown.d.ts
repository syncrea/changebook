/** A Markdown file imported as its text (the build's `loader` option: `.md` as text), such as the changelog. */
declare module '*.md' {
  const text: string;
  export default text;
}
