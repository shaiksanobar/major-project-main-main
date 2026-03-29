# Implementation Summary

## System Overview

This repository implements a decentralized identity verification workflow with:

- OCR-based document text extraction
- biometric comparison between an ID photo and a selfie
- blockchain-backed verification state
- a frontend for wallet connection and upload flow

## Main Components

### Frontend

- Location: `identity-frontend/my-react-app`
- Stack: React + Vite
- Responsibility: collect user inputs, connect MetaMask, upload files, show results

### Backend

- Location: `identity-backend`
- Stack: Node.js + Express
- Responsibility: OCR, face analysis, DID generation, trust score calculation, blockchain calls

### Blockchain

- Location: `identity-blockchain`
- Stack: Hardhat + Solidity
- Responsibility: store identity registration and verification status

## Corrections Applied

- Updated project naming to match the requested title
- Fixed docs that referenced the wrong frontend folder
- Fixed docs and launcher that still assumed port `3000`
- Updated startup guidance from `npm start` to `npm run dev` for the Vite frontend
- Removed the backend's hard dependency on compiled Hardhat artifacts for startup
- Ensured the backend creates its upload directory automatically
- Added a minimal contract artifact JSON for helper scripts that still import that path
