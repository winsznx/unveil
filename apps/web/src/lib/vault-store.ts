import { parseVaultFile, type VaultFile } from "@unveil/crypto";
import { del, get, set } from "idb-keyval";

/** Only the encrypted vault is persisted. The passphrase and keys never touch storage. */
const key = (qorexAddress: string) => `unveil:vault:${qorexAddress}`;
const pendingKey = (operationId: string) => `unveil:pending:${operationId}`;

export async function loadVault(qorexAddress: string): Promise<VaultFile | undefined> {
  const text = await get<string>(key(qorexAddress));
  return text ? parseVaultFile(text) : undefined;
}

export async function storeVault(qorexAddress: string, vault: VaultFile): Promise<void> {
  await set(key(qorexAddress), JSON.stringify(vault));
}

export async function removeVault(qorexAddress: string): Promise<void> {
  await del(key(qorexAddress));
}

export async function rememberPending(operationId: string, value: unknown): Promise<void> {
  const prev = (await get<Record<string, unknown>>(pendingKey(operationId))) ?? {};
  await set(pendingKey(operationId), { ...prev, ...(value as object), savedAt: new Date().toISOString() });
}

export function downloadText(filename: string, text: string, type = "application/json") {
  downloadBytes(filename, new TextEncoder().encode(text), type);
}

export function downloadBytes(filename: string, bytes: Uint8Array, type = "application/octet-stream") {
  const url = URL.createObjectURL(new Blob([bytes as BlobPart], { type }));
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  a.rel = "noopener";
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
