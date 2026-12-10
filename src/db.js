import "dotenv/config";
import pg from "pg";

const { Pool } = pg;

const connectionString = process.env.DATABASE_URL;

export const pool = connectionString
  ? new Pool({
      connectionString,
      ssl: connectionString.includes("localhost") ? false : { rejectUnauthorized: false },
    })
  : null;

export async function initDb() {
  if (!pool) {
    console.warn(
      "⚠️  No DATABASE_URL set — transfer history will not be recorded. " +
        "Provision Postgres (e.g. on Railway) and set DATABASE_URL to enable it."
    );
    return;
  }

  await pool.query(`
    CREATE TABLE IF NOT EXISTS transfers (
      id SERIAL PRIMARY KEY,
      transfer_id TEXT UNIQUE NOT NULL,
      wallet_address TEXT NOT NULL,
      recipients JSONB NOT NULL,
      amount_total_lamports BIGINT NOT NULL,
      status TEXT NOT NULL DEFAULT 'pending',
      created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
      updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
    )
  `);

  await pool.query(`
    CREATE INDEX IF NOT EXISTS transfers_wallet_address_idx ON transfers (wallet_address)
  `);

  console.log("Database ready: transfers table present.");
}

export async function recordTransfer({ transferId, walletAddress, recipients, amountTotalLamports }) {
  if (!pool) return;
  await pool.query(
    `INSERT INTO transfers (transfer_id, wallet_address, recipients, amount_total_lamports, status)
     VALUES ($1, $2, $3, $4, 'pending')
     ON CONFLICT (transfer_id) DO NOTHING`,
    [transferId, walletAddress, JSON.stringify(recipients), amountTotalLamports]
  );
}

export async function updateTransferStatus(transferId, status) {
  if (!pool) return;
  await pool.query(
    `UPDATE transfers SET status = $1, updated_at = now() WHERE transfer_id = $2`,
    [status, transferId]
  );
}

export async function listTransfersForWallet(walletAddress) {
  if (!pool) return [];
  const { rows } = await pool.query(
    `SELECT transfer_id, wallet_address, recipients, amount_total_lamports, status, created_at, updated_at
     FROM transfers
     WHERE wallet_address = $1
     ORDER BY created_at DESC
     LIMIT 50`,
    [walletAddress]
  );
  return rows;
}
