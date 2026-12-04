const fs = require("fs");
const a = require("../contracts/out/NaysayerVault.sol/NaysayerVault.json");
fs.writeFileSync(
  __dirname + "/../packages/core/src/abi.ts",
  "// Generated from contracts/out by `pnpm abi` (do not edit by hand).\nexport const naysayerVaultAbi = " + JSON.stringify(a.abi, null, 2) + " as const;\n",
);
