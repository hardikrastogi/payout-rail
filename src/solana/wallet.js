import { Connection, Keypair, Transaction, VersionedTransaction } from "@solana/web3.js";
import bs58 from "bs58";
import { config } from "../config.js";

let keypair;
function getKeypair() {
  if (keypair) return keypair;
  if (!config.solana.privateKey) {
    throw new Error(
      "SOLANA_PRIVATE_KEY is not set in .env — add the base58 secret key of the wallet that should pay for and sign transfers."
    );
  }
  keypair = Keypair.fromSecretKey(bs58.decode(config.solana.privateKey));
  return keypair;
}

export function getPublicKey() {
  return getKeypair().publicKey.toBase58();
}

const connection = new Connection(config.solana.rpcUrl, "confirmed");

/**
 * Deserialize a base64 tx. MultiHopper mixes legacy Transactions (orchestratorInitTx)
 * and VersionedTransactions (everything else) in the same bundle, so we detect which.
 */
function deserialize(base64) {
  const bytes = Buffer.from(base64, "base64");
  try {
    return { kind: "versioned", tx: VersionedTransaction.deserialize(bytes) };
  } catch {
    return { kind: "legacy", tx: Transaction.from(bytes) };
  }
}

/**
 * Sign and broadcast one base64 transaction, then wait for on-chain confirmation.
 * Returns the base58 signature — exactly what MultiHopper's confirm-broadcast expects.
 *
 * recentBlockhash/lastValidBlockHeight come from the /prepare response and are shared
 * across the whole bundle.
 */
export async function signAndSend(base64, { recentBlockhash, lastValidBlockHeight }) {
  const kp = getKeypair();
  const { kind, tx } = deserialize(base64);

  let signature;
  if (kind === "versioned") {
    tx.sign([kp]);
    signature = await connection.sendRawTransaction(tx.serialize(), {
      skipPreflight: false,
    });
  } else {
    tx.partialSign(kp);
    signature = await connection.sendRawTransaction(tx.serialize(), {
      skipPreflight: false,
    });
  }

  await connection.confirmTransaction(
    { signature, blockhash: recentBlockhash, lastValidBlockHeight },
    "confirmed"
  );

  return signature;
}

/**
 * Sign and broadcast several base64 txs of the same group IN ORDER, waiting for each
 * to confirm before moving to the next. Returns the array of base58 signatures.
 */
export async function signAndSendAll(base64List, bundleMeta) {
  const signatures = [];
  for (const base64 of base64List) {
    signatures.push(await signAndSend(base64, bundleMeta));
  }
  return signatures;
}
