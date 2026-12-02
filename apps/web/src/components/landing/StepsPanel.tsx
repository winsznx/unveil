"use client";

import { useState, type ReactElement } from "react";

const STEPS = [
  {
    title: "Choose your research office",
    description: "Pick an office whose signed roster lists its authorized recipients. Their encryption keys are read from QoreChain before anything is sealed.",
    stat: "2",
    statLabel: "keys checked per recipient: ML-KEM-1024 and ML-DSA-87",
    note: "A missing or mismatched recipient card stops the submission",
  },
  {
    title: "Encrypt and submit on your device",
    description: "The form and attachments become one package, sealed in your browser. The service stores only the envelope.",
    stat: "0",
    statLabel: "readable fields, filenames or files sent to the service",
    note: "Hybrid ML-KEM-1024 and X25519 through QoreSeal",
  },
  {
    title: "Receive an acknowledgement for that version.",
    description: "A reviewer opens the exact version, checks every digest and signs a receipt that is anchored on Diana.",
    stat: "1",
    statLabel: "version covered by each acknowledgement",
    note: "A revision gets a new digest and needs its own receipt",
  },
  {
    title: "Verify it without trusting us",
    description: "Anyone with the receipt can check the signatures, the office roster and the chain transactions, and compare a local file.",
    stat: "4",
    statLabel: "verdicts: valid, invalid, inconclusive, not checked",
    note: "Nothing is uploaded to verify a receipt",
  },
];

export function StepsPanel(): ReactElement {
  const [active, setActive] = useState(1);
  const current = STEPS[active] ?? STEPS[0]!;
  return (
    <div className="m-solutions-panel">
      <div className="m-step-list" aria-label="From invention to acknowledgement">
        {STEPS.map((step, index) => (
          <button
            key={step.title}
            type="button"
            aria-pressed={active === index}
            aria-controls="steps-art"
            onClick={() => setActive(index)}
            className={`m-step ${active === index ? "is-active" : ""}`}
          >
            <span className="m-step-number" aria-hidden="true">
              {String(index + 1).padStart(2, "0")}
            </span>
            <span>
              <strong>{step.title}</strong>
              <small>{step.description}</small>
            </span>
          </button>
        ))}
      </div>
      <div id="steps-art" className="m-solutions-art m-art-cool" aria-live="polite">
        <div className="m-glass-stat">
          <strong>{current.stat}</strong>
          <span>{current.statLabel}</span>
          <span className="m-glass-note">{current.note}</span>
        </div>
      </div>
    </div>
  );
}
