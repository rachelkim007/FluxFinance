import { FhevmType } from "@fhevm/hardhat-plugin";
import { task } from "hardhat/config";
import type { TaskArguments } from "hardhat/types";

task("task:flux-addresses", "Print deployed Flux Finance contracts").setAction(async function (_taskArguments: TaskArguments, hre) {
  const { deployments } = hre;
  const flux = await deployments.get("FluxFinance");
  const cEth = await deployments.get("ConfidentialETH");
  const cUsdt = await deployments.get("ConfidentialUSDT");
  const cZama = await deployments.get("ConfidentialZama");

  console.log(`FluxFinance  : ${flux.address}`);
  console.log(`ConfidentialETH  : ${cEth.address}`);
  console.log(`ConfidentialUSDT : ${cUsdt.address}`);
  console.log(`ConfidentialZama : ${cZama.address}`);
});

task("task:flux-claim", "Claims starter balances from Flux Finance")
  .addOptionalParam("account", "Account that will call claim()")
  .setAction(async function (taskArguments: TaskArguments, hre) {
    const { ethers, deployments } = hre;
    const [defaultSigner] = await ethers.getSigners();
    const signer = taskArguments.account ? await ethers.getSigner(taskArguments.account) : defaultSigner;

    const fluxDeployment = await deployments.get("FluxFinance");
    const flux = await ethers.getContractAt("FluxFinance", fluxDeployment.address, signer);

    const tx = await flux.claim();
    console.log(`Calling claim() from ${signer.address}, tx=${tx.hash}`);
    await tx.wait();
    console.log("Claim confirmed");
  });

task("task:flux-state", "Decrypts balances, stake and borrow state for an account")
  .addOptionalParam("account", "Address to inspect (defaults to first signer)")
  .setAction(async function (taskArguments: TaskArguments, hre) {
    const { ethers, deployments, fhevm } = hre;

    await fhevm.initializeCLIApi();

    const [defaultSigner] = await ethers.getSigners();
    const signer = taskArguments.account ? await ethers.getSigner(taskArguments.account) : defaultSigner;
    const userAddress = signer.address;

    const fluxDeployment = await deployments.get("FluxFinance");
    const cEth = await deployments.get("ConfidentialETH");
    const cUsdt = await deployments.get("ConfidentialUSDT");
    const cZama = await deployments.get("ConfidentialZama");

    const flux = await ethers.getContractAt("FluxFinance", fluxDeployment.address, signer);

    const [balances, staked, borrowed] = await flux.getAccountState(userAddress);
    const labels = [
      { label: "cETH balance", contract: cEth.address, cipher: balances[0] },
      { label: "cUSDT balance", contract: cUsdt.address, cipher: balances[1] },
      { label: "cZama balance", contract: cZama.address, cipher: balances[2] },
      { label: "Staked cETH", contract: fluxDeployment.address, cipher: staked[0] },
      { label: "Staked cUSDT", contract: fluxDeployment.address, cipher: staked[1] },
      { label: "Staked cZama", contract: fluxDeployment.address, cipher: staked[2] },
      { label: "Borrowed cETH", contract: fluxDeployment.address, cipher: borrowed[0] },
      { label: "Borrowed cUSDT", contract: fluxDeployment.address, cipher: borrowed[1] },
      { label: "Borrowed cZama", contract: fluxDeployment.address, cipher: borrowed[2] },
    ];

    for (const entry of labels) {
      const clearValue = await fhevm.userDecryptEuint(
        FhevmType.euint64,
        entry.cipher,
        entry.contract,
        signer,
      );
      console.log(`${entry.label}: ${clearValue.toString()}`);
    }
  });
