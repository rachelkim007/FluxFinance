# FluxFinance

FluxFinance is a privacy-preserving DeFi demo that uses Fully Homomorphic Encryption (FHE) on FHEVM to keep sensitive
amounts encrypted while still enabling on-chain actions. Users can claim, stake, withdraw, and borrow encrypted assets
without revealing their balances or positions on-chain.

## Overview

The project demonstrates encrypted asset flows for three assets: cETH, cUSDT, and cZama. It combines FHE-enabled smart
contracts with a React-based frontend that can read encrypted balances, request decryption, and submit encrypted writes.
All values that should remain private are encrypted end-to-end with Zama tooling.

## Core Features

- Claim cETH, cUSDT, and cZama.
- View encrypted wallet balances and request decryption when needed.
- Stake cETH, cUSDT, and cZama.
- Withdraw previously staked assets.
- View encrypted staked balances and request decryption.
- Borrow cETH, cUSDT, and cZama with encrypted borrow amounts.

## Advantages

- Amount privacy: balances and amounts stay encrypted on-chain.
- On-chain correctness: contracts operate directly on ciphertext without leaking plaintext.
- User-controlled decryption: users decide when to reveal data.
- End-to-end integration: contracts, tasks, tests, deployment, and frontend work together.
- Real data only: no mocks, no fake balances, no placeholders.

## Problems Solved

- Prevents public disclosure of asset balances and positions.
- Enables private borrowing without revealing loan size.
- Reduces on-chain metadata leakage in typical DeFi flows.
- Demonstrates a complete FHEVM pipeline for private finance apps.

## Tech Stack

- Smart contracts: Solidity + Hardhat + FHEVM
- Encryption: Zama FHE libraries and relayer flow
- Frontend: React + Vite + RainbowKit
- Web3: viem for reads, ethers for writes
- Package manager: npm

## Repository Layout

```
FluxFinance/
├── contracts/           # Smart contracts
├── deploy/              # Deployment scripts
├── deployments/         # Deployment outputs and ABIs
├── tasks/               # Hardhat tasks
├── test/                # Hardhat tests
├── home/                # Frontend app (React + Vite)
├── hardhat.config.ts    # Hardhat config
└── README.md            # Project documentation
```

## Getting Started

### Prerequisites

- Node.js 20+
- npm 9+

### Install Dependencies

```bash
npm install
```

### Configure Environment

Create a `.env` file for contract operations with the following values:

```
PRIVATE_KEY=your_private_key
INFURA_API_KEY=your_infura_api_key
```

Notes:
- Use a private key for deployment. Do not use a mnemonic.
- Keep the `.env` file at the project root. The contracts load it via `dotenv`.

### Build and Test Contracts

```bash
npm run compile
npm run test
```

### Deploy Contracts

1. Deploy to a local FHEVM-ready node:

   ```bash
   npx hardhat node
   npx hardhat deploy --network localhost
   ```

2. Deploy to Sepolia:

   ```bash
   npx hardhat deploy --network sepolia
   ```

### Frontend Setup

From the `home` directory:

```bash
npm install
npm run dev
```

Notes:
- The frontend reads contract ABIs from `deployments/sepolia`.
- Contract reads use viem; contract writes use ethers.
- The frontend does not use local storage or environment variables.

## Usage Flow

1. Connect a wallet on Sepolia.
2. Claim cETH, cUSDT, or cZama.
3. Check encrypted balances and decrypt when needed.
4. Stake assets and verify encrypted staked balances.
5. Withdraw staked assets.
6. Borrow with encrypted amounts and verify position updates.

## Privacy Model

- Balances and action amounts are always encrypted when stored or processed on-chain.
- Decryption is explicit and user-initiated.
- Smart contracts operate on ciphertext without relying on `msg.sender` in view methods.

## Future Plans

- Add more asset types and configurable collateral factors.
- Introduce encrypted interest accrual and fee accounting.
- Expand risk controls (liquidation thresholds and health factors).
- Improve relayer UX with batched decrypt operations.
- Add monitoring dashboards for encrypted protocol metrics.
- Security hardening and additional unit tests.

## License

BSD-3-Clause-Clear. See `LICENSE`.
