import { duelBench, DUEL_HOLDOUT } from './duelBench.ts'
import { campaignProof } from './proof.ts'
import { portBench } from './portBench.ts'
import { type Spec, validateSpec } from './rules.ts'

// Both the local worker and the offline command-line verifier can run this protocol.
// The second seed namespace was reserved for validation after gameplay tuning.
export const AUDIT_ROUTES = 256
export const AUDIT_SALT = 0x74491da3
export function auditFleet(spec: Spec) {
  validateSpec(spec)
  const port = spec.harbor ? portBench(spec, AUDIT_ROUTES, AUDIT_SALT) : undefined
  const campaign = spec.story ? campaignProof(spec, AUDIT_ROUTES) : undefined
  const duel = spec.duel ? duelBench(spec, AUDIT_ROUTES, DUEL_HOLDOUT) : undefined
  return { spec, port, campaign, duel }
}
export type FleetAudit = ReturnType<typeof auditFleet>
