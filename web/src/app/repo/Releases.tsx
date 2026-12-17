"use client";

import { useEffect, useState } from "react";
import CodeWindow from "@/components/CodeWindow";
import { REALMS, realmUrl } from "@/lib/config";
import { workflow } from "@/lib/repo";

type Build = {
  repository: string;
  repositoryID: string;
  name: string;
  digest: string;
  ref: string;
  sha: string;
  run: string;
  time: number;
};

const IMPORT = `import "gno.land/r/nym-totient000/totient/repo"

// Deploy runs only for the main branch of one GitHub repository.
func Deploy(cur realm, token, version string) {
	run := repo.Authorize(cross(cur), token, "deploy:"+version)
	if run.RepositoryID != "1489080905" || run.Ref != "refs/heads/main" {
		panic("only our main branch can deploy")
	}
	live = version
}`;

export default function Releases() {
  const [builds, setBuilds] = useState<Build[] | null>(null);
  const [error, setError] = useState("");
  const [file, setFile] = useState("");
  const [digest, setDigest] = useState("");

  useEffect(() => {
    let off = false;
    void fetch("/api/repo")
      .then((r) => r.json())
      .catch(() => null)
      .then((b) => {
        if (off) return;
        if (b?.ok) setBuilds(b.builds);
        else setError(b?.error ?? "Could not load the releases.");
      });
    return () => {
      off = true;
    };
  }, []);

  const hash = async (f: File | undefined) => {
    if (!f) return;
    setDigest("");
    setFile(f.name);
    const d = new Uint8Array(await crypto.subtle.digest("SHA-256", await f.arrayBuffer()));
    setDigest([...d].map((x) => x.toString(16).padStart(2, "0")).join(""));
  };
  const match = digest ? builds?.find((b) => b.digest === digest) : undefined;

  return (
    <div style={{ display: "grid", gap: 24 }}>
      <section className="card">
        <h2 className="hd" style={{ fontSize: 24, margin: 0 }}>
          Check a file
        </h2>
        <p className="muted">Choose a file you downloaded. Your browser hashes it and looks for it below. The file is not uploaded.</p>
        <input type="file" aria-label="File to check" onChange={(e) => void hash(e.target.files?.[0])} />
        {digest && builds && (
          <p className={`notice ${match ? "" : "err"}`} role="status" style={{ marginTop: 16, overflowWrap: "anywhere" }}>
            {match
              ? `${file} is release ${match.name} of ${match.repository}, built from commit ${match.sha.slice(0, 12)}.`
              : `${file} does not match any of the ${builds.length} newest releases.`}
          </p>
        )}
      </section>

      <section className="card">
        <h2 className="hd" style={{ fontSize: 24, margin: 0 }}>
          Releases on chain
        </h2>
        {error && <p className="notice err">{error}</p>}
        {!error && !builds && <p className="muted">Loading releases from chain…</p>}
        {builds?.length === 0 && <p className="muted">No releases yet. Use the workflow below to record the first one.</p>}
        <ul style={{ listStyle: "none", padding: 0, margin: "16px 0 0", display: "grid", gap: 16 }}>
          {builds?.map((b) => (
            <li key={`${b.repositoryID}/${b.name}`} style={{ borderTop: "1px solid var(--line)", paddingTop: 16, minWidth: 0 }}>
              <strong>{b.name}</strong> of {b.repository}
              <div className="muted" style={{ fontSize: 14, overflowWrap: "anywhere" }}>
                <a
                  href={`https://github.com/${b.repository}/commit/${b.sha}`}
                  target="_blank"
                  rel="noreferrer"
                  style={{ textDecoration: "underline" }}
                >
                  Commit {b.sha.slice(0, 12)}
                </a>{" "}
                on {b.ref.replace(/^refs\/(heads|tags)\//, "")},{" "}
                <a
                  href={`https://github.com/${b.repository}/actions/runs/${b.run}`}
                  target="_blank"
                  rel="noreferrer"
                  style={{ textDecoration: "underline" }}
                >
                  see the GitHub run
                </a>
                <div className="mono">{b.digest}</div>
              </div>
            </li>
          ))}
        </ul>
        <p style={{ marginBottom: 0 }}>
          <a href={realmUrl(REALMS.repo)} target="_blank" rel="noreferrer" style={{ textDecoration: "underline" }}>
            Open the contract on gno.land
          </a>
        </p>
      </section>

      <section className="card">
        <h2 className="hd" style={{ fontSize: 24, margin: 0 }}>
          Use it in your repository
        </h2>
        <p className="muted">Add this file and push a tag such as v1.0.0. There are no secrets to set up.</p>
        <CodeWindow code={workflow("https://totient-phi.vercel.app")} file="release.yml" path=".github/workflows" />
        <p className="muted" style={{ marginTop: 24 }}>
          Your own realm can also accept a repository directly:
        </p>
        <CodeWindow code={IMPORT} file="deploy.gno" path="gno.land/r/you/app" />
      </section>
    </div>
  );
}
