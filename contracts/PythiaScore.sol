// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import { FHE, euint64, ebool, externalEuint64 } from "@fhevm/solidity/lib/FHE.sol";
import { ZamaBscConfig } from "@fhevm/solidity/config/ZamaConfig.sol";
// ZamaBscConfig targets BNB Smart Chain (testnet chain 97 for this entry)
// and the local FHEVM mock (31337) for Hardhat tests. Protocol addresses for
// BSC testnet are published at docs.zama.org/protocol/addresses — no need to
// wait for the Dec 22 workshop to wire this up.

/// @title PythiaScore — confidential ML inference on encrypted financial data
/// @notice Data owners store encrypted features. Buyers pay for a score.
///         The model runs entirely on ciphertexts; only the buyer decrypts.
contract PythiaScore is ZamaBscConfig {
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
    /// @notice Latest score handle per vault per buyer, so a buyer can fetch
    ///         and decrypt their result after the buyScore transaction.
    mapping(uint256 => mapping(address => euint64)) public scores;
    uint256 public nextVaultId;

    bool private _locked;

    event VaultListed(uint256 indexed vaultId, address indexed owner, uint256 priceWei);
    event VaultPriceChanged(uint256 indexed vaultId, uint256 priceWei);
    event VaultActiveChanged(uint256 indexed vaultId, bool active);
    event ScoreComputed(uint256 indexed vaultId, address indexed buyer);

    modifier nonReentrant() {
        require(!_locked, "reentrant");
        _locked = true;
        _;
        _locked = false;
    }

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
        // The owner already knows their own features; let them verify what
        // is stored. Nobody else gets feature access — buyers only ever
        // receive the score handle.
        FHE.allow(v.income, msg.sender);
        FHE.allow(v.debtLoad, msg.sender);
        FHE.allow(v.repayment, msg.sender);
        FHE.allow(v.tenure, msg.sender);
        emit VaultListed(vaultId, msg.sender, priceWei);
    }

    function setPrice(uint256 vaultId, uint256 priceWei) external {
        Vault storage v = vaults[vaultId];
        require(msg.sender == v.owner, "not owner");
        v.priceWei = priceWei;
        emit VaultPriceChanged(vaultId, priceWei);
    }

    function setActive(uint256 vaultId, bool active) external {
        Vault storage v = vaults[vaultId];
        require(msg.sender == v.owner, "not owner");
        v.active = active;
        emit VaultActiveChanged(vaultId, active);
    }

    /// @notice Pay and compute the score on encrypted features.
    /// @dev Model: score = 3*repayment + 2*tenure + income/100 - debtLoad/50 (scaled integers)
    ///      Result handle is ACL-granted to the buyer only and stored in
    ///      `scores[vaultId][buyer]` for later decryption. Overpayment is
    ///      refunded; the owner receives exactly `priceWei`.
    function buyScore(uint256 vaultId) external payable nonReentrant returns (euint64 score) {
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
        scores[vaultId][msg.sender] = score;

        if (v.priceWei > 0) {
            (bool ok, ) = v.owner.call{value: v.priceWei}("");
            require(ok, "payout failed");
        }
        uint256 refund = msg.value - v.priceWei;
        if (refund > 0) {
            (bool okRefund, ) = msg.sender.call{value: refund}("");
            require(okRefund, "refund failed");
        }
        emit ScoreComputed(vaultId, msg.sender);
    }
}
