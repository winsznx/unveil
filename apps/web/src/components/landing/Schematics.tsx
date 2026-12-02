import type { ReactElement } from "react";

/** Small schematics of the real data flow. Not screenshots and not decoration. */
export function OfficeSchematic(): ReactElement {
  return (
    <svg viewBox="0 0 240 120" role="img" aria-label="An office roster lists signed recipient keys" className="h-auto w-full">
      <rect x="8" y="10" width="224" height="100" rx="10" fill="#FFFFFF" stroke="#DCE3E9" />
      <text x="22" y="32" fontSize="11" fontWeight="600" fill="#14232E">Signed roster · seq 3</text>
      {["Intake officer", "Reviewer", "Recovery"].map((r, i) => (
        <g key={r} transform={`translate(22 ${46 + i * 20})`}>
          <rect width="10" height="10" rx="2" fill={i < 2 ? "#145B53" : "#7D8F9C"} />
          <text x="18" y="9" fontSize="10" fill="#14232E">{r}</text>
          <text x="118" y="9" fontSize="9" fill="#526575" fontFamily="ui-monospace, monospace">ML-KEM-1024 ✓</text>
        </g>
      ))}
    </svg>
  );
}

export function SealSchematic(): ReactElement {
  return (
    <svg viewBox="0 0 240 120" role="img" aria-label="Form and files become one encrypted envelope before upload" className="h-auto w-full">
      <rect x="8" y="20" width="70" height="84" rx="8" fill="#FFFFFF" stroke="#DCE3E9" />
      <text x="18" y="40" fontSize="9" fill="#526575">manifest</text>
      <rect x="18" y="48" width="48" height="5" rx="2" fill="#DCE3E9" />
      <rect x="18" y="58" width="40" height="5" rx="2" fill="#DCE3E9" />
      <text x="18" y="82" fontSize="9" fill="#526575">files/…</text>
      <path d="M86 62h40" stroke="#145B53" strokeWidth="2" markerEnd="url(#a)" />
      <defs>
        <marker id="a" viewBox="0 0 8 8" refX="6" refY="4" markerWidth="8" markerHeight="8" orient="auto">
          <path d="M0 0l8 4-8 4z" fill="#145B53" />
        </marker>
      </defs>
      <rect x="134" y="30" width="98" height="64" rx="10" fill="#E5F0EE" stroke="#145B53" />
      <text x="146" y="54" fontSize="10" fontWeight="600" fill="#145B53">Hybrid envelope</text>
      <text x="146" y="70" fontSize="9" fill="#14232E">ML-KEM-1024</text>
      <text x="146" y="83" fontSize="9" fill="#14232E">+ X25519</text>
    </svg>
  );
}

export function AckSchematic(): ReactElement {
  return (
    <svg viewBox="0 0 240 120" role="img" aria-label="An acknowledgement signs one version digest and is anchored on Diana" className="h-auto w-full">
      <rect x="8" y="14" width="224" height="40" rx="8" fill="#FFFFFF" stroke="#DCE3E9" />
      <text x="20" y="31" fontSize="10" fontWeight="600" fill="#14232E">Version 2</text>
      <text x="20" y="45" fontSize="9" fill="#526575" fontFamily="ui-monospace, monospace">digest 7f3e…c91a</text>
      <rect x="152" y="24" width="70" height="20" rx="10" fill="#E4F1EA" />
      <text x="162" y="38" fontSize="9" fontWeight="600" fill="#176B46">Acknowledged</text>
      <rect x="8" y="66" width="224" height="40" rx="8" fill="#F7F8FA" stroke="#DCE3E9" />
      <text x="20" y="84" fontSize="9" fill="#14232E">Signed: ML-DSA-87 + secp256k1</text>
      <text x="20" y="98" fontSize="9" fill="#526575">Anchored on Diana at a block height</text>
    </svg>
  );
}
