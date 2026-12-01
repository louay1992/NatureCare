import { test } from "node:test";
import assert from "node:assert/strict";
import { validatePeerProof, peerProofMaxBytes } from "../src/domain/peer-proofs.ts";
test("optional delivery evidence requires a known safe type and a bounded verified size", () => {
  assert.equal(validatePeerProof({ name: " proof.pdf ", mimeType: "application/pdf", size: 100 }).name, "proof.pdf");
  for (const file of [{ name: "x.html", mimeType: "text/html", size: 1 }, { name: "x.png", mimeType: "image/png", size: peerProofMaxBytes + 1 },
    { name: "x.png", mimeType: "image/png" }, { name: "x\n.png", mimeType: "image/png", size: 1 }]) assert.throws(() => validatePeerProof(file));
});
