/**
 * Create the two HCS topics (verdicts, books). Submit key = Naysayer key, so only Naysayer can write.
 * Posts one "hello" message to each so both topics have >= 1 message (Day-1 exit criterion).
 */
import { TopicCreateTransaction, TopicMessageSubmitTransaction, TopicId } from "@hiero-ledger/sdk";
import { encodeHcs } from "@naysayer/core";
import { readDeployments, sdkClient, sdkKey, writeDeployments } from "./lib/env.js";

async function main() {
  const d = readDeployments();
  if (d.topics) return console.log("topics exist:", d.topics);
  const client = sdkClient("NAYSAYER");
  const key = sdkKey("NAYSAYER").publicKey;
  const ids: Record<string, string> = {};
  for (const name of ["verdicts", "books"]) {
    const tx = await new TopicCreateTransaction()
      .setTopicMemo(`naysayer:${name}:v1`)
      .setSubmitKey(key)
      .setAdminKey(key)
      .execute(client);
    const rc = await tx.getReceipt(client);
    ids[name] = rc.topicId!.toString();
    console.log(`topic ${name}: ${ids[name]} tx ${tx.transactionId}`);
  }
  writeDeployments({ topics: { verdicts: ids.verdicts!, books: ids.books! } });
  const hello = await new TopicMessageSubmitTransaction()
    .setTopicId(TopicId.fromString(ids.books!))
    .setMessage(encodeHcs({ v: 1, t: "hello", note: "naysayer books v1: revenue and cost lines; ext:false lines are internal and never counted as revenue" }))
    .execute(client);
  const hrc = await hello.getReceipt(client);
  console.log(`books hello seq ${hrc.topicSequenceNumber}`);
  client.close();
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
