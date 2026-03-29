# Identity Blockchain

This Hardhat project contains the Solidity contract used by the decentralized digital identity verification system.

## Main Contract

- `contracts/Identity.sol`

The contract supports:

- admin-managed identity registration
- on-chain verification status
- verification revocation
- identity hash lookup

## Local Development

Start a local node:

```powershell
cd d:\sanobar\identity-blockchain
npm.cmd install
npx hardhat node
```

Deploy the contract from another terminal:

```powershell
cd d:\sanobar\identity-blockchain
npx hardhat ignition deploy .\ignition\modules\IdentityModule.js --network localhost
```

## Notes

- The backend is configured to use the default local Hardhat RPC at `http://127.0.0.1:8545`
- The expected local deployment address for the default deterministic setup is `0x5FbDB2315678afecb367f032d93F642f64180aa3`
