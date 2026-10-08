import { HardhatUserConfig } from "hardhat/config";
import "@nomicfoundation/hardhat-toolbox";
import dotenv from "dotenv";
import path from "path";

dotenv.config({ path: path.resolve(__dirname, "../.env") });
dotenv.config({ path: path.resolve(__dirname, ".env") });

const privateKey = process.env.BLOCKCHAIN_PRIVATE_KEY;
const amoyRpcUrl = process.env.AMOY_RPC_URL;

const config: HardhatUserConfig = {
  solidity: {
    version: "0.8.24",
    settings: {
      optimizer: {
        enabled: true,
        runs: 200,
      },
    },
  },
  networks: {
    hardhat: {},
    localhost: {
      url: "http://127.0.0.1:8545",
    },
    // Polygon Amoy public testnet. Credentials come from the environment only
    // and are never committed; scripts/deploy.ts refuses to run without them.
    amoy: {
      url: amoyRpcUrl ?? "",
      chainId: 80002,
      accounts: privateKey ? [privateKey] : undefined,
    },
  },
  paths: {
    sources: "./contracts",
    tests: "./test",
    cache: "./cache",
    artifacts: "./artifacts",
  },
};

export default config;
