# Decentralized Digital Identity Verification Using Blockchain and AI-Powered Fraud Detection

This project combines a React frontend, a Node.js backend, and a Solidity smart contract to verify a user's identity with OCR, facial comparison, blockchain registration, and fraud-risk scoring.

## Project Structure

- `identity-frontend/my-react-app`: Vite + React user interface
- `identity-backend`: Express API for OCR, face matching, DID generation, and blockchain calls
- `identity-blockchain`: Hardhat smart contract project
- `SETUP_GUIDE.md`: end-to-end setup and run instructions

## Core Features

- OCR extraction from uploaded ID documents using `tesseract.js`
- Face detection and biometric comparison using `face-api.js`
- Identity hashing and DID generation
- Blockchain registration and verification through the `Identity` contract
- Fraud indicators based on OCR quality and biometric results

## Important Notes

- The frontend lives in `identity-frontend/my-react-app`, not `identity-frontend/myapp`
- The frontend uses Vite, so local development runs with `npm run dev`
- The backend no longer requires generated Hardhat artifacts just to start

## Quick Start

1. Start the Hardhat node in `identity-blockchain`
2. Deploy the `Identity` contract
3. Start the backend in `identity-backend`
4. Start the frontend in `identity-frontend/my-react-app`

Use [SETUP_GUIDE.md](/d:/sanobar/SETUP_GUIDE.md) for exact commands.
