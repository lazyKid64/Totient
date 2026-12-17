import { CHAIN_ID } from "./config";

// GitHub repo identity (realm totient/repo). A workflow asks GitHub for a
// token whose audience names the chain and the one release it records.

export const NAME_RE = /^[A-Za-z0-9._-]{1,64}$/;
export const DIGEST_RE = /^[0-9a-f]{64}$/;

/** The audience for a release (realm Audience("", ReleaseAction(...))). */
export function releaseAudience(name: string, digest: string, chain = CHAIN_ID): string {
  return `totient-repo|${chain}||totient:release:${name}:${digest}`;
}

export function workflow(site: string, chain = CHAIN_ID): string {
  return `name: release
on:
  push:
    tags: ["v*"]
permissions:
  contents: read
  id-token: write # lets GitHub sign a token for this run
jobs:
  release:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v4
      - run: git archive --format=tar -o app.tar HEAD # your build
      - name: Record the release on chain
        run: |
          NAME="$GITHUB_REF_NAME"
          DIGEST=$(sha256sum app.tar | cut -d' ' -f1)
          AUD="totient-repo|${chain}||totient:release:$NAME:$DIGEST"
          TOKEN=$(curl -sSfG "$ACTIONS_ID_TOKEN_REQUEST_URL" \\
            -H "Authorization: bearer $ACTIONS_ID_TOKEN_REQUEST_TOKEN" \\
            --data-urlencode "audience=$AUD" | jq -r .value)
          jq -n --arg token "$TOKEN" --arg name "$NAME" --arg digest "$DIGEST" '$ARGS.named' |
            curl -sS --fail-with-body ${site}/api/repo -H "content-type: application/json" -d @-
`;
}
