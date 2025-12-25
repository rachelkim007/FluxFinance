import { HardhatEthersSigner } from "@nomicfoundation/hardhat-ethers/signers";
import { expect } from "chai";
import { ethers, fhevm } from "hardhat";
import { FluxFinance, ConfidentialETH, ConfidentialUSDT, ConfidentialZama } from "../types";
import { FhevmType } from "@fhevm/hardhat-plugin";

type Signers = {
  deployer: HardhatEthersSigner;
  alice: HardhatEthersSigner;
  bob: HardhatEthersSigner;
};

const CLAIM_AMOUNT = 5_000_000n;
const CETH = 0;

async function deployFixture() {
  const [deployer, alice, bob] = await ethers.getSigners();

  const cEthFactory = await ethers.getContractFactory("ConfidentialETH");
  const cUsdtFactory = await ethers.getContractFactory("ConfidentialUSDT");
  const cZamaFactory = await ethers.getContractFactory("ConfidentialZama");
  const fluxFactory = await ethers.getContractFactory("FluxFinance");

  const cEth = (await cEthFactory.deploy()) as ConfidentialETH;
  const cUsdt = (await cUsdtFactory.deploy()) as ConfidentialUSDT;
  const cZama = (await cZamaFactory.deploy()) as ConfidentialZama;

  const flux = (await fluxFactory.deploy(
    await cEth.getAddress(),
    await cUsdt.getAddress(),
    await cZama.getAddress(),
    CLAIM_AMOUNT,
    CLAIM_AMOUNT,
    CLAIM_AMOUNT,
  )) as FluxFinance;

  await cEth.setMinter(await flux.getAddress());
  await cUsdt.setMinter(await flux.getAddress());
  await cZama.setMinter(await flux.getAddress());

  return { deployer, alice, bob, cEth, cUsdt, cZama, flux };
}

describe("FluxFinance", function () {
  let signers: Signers;
  let flux: FluxFinance;
  let cEth: ConfidentialETH;
  let cUsdt: ConfidentialUSDT;
  let cZama: ConfidentialZama;

  before(async function () {
    const accounts: HardhatEthersSigner[] = await ethers.getSigners();
    signers = { deployer: accounts[0], alice: accounts[1], bob: accounts[2] };
  });

  beforeEach(async function () {
    if (!fhevm.isMock) {
      console.warn("FluxFinance tests require the mock FHEVM");
      this.skip();
    }

    ({ flux, cEth, cUsdt, cZama } = await deployFixture());
  });

  it("allows a user to claim starter balances once", async function () {
    await flux.connect(signers.alice).claim();
    const cEthBalanceEncrypted = await cEth.confidentialBalanceOf(signers.alice.address);
    const cUsdtBalanceEncrypted = await cUsdt.confidentialBalanceOf(signers.alice.address);
    const cZamaBalanceEncrypted = await cZama.confidentialBalanceOf(signers.alice.address);

    const cEthClear = await fhevm.userDecryptEuint(
      FhevmType.euint64,
      cEthBalanceEncrypted,
      await cEth.getAddress(),
      signers.alice,
    );
    const cUsdtClear = await fhevm.userDecryptEuint(
      FhevmType.euint64,
      cUsdtBalanceEncrypted,
      await cUsdt.getAddress(),
      signers.alice,
    );
    const cZamaClear = await fhevm.userDecryptEuint(
      FhevmType.euint64,
      cZamaBalanceEncrypted,
      await cZama.getAddress(),
      signers.alice,
    );

    expect(cEthClear).to.equal(CLAIM_AMOUNT);
    expect(cUsdtClear).to.equal(CLAIM_AMOUNT);
    expect(cZamaClear).to.equal(CLAIM_AMOUNT);

    await expect(flux.connect(signers.alice).claim()).to.be.revertedWith("Already claimed");
  });

  it("supports staking, borrowing, withdrawing and repaying with encrypted inputs", async function () {
    await flux.connect(signers.alice).claim();

    const operatorExpiry = Math.floor(Date.now() / 1000) + 3600;
    await cEth.connect(signers.alice).setOperator(await flux.getAddress(), operatorExpiry);

    const stakeAmount = 1_000_000n;
    const borrowAmount = 300_000n;
    const withdrawAmount = 200_000n;
    const repayAmount = 100_000n;

    const stakeInput = await fhevm
      .createEncryptedInput(await cEth.getAddress(), await flux.getAddress())
      .add64(stakeAmount)
      .encrypt();
    await flux.connect(signers.alice).stake(CETH, stakeInput.handles[0], stakeInput.inputProof);

    const stakedAfterStake = await flux.getStakedBalance(signers.alice.address, CETH);
    const decryptedStake = await fhevm.userDecryptEuint(
      FhevmType.euint64,
      stakedAfterStake,
      await flux.getAddress(),
      signers.alice,
    );
    expect(decryptedStake).to.equal(stakeAmount);

    const borrowInput = await fhevm
      .createEncryptedInput(await flux.getAddress(), signers.alice.address)
      .add64(borrowAmount)
      .encrypt();
    await flux.connect(signers.alice).borrow(CETH, borrowInput.handles[0], borrowInput.inputProof);

    const borrowedCipher = await flux.getBorrowedBalance(signers.alice.address, CETH);
    const decryptedBorrowed = await fhevm.userDecryptEuint(
      FhevmType.euint64,
      borrowedCipher,
      await flux.getAddress(),
      signers.alice,
    );
    expect(decryptedBorrowed).to.equal(borrowAmount);

    const withdrawInput = await fhevm
      .createEncryptedInput(await flux.getAddress(), signers.alice.address)
      .add64(withdrawAmount)
      .encrypt();
    await flux.connect(signers.alice).withdraw(CETH, withdrawInput.handles[0], withdrawInput.inputProof);

    const stakedAfterWithdraw = await flux.getStakedBalance(signers.alice.address, CETH);
    const decryptedStakeAfterWithdraw = await fhevm.userDecryptEuint(
      FhevmType.euint64,
      stakedAfterWithdraw,
      await flux.getAddress(),
      signers.alice,
    );
    expect(decryptedStakeAfterWithdraw).to.equal(stakeAmount - withdrawAmount);

    const repayInput = await fhevm.createEncryptedInput(await cEth.getAddress(), await flux.getAddress());
    repayInput.add64(repayAmount);
    const repayCipher = await repayInput.encrypt();
    await flux.connect(signers.alice).repay(CETH, repayCipher.handles[0], repayCipher.inputProof);

    const borrowedAfterRepay = await flux.getBorrowedBalance(signers.alice.address, CETH);
    const decryptedBorrowedAfterRepay = await fhevm.userDecryptEuint(
      FhevmType.euint64,
      borrowedAfterRepay,
      await flux.getAddress(),
      signers.alice,
    );
    expect(decryptedBorrowedAfterRepay).to.equal(borrowAmount - repayAmount);
  });
});
