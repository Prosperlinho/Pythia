import { FhevmType } from "@fhevm/hardhat-plugin";
import { expect } from "chai";
import * as hre from "hardhat";

describe("PythiaScore", function () {
  it("computes a credit score on encrypted features; only buyer decrypts", async function () {
    const [owner, buyer] = await hre.ethers.getSigners();
    const factory = await hre.ethers.getContractFactory("PythiaScore");
    const contract: any = await factory.connect(owner).deploy();
    await contract.waitForDeployment();
    const addr = await contract.getAddress();
    await hre.fhevm.assertCoprocessorInitialized(contract, "PythiaScore");

    // Owner lists vault: income 500000, debt 100000, repayment 800, tenure 24
    const input = hre.fhevm.createEncryptedInput(addr, owner.address);
    input.add64(500000); input.add64(100000); input.add64(800); input.add64(24);
    const enc = await input.encrypt();
    const price = hre.ethers.parseEther("0.001");
    let tx = await contract.connect(owner).listVault(
      enc.handles[0], enc.handles[1], enc.handles[2], enc.handles[3], enc.inputProof, price);
    await tx.wait();

    // Buyer pays and computes
    tx = await contract.connect(buyer).buyScore(0, { value: price });
    await tx.wait();

    const handle = await contract.scores(0, buyer.address);
    const clear = await hre.fhevm.userDecryptEuint(FhevmType.euint64, handle, addr, buyer as any);
    // score = 3*800 + 2*24 + 500000/100 - 100000/50 = 2400+48+5000-2000 = 5448
    expect(clear).to.eq(5448n);
  });

  it("floors score at zero for over-indebted vault", async function () {
    const [owner, buyer] = await hre.ethers.getSigners();
    const factory = await hre.ethers.getContractFactory("PythiaScore");
    const contract: any = await factory.connect(owner).deploy();
    await contract.waitForDeployment();
    const addr = await contract.getAddress();
    const input = hre.fhevm.createEncryptedInput(addr, owner.address);
    input.add64(1000); input.add64(10000000); input.add64(10); input.add64(1);
    const enc = await input.encrypt();
    let tx = await contract.connect(owner).listVault(
      enc.handles[0], enc.handles[1], enc.handles[2], enc.handles[3], enc.inputProof, 0);
    await tx.wait();
    tx = await contract.connect(buyer).buyScore(0, { value: 0 });
    await tx.wait();
    const handle = await contract.scores(0, buyer.address);
    const clear = await hre.fhevm.userDecryptEuint(FhevmType.euint64, handle, addr, buyer as any);
    expect(clear).to.eq(0n);
  });
});
