import { ROW_FIXTURE } from '../testing/rows-fixture.js';
import { tableRows, taskRows, type TableRow } from './rows.js';

const shown = (rows: readonly TableRow[]) =>
  rows.map(({ name, text }) => ({ name, text }));

describe('tableRows (add-rows-and-diagram-parts D2)', () => {
  it.each(ROW_FIXTURE)(
    '$name',
    ({ markdown, tasks, rows, taskRows: under }) => {
      const found = tableRows(markdown, { tasks });
      expect(shown(found)).toEqual(rows);
      expect(found.map((row) => row.n)).toEqual(rows.map((_, i) => i + 1));
      if (under !== undefined)
        expect(
          Object.fromEntries(
            taskRows(markdown).map((task) => [task.number, shown(task.rows)]),
          ),
        ).toEqual(under);
    },
  );

  it('knows the line of every row', () => {
    for (const { markdown, tasks } of ROW_FIXTURE) {
      const lines = markdown.split('\n');
      const all = [
        ...tableRows(markdown, { tasks }),
        ...(tasks ? taskRows(markdown).flatMap((task) => task.rows) : []),
      ];
      for (const row of all)
        expect(lines[row.line - 1]).toContain(
          (row.text.split('\t')[1] || row.name).split(' ')[0],
        );
    }
  });

  it('counts lines from the line it is given', () => {
    expect(
      tableRows('| a |\n| --- |\n| x |\n', { line: 10 }).map((r) => r.line),
    ).toEqual([12]);
  });
});
