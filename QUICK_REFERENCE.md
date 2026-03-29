# Quick Reference

## Project Title

Decentralized Digital Identity Verification Using Blockchain and AI-Powered Fraud Detection

## Important Paths

- Frontend: `identity-frontend/my-react-app`
- Backend: `identity-backend`
- Blockchain: `identity-blockchain`

## Start Commands

### Blockchain

```powershell
cd d:\sanobar\identity-blockchain
npm.cmd install
npx hardhat node
```

### Contract Deployment

```powershell
cd d:\sanobar\identity-blockchain
npx hardhat ignition deploy .\ignition\modules\IdentityModule.js --network localhost
```

### Backend

```powershell
cd d:\sanobar\identity-backend
npm.cmd install
npm.cmd start
```

### Frontend

```powershell
cd d:\sanobar\identity-frontend\my-react-app
npm.cmd install
npm.cmd run dev
```

## Local URLs

- Frontend: `http://localhost:5173`
- Backend: `http://localhost:5000`
- Hardhat RPC: `http://127.0.0.1:8545`

## Common Fixes

- Use `npm.cmd` in PowerShell if `npm.ps1` is blocked.
- Do not use `identity-frontend/myapp`; that folder does not exist.
- The frontend is a Vite app, so use `npm run dev`, not `npm start`.
