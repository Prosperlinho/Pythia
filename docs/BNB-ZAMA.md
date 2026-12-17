# Pythia on BNB Chain — Zama FHE integration

Entry for the BNB Privacy Hackathon, Zama track (Confidential Onchain Finance).
Deadline: 15 January 2027, 23:59 UTC. Prize pool: 10,000 cUSDT across up to 5 winners.

## What is new
Pythia began on NEAR (confidential data marketplace, TEE private inference).
This entry is the new Zama integration: confidential ML inference on BNB Smart Chain testnet.

## Product
A data owner encrypts financial features (income, debt load, repayment history, tenure).
A buyer pays for a credit/risk score. The smart contract computes the model
(weighted sum + encrypted threshold comparison) entirely on encrypted values
using Zama FHE (euint64/ebool). Only the buyer can decrypt the result.
Raw financial data is never revealed onchain or to the buyer.

## Why confidentiality is essential
If features were public, the product would be a doxxing machine. FHE lets the
score exist without the data existing in public. Remove encryption and the
use case breaks — exactly the Zama judging test.

## Architecture
- contracts/PythiaScore.sol — encrypted feature vault + model computation + paid result access (ACL); inherits `ZamaBscConfig` from `@fhevm/solidity/config/ZamaConfig.sol`
- Frontend: wallet connect (BNB testnet), @zama-fhe/relayer-sdk for input encryption and user decryption
- Payment: BNB testnet native / cUSDT wrapper where available; escrow released on result delivery

## BSC testnet wiring (already published — no need to wait for the workshop)
Zama's protocol addresses for BNB Smart Chain testnet (chain 97) are live in
the official docs (docs.zama.org/protocol/addresses), and the Hardhat tutorial
confirms `ZamaBscConfig` as the single-chain-family config for BSC:
- ACL: 0x9Adac873Ae2f737AF011f0778305Cff0B220ac36
- FHEVM executor: 0x24f6bBCd97E2FE90E43cb9C32B89A9828d8Ece08
- Input verifier: 0xDd378841F0125656b97818d9d371e1027Df4c424
- KMS verifier: 0x1F7CAD0c05fDED5F988683AdfDB4F242b310cdcB
- Protocol config: 0xC320dd3d4e15D8E4c20dff42fE09Aa936A88b3ED
- Relayer (testnet group): https://relayer.testnet.zama.org
- Workshop: Tue Dec 22, 11:00 CET (= 11:00 WAT), registration via Zama's Season 6 post

So the contract can be mock-tested locally and deployed to BSC testnet now;
the workshop is for questions, not a blocker.

## Build plan
- Week 1 (Dec 17-24): contract v1, Hardhat FHE mock tests, Zama workshop Dec 22
- Week 2 (Dec 25-31): BNB testnet deploy, frontend encrypt/decrypt flow, payment
- Week 3 (Jan 1-8): premium UI, demo dataset, docs
- Week 4 (Jan 9-15): 3-min video, X thread, HackQuest submission

## Deployment (BSC testnet, chain 97)
- PythiaScore: 0xCa56268d6784a992cBCFAdC201291bEd5038a862
- Deploy tx: 0x9b4efc5f3b4c046919504f444056721790ce52ffa8c3013241f9cf74a38374c7
- Explorer: https://testnet.bscscan.com/address/0xCa56268d6784a992cBCFAdC201291bEd5038a862
- Deployed 2026-12-17 from a throwaway testnet wallet.
