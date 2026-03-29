# Decentralized Digital Identity Verification Using Blockchain and AI-Powered Fraud Detection

## Overview

This project has three main parts:

- `identity-blockchain`: Hardhat smart contract project
- `identity-backend`: Express API for OCR, biometric comparison, DID generation, and blockchain updates
- `identity-frontend/my-react-app`: Vite + React frontend

## Prerequisites

- Node.js 18 or newer
- npm 9 or newer
- MetaMask
- A local Hardhat node for development

## Recommended Startup Order

### 1. Start the blockchain node

```powershell
cd d:\sanobar\identity-blockchain
npm.cmd install
npx hardhat node
```

### 2. Deploy the smart contract

Open a second terminal:

```powershell
cd d:\sanobar\identity-blockchain
npx hardhat ignition deploy .\ignition\modules\IdentityModule.js --network localhost
```

Expected local contract address:

```text
0x5FbDB2315678afecb367f032d93F642f64180aa3
```

### 3. Start the backend

Open a third terminal:

```powershell
cd d:\sanobar\identity-backend
npm.cmd install
npm.cmd start
```

The backend listens on `http://localhost:5000`.

### 4. Start the frontend

Open a fourth terminal:

```powershell
cd d:\sanobar\identity-frontend\my-react-app
npm.cmd install
npm.cmd run dev
```

The Vite dev server usually runs on `http://localhost:5173`.

## One-Click Launcher

You can also use:

```powershell
cd d:\sanobar
.\START_ALL.bat
```

## Verification Flow

1. The user connects MetaMask.
2. The frontend uploads an ID image and a selfie.
3. The backend extracts text from the ID using Tesseract.
4. The backend compares facial descriptors from both images.
5. If the biometric checks pass, the backend registers and verifies the identity on-chain.
6. The backend returns the identity hash, DID, trust score, fraud indicators, and transaction hashes.

## API Endpoints

### `POST /verify`

Form fields:

- `id`: image file of the identity document
- `selfie`: image file of the selfie
- `address`: wallet address

### `GET /status/:address`

Returns the on-chain verification status for a wallet address.

## Important Notes

- The frontend folder is `identity-frontend/my-react-app`, not `identity-frontend/myapp`.
- The frontend uses Vite, so use `npm run dev` instead of `npm start`.
- In PowerShell, `npm.cmd` is safer than `npm` when script execution policies block `npm.ps1`.
- The backend now includes a minimal inline ABI, so it does not require a generated Hardhat `artifacts` folder just to boot.

## Troubleshooting

### Backend fails on startup

- Make sure the Hardhat node is running on `http://127.0.0.1:8545`
- Make sure the `Identity` contract has been deployed to the local chain

### Frontend dependencies do not run

- Use `npm.cmd` in PowerShell if script execution blocks `npm`
- Install dependencies inside `identity-frontend/my-react-app`

### Face detection fails

- Use clearer, front-facing images
- Avoid low-resolution or heavily cropped photos

### Wallet connection fails

- Install MetaMask
- Add the Hardhat local network with chain ID `31337`
