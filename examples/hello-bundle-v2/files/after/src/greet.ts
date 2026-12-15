export const greet = (name?: string): string =>
  `Hello, ${name || 'world'}`;

export const main = (argv: readonly string[]): void => {
  const index = argv.indexOf('--name');
  const name = index === -1 ? undefined : argv[index + 1];
  console.log(greet(name));
};
