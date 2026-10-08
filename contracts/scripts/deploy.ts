import { existsSync, readFileSync, writeFileSync } from "fs";
import path from "path";
import dotenv from "dotenv";
import { ethers, network } from "hardhat";

const backendEnvPath = path.resolve(__dirname, "../../backend/.env");

function backendRecorderAddress(): string {
  const backendEnv = existsSync(backendEnvPath)
    ? dotenv.parse(readFileSync(backendEnvPath))
    : {};
  const privateKey = backendEnv.BLOCKCHAIN_PRIVATE_KEY || process.env.BLOCKCHAIN_PRIVATE_KEY;
  if (!privateKey) {
    throw new Error("BLOCKCHAIN_PRIVATE_KEY must be set for the local backend signer in backend/.env");
  }
  return new ethers.Wallet(privateKey).address;
}

function updateBackendContractAddress(address: string): void {
  const current = existsSync(backendEnvPath) ? readFileSync(backendEnvPath, "utf8") : "";
  const assignment = /^([ \t]*(?:export[ \t]+)?CONTRACT_ADDRESS[ \t]*=).*$/m;
  const updated = assignment.test(current)
    ? current.replace(assignment, `$1${address}`)
    : `${current}${current && !current.endsWith("\n") ? "\n" : ""}CONTRACT_ADDRESS=${address}\n`;
  if (updated !== current) {
    writeFileSync(backendEnvPath, updated);
  }
}

async function main(): Promise<void> {
  // Amoy inputs are required only for Amoy; local and in-process deploys keep
  // working exactly as before. Guarded without ever echoing the values.
  if (network.name === "amoy") {
    if (!process.env.AMOY_RPC_URL || !process.env.BLOCKCHAIN_PRIVATE_KEY) {
      throw new Error(
        "AMOY_RPC_URL and BLOCKCHAIN_PRIVATE_KEY must both be set to deploy to Polygon Amoy. " +
          "Keep them in contracts/.env (git-ignored) or the shell environment.",
      );
    }
  }

  const [deployer] = await ethers.getSigners();
  if (!deployer) {
    throw new Error("no signer is available for the selected network");
  }
  const { chainId } = await ethers.provider.getNetwork();

  console.log(`network:  ${network.name}`);
  console.log(`chainId:  ${chainId}`);
  console.log(`deployer: ${deployer.address}`);

  const Factory = await ethers.getContractFactory("ContractorProofRegistry", deployer);
  let registry;
  let deploymentTx;

  if (network.name === "localhost") {
    const backendRecorder = backendRecorderAddress();
    const configuredAddress = existsSync(backendEnvPath)
      ? dotenv.parse(readFileSync(backendEnvPath)).CONTRACT_ADDRESS
      : undefined;
    const configuredCode = configuredAddress
      ? await ethers.provider.getCode(configuredAddress)
      : "0x";

    if (configuredAddress && configuredCode !== "0x") {
      registry = Factory.attach(configuredAddress);
      const owner = await registry.owner();
      if (owner.toLowerCase() !== deployer.address.toLowerCase()) {
        throw new Error(`configured local registry owner ${owner} does not match deployer ${deployer.address}`);
      }
      console.log(`Reusing ContractorProofRegistry at: ${configuredAddress}`);
    } else {
      registry = await Factory.deploy();
      deploymentTx = registry.deploymentTransaction();
      await registry.waitForDeployment();
    }

    if (!(await registry.recorders(backendRecorder))) {
      const authorization = await registry.setRecorder(backendRecorder, true);
      await authorization.wait();
      console.log(`Authorized backend recorder: ${backendRecorder}`);
    } else {
      console.log(`Backend recorder already authorized: ${backendRecorder}`);
    }

    if ((await ethers.provider.getBalance(backendRecorder)) < ethers.parseEther("1")) {
      await ethers.provider.send("hardhat_setBalance", [
        backendRecorder,
        ethers.toBeHex(ethers.parseEther("100")),
      ]);
      console.log(`Funded local backend recorder for development: ${backendRecorder}`);
    }
  } else {
    registry = await Factory.deploy();
    deploymentTx = registry.deploymentTransaction();
    await registry.waitForDeployment();
  }

  const address = await registry.getAddress();
  console.log(`ContractorProofRegistry deployed to: ${address}`);
  console.log(`deployment tx: ${deploymentTx?.hash ?? "(unavailable)"}`);
  if (network.name === "localhost") {
    updateBackendContractAddress(address);
    console.log("Updated backend/.env CONTRACT_ADDRESS for local development.");
  } else {
    console.log("Set CONTRACT_ADDRESS to the address above in the backend environment.");
  }
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
