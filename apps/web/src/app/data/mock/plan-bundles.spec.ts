import { checkBundle, filesFromTexts, phaseOf } from '@changebook/format';

import { planVersionOf } from './mock-data';
import { planTexts, SHOUT_PLAN } from './plan-bundles';

describe("the mock's plans", () => {
  it.each([SHOUT_PLAN])(
    'makes $id a plan with a context file that checks without errors',
    (spec) => {
      const errors = checkBundle(filesFromTexts(planTexts(spec))).filter(
        (finding) => finding.severity === 'error',
      );
      expect(errors).toEqual([]);
      const { bundle, index } = planVersionOf(spec);
      expect(phaseOf(bundle)).toBe('plan');
      expect(index.context).toEqual(['src/greet.ts']);
    },
  );
});
