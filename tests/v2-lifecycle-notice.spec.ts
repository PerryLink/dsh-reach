import { describe, expect, it } from 'vitest';
import { REACH_LIFECYCLE_DECISION_V2, getReachMigrationGuidance } from '../src/v2-lifecycle-notice.js';

describe('dsh-reach v2 lifecycle notice', () => {
  it('declares slimmed approval bridge paired with dsh-phone-inbox', () => {
    expect(REACH_LIFECYCLE_DECISION_V2.pairedCompanionPackage).toBe('dsh-phone-inbox');
    expect(getReachMigrationGuidance()).toContain('dsh-phone-inbox');
  });
});
