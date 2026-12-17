// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import { FHE, euint64, ebool, externalEuint64 } from "@fhevm/solidity/lib/FHE.sol";
import { ZamaEthereumConfig } from "@fhevm/solidity/config/ZamaConfig.sol";
// NOTE: ZamaEthereumConfig covers local mock + Sepolia. For BNB Smart Chain
// testnet (chain 97) the protocol addresses come from the @zama-fhe/sdk
// bscTestnet preset / docs.zama.org — swap config before testnet deploy.

/// @title PythiaScore — confidential ML inference on encrypted financial data
/// @notice Data owners store encrypted features. Buyers pay for a score.
///         The model runs entirely on ciphertexts; only the buyer decrypts.
contract PythiaScore is ZamaEthereumConfig {
    struct Vault {
        address owner;
        euint64 income;        // monthly income, scaled
        euint64 debtLoad;      // total debt, scaled
        euint64 repayment;     // repayment history score 0-1000
        euint64 tenure;        // months of history
        uint256 priceWei;      // price per score query
        bool active;
    }

    mapping(uint256 => Vault) public vaults;
    mapping(address => euint64) public lastScore;
    uint256 public nextVaultId;

    event VaultListed(uint256 indexed vaultId, address indexed owner, uint256 priceWei);
    event ScoreComputed(uint256 indexed vaultId, address indexed buyer);

    function listVault(
        externalEuint64 encIncome,
        externalEuint64 encDebt,
        externalEuint64 encRepayment,
        externalEuint64 encTenure,
        bytes calldata inputProof,
        uint256 priceWei
    ) external returns (uint256 vaultId) {
        vaultId = nextVaultId++;
        Vault storage v = vaults[vaultId];
        v.owner = msg.sender;
        v.income = FHE.fromExternal(encIncome, inputProof);
        v.debtLoad = FHE.fromExternal(encDebt, inputProof);
        v.repayment = FHE.fromExternal(encRepayment, inputProof);
        v.tenure = FHE.fromExternal(encTenure, inputProof);
        v.priceWei = priceWei;
        v.active = true;
        FHE.allowThis(v.income);
        FHE.allowThis(v.debtLoad);
        FHE.allowThis(v.repayment);
        FHE.allowThis(v.tenure);
        emit VaultListed(vaultId, msg.sender, priceWei);
    }

    /// @notice Pay and compute the score on encrypted features.
    /// @dev Model: score = 3*repayment + 2*tenure + income/100 - debtLoad/50 (scaled integers)
    ///      Result handle is ACL-granted to the buyer only.
    function buyScore(uint256 vaultId) external payable returns (euint64 score) {
        Vault storage v = vaults[vaultId];
        require(v.active, "vault inactive");
        require(msg.value >= v.priceWei, "underpaid");

        euint64 positive = FHE.add(
            FHE.add(FHE.mul(v.repayment, 3), FHE.mul(v.tenure, 2)),
            FHE.div(v.income, 100)
        );
        euint64 penalty = FHE.div(v.debtLoad, 50);
        // Encrypted select: floor at zero without revealing the branch
        ebool solvent = FHE.ge(positive, penalty);
        score = FHE.select(solvent, FHE.sub(positive, penalty), FHE.asEuint64(0));

        FHE.allowThis(score);
        FHE.allow(score, msg.sender); // only the buyer can decrypt
        lastScore[msg.sender] = score;

        (bool ok, ) = v.owner.call{value: msg.value}("");
        require(ok, "payout failed");
        emit ScoreComputed(vaultId, msg.sender);
    }
}
