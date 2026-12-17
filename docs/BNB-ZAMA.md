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
- contracts/PythiaScore.sol — encrypted feature vault + model computation + paid result access (ACL)
- Frontend: wallet connect (BNB testnet), @zama-fhe/relayer-sdk for input encryption and user decryption
- Payment: BNB testnet native / cUSDT wrapper where available; escrow released on result delivery

## Build plan
- Week 1 (Dec 17-24): contract v1, Hardhat FHE mock tests, Zama workshop Dec 22
- Week 2 (Dec 25-31): BNB testnet deploy, frontend encrypt/decrypt flow, payment
- Week 3 (Jan 1-8): premium UI, demo dataset, docs
- Week 4 (Jan 9-15): 3-min video, X thread, HackQuest submission
