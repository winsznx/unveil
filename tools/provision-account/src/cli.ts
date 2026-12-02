import { chmodSync, existsSync, readFileSync, writeFileSync } from "node:fs";
import { parseArgs } from "node:util";
import {
  accountFromMnemonic,
  accountState,
  assertDiana,
  balance,
  cardDigest,
  issueCard,
  kemStatus,
  newMnemonic,
  pqStatus,
  registerKemKey,
  registerPqKey,
  sendTokens,
  waitForCommit,
  withSealIndex,
  type DedicatedAccount,
} from "@unveil/qorechain";
import { DEFAULT_REST, MAINNET_CHAIN_ID, sha3Hex, toHex } from "@unveil/shared";

/**
 * Trusted-device provisioning for a dedicated Unveil testnet account. The
 * key file stays on this machine; nothing is sent anywhere except signed
 * transactions to Diana.
 */
const USAGE = `pnpm provision-account <command> --keyfile <path> [options]

  new        create a fresh account and write its key file (mode 0600)
  status     show balance, ML-DSA-87 and ML-KEM-1024 registration
  register   register the ML-DSA-87 key, then the ML-KEM-1024 key
  rotate     derive the next seal key index and register it
  card       print a freshly signed recipient card (public)
  send       --to <qor1...> --uqor <amount>  hybrid-signed bank send

Options: --rest <url> (default ${DEFAULT_REST})`;

interface KeyFile {
  format: "unveil-dev-keyfile/1";
  mnemonic: string;
  sealIndexes: number[];
}

const { values, positionals } = parseArgs({
  allowPositionals: true,
  options: {
    keyfile: { type: "string" },
    rest: { type: "string", default: DEFAULT_REST },
    to: { type: "string" },
    uqor: { type: "string" },
  },
});
const command = positionals[0];
const rest = values.rest as string;

function fail(message: string, code = 1): never {
  console.error(message);
  process.exit(code);
}

function load(path: string): { file: KeyFile; account: DedicatedAccount } {
  const file = JSON.parse(readFileSync(path, "utf8")) as KeyFile;
  if (file.format !== "unveil-dev-keyfile/1") fail("unknown key file format");
  return { file, account: accountFromMnemonic(file.mnemonic, file.sealIndexes) };
}

function save(path: string, file: KeyFile): void {
  writeFileSync(path, JSON.stringify(file, null, 2), { mode: 0o600 });
  chmodSync(path, 0o600);
}

async function status(account: DedicatedAccount) {
  const [state, bal, pq, kem] = await Promise.all([
    accountState(rest, account.address),
    balance(rest, account.address),
    pqStatus(rest, account.address),
    kemStatus(rest, account.address),
  ]);
  const current = account.sealKeys.get(account.currentSealIndex);
  return {
    address: account.address,
    funded: state.exists,
    balanceUqor: bal.toString(),
    mldsa: { registered: pq.registered, possessionProven: pq.possessionProven ?? false, keyType: pq.keyType },
    mlkem: {
      registered: kem.registered,
      algorithmId: kem.algorithmId,
      registeredHeight: kem.registeredHeight?.toString(),
      matchesCurrentSealKey: !!kem.publicKey && !!current && toHex(kem.publicKey) === toHex(current.mlkemPublicKey),
      fingerprint: kem.publicKey ? sha3Hex(kem.publicKey) : null,
    },
    sealIndex: account.currentSealIndex,
  };
}

async function main() {
  if (!command || !values.keyfile) fail(USAGE, 64);
  const block = await assertDiana(rest);
  if (block.chainId === MAINNET_CHAIN_ID) fail("refusing to run against mainnet");
  const path = values.keyfile as string;

  if (command === "new") {
    if (existsSync(path)) fail(`${path} already exists; refusing to overwrite a key file`);
    const file: KeyFile = { format: "unveil-dev-keyfile/1", mnemonic: newMnemonic(), sealIndexes: [0] };
    save(path, file);
    console.log(JSON.stringify({ address: accountFromMnemonic(file.mnemonic).address, keyfile: path }, null, 2));
    return;
  }

  const { file, account } = load(path);
  switch (command) {
    case "status":
      console.log(JSON.stringify(await status(account), null, 2));
      return;
    case "register": {
      const pq = await pqStatus(rest, account.address);
      if (!pq.registered) {
        const res = await registerPqKey(rest, account);
        const committed = await waitForCommit(rest, res.txhash);
        console.log(`ML-DSA-87 registered: ${res.txhash} height ${committed.height} code ${committed.code}`);
      } else console.log("ML-DSA-87 already registered");
      const s = await status(account);
      if (!s.mlkem.matchesCurrentSealKey) {
        const res = await registerKemKey(rest, account);
        const committed = await waitForCommit(rest, res.txhash);
        console.log(`ML-KEM-1024 registered: ${res.txhash} height ${committed.height} code ${committed.code}`);
      } else console.log("ML-KEM-1024 key already current");
      console.log(JSON.stringify(await status(account), null, 2));
      return;
    }
    case "rotate": {
      const next = account.currentSealIndex + 1;
      const rotated = withSealIndex(account, next);
      const res = await registerKemKey(rest, rotated);
      const committed = await waitForCommit(rest, res.txhash);
      save(path, { ...file, sealIndexes: [...file.sealIndexes, next] });
      console.log(`rotated to seal index ${next}: ${res.txhash} height ${committed.height}`);
      return;
    }
    case "card": {
      const card = issueCard(account);
      console.log(JSON.stringify({ card, cardDigest: cardDigest(card) }, null, 2));
      return;
    }
    case "send": {
      if (!values.to || !values.uqor) fail("send needs --to and --uqor", 64);
      const res = await sendTokens(rest, account, values.to as string, BigInt(values.uqor as string));
      const committed = await waitForCommit(rest, res.txhash);
      console.log(`sent: ${res.txhash} height ${committed.height} code ${committed.code}`);
      return;
    }
    default:
      fail(USAGE, 64);
  }
}

main().catch((err: unknown) => fail(`error: ${(err as Error).message}`));
