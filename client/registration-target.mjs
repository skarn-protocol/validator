// Read-only identity checks before resuming or funding an on-chain registration.
export function assertRegistrationTarget(validator, staking, nodeBytes, wallet) {
  if (!validator?.nodeID || validator.nodeID.toLowerCase() !== nodeBytes.toLowerCase())
    throw Error('Registration belongs to another node');
  if (!staking?.owner || staking.owner.toLowerCase() !== wallet.toLowerCase())
    throw Error('Validator belongs to another wallet');
}
