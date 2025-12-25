import { DeployFunction } from "hardhat-deploy/types";
import { HardhatRuntimeEnvironment } from "hardhat/types";

const CLAIM_CETH = 5_000_000n; // 5 cETH (6 decimals)
const CLAIM_CUSDT = 5_000_000n; // 5 cUSDT (6 decimals)
const CLAIM_CZAMA = 5_000_000n; // 5 cZama (6 decimals)

const func: DeployFunction = async function (hre: HardhatRuntimeEnvironment) {
  const { deployer } = await hre.getNamedAccounts();
  const { deploy, execute, log } = hre.deployments;

  const confidentialEth = await deploy("ConfidentialETH", {
    from: deployer,
    log: true,
  });

  const confidentialUsdt = await deploy("ConfidentialUSDT", {
    from: deployer,
    log: true,
  });

  const confidentialZama = await deploy("ConfidentialZama", {
    from: deployer,
    log: true,
  });

  const fluxFinance = await deploy("FluxFinance", {
    from: deployer,
    log: true,
    args: [
      confidentialEth.address,
      confidentialUsdt.address,
      confidentialZama.address,
      CLAIM_CETH,
      CLAIM_CUSDT,
      CLAIM_CZAMA,
    ],
  });

  await execute("ConfidentialETH", { from: deployer, log: true }, "setMinter", fluxFinance.address);
  await execute("ConfidentialUSDT", { from: deployer, log: true }, "setMinter", fluxFinance.address);
  await execute("ConfidentialZama", { from: deployer, log: true }, "setMinter", fluxFinance.address);

  log(`FluxFinance deployed to ${fluxFinance.address}`);
};
export default func;
func.id = "deploy_flux_finance";
func.tags = ["FluxFinance"];
