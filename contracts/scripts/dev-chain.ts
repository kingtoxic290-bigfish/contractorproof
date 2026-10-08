import { ChildProcess, spawn } from "child_process";
import path from "path";

const contractsDir = path.resolve(__dirname, "..");
const hardhatBin = path.resolve(
  contractsDir,
  "node_modules",
  ".bin",
  process.platform === "win32" ? "hardhat.cmd" : "hardhat",
);
const rpcUrl = "http://127.0.0.1:8545";

function waitForExit(child: ChildProcess): Promise<{ code: number | null; signal: NodeJS.Signals | null }> {
  return new Promise((resolve, reject) => {
    child.once("error", reject);
    child.once("exit", (code, signal) => resolve({ code, signal }));
  });
}

async function waitForRpc(node: ChildProcess): Promise<string> {
  const deadline = Date.now() + 30_000;
  while (Date.now() < deadline) {
    if (node.exitCode !== null) {
      throw new Error(`Hardhat node exited before RPC became ready (code ${node.exitCode}).`);
    }
    try {
      const response = await fetch(rpcUrl, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "eth_chainId", params: [] }),
      });
      if (response.ok) {
        const result = (await response.json()) as { result?: string };
        if (result.result) return result.result;
      }
    } catch {
      // Hardhat has not bound its RPC listener yet.
    }
    await new Promise((resolve) => setTimeout(resolve, 250));
  }
  throw new Error("Hardhat RPC did not become ready within 30 seconds.");
}

async function run(): Promise<void> {
  const node = spawn(hardhatBin, ["node"], {
    cwd: contractsDir,
    stdio: "inherit",
    shell: process.platform === "win32",
  });
  const stopNode = (signal: NodeJS.Signals) => node.kill(signal);
  process.on("SIGINT", stopNode);
  process.on("SIGTERM", stopNode);

  try {
    const chainId = await waitForRpc(node);
    if (chainId !== "0x7a69") {
      throw new Error(`Expected local Hardhat chain ID 31337, received ${Number(chainId)}.`);
    }
    console.log("Hardhat RPC is ready; bootstrapping ContractorProofRegistry.");
    const bootstrap = spawn(hardhatBin, ["run", "scripts/deploy.ts", "--network", "localhost"], {
      cwd: contractsDir,
      stdio: "inherit",
      shell: process.platform === "win32",
    });
    const bootstrapExit = await waitForExit(bootstrap);
    if (bootstrapExit.code !== 0) {
      throw new Error(`Local blockchain bootstrap failed (code ${bootstrapExit.code ?? bootstrapExit.signal}).`);
    }
    console.log("Local blockchain is ready for ContractorProof development.");
    const nodeExit = await waitForExit(node);
    if (nodeExit.code !== 0) {
      process.exitCode = nodeExit.code ?? 1;
    }
  } catch (error) {
    node.kill("SIGTERM");
    throw error;
  } finally {
    process.off("SIGINT", stopNode);
    process.off("SIGTERM", stopNode);
  }
}

run().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});