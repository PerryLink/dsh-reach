export const REACH_LIFECYCLE_DECISION_V2 = {
  package: 'dsh-reach',
  status: 'frozen-slimming-to-approval-bridge',
  pairedCompanionPackage: 'dsh-phone-inbox',
  dropHeavyFullImClients: true,
} as const;

export function getReachMigrationGuidance(): string {
  return 'dsh-reach is slimmed to a lightweight remote approval push bridge paired with dsh-phone-inbox under v2.0.';
}
