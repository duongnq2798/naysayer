import { AccountId, Client, PrivateKey, TopicId, TopicMessageSubmitTransaction } from "@hiero-ledger/sdk";
import { privateKeyToAccount } from "viem/accounts";
import type { Address, Hex } from "viem";
import { encodeHcs, verdictDomain, verdictTypes, type Verdict, CHAIN_IDS } from "@naysayer/core";

export type HcsReceipt = { topic: string; seq: number; txId: string };

/** Writes to Naysayer's HCS topics (submit key = Naysayer key). Retries 3x, then throws (caller returns 503, no settle). */
export class HcsWriter {
  private client: Client;
  constructor(accountId: string, ecdsaHex: string) {
    this.client = Client.forTestnet();
    this.client.setOperator(AccountId.fromString(accountId), PrivateKey.fromStringECDSA(ecdsaHex.replace(/^0x/, "")));
  }

  async submit(topic: string, msg: unknown): Promise<HcsReceipt> {
    const body = encodeHcs(msg);
    let last: unknown;
    for (let i = 0; i < 3; i++) {
      try {
        const tx = await new TopicMessageSubmitTransaction().setTopicId(TopicId.fromString(topic)).setMessage(body).execute(this.client);
        const rc = await tx.getReceipt(this.client);
        return { topic, seq: Number(rc.topicSequenceNumber), txId: tx.transactionId.toString() };
      } catch (e) {
        last = e;
        await new Promise((r) => setTimeout(r, 500 * (i + 1)));
      }
    }
    throw new Error(`HCS submit failed: ${(last as Error)?.message}`);
  }

  close() {
    this.client.close();
  }
}

/** Signs EIP-712 verdicts with Naysayer's dedicated verdict key (not the payment key). */
export class VerdictSigner {
  private account;
  constructor(pk: Hex) {
    this.account = privateKeyToAccount(pk);
  }
  get address(): Address {
    return this.account.address;
  }
  sign(chain: keyof typeof CHAIN_IDS, vault: Address, v: Verdict): Promise<Hex> {
    return this.account.signTypedData({ domain: verdictDomain(chain, vault), types: verdictTypes, primaryType: "Verdict", message: v });
  }
}

/** "0.0.123" -> 123n */
export function topicNum(topic: string): bigint {
  return BigInt(topic.split(".")[2]!);
}
