# Idea flow: Test Impact for Jira (draft)

## End-to-end flow
```mermaid
flowchart TD
  subgraph SRC["Real test source"]
    ESHOP["dotnet/eShop tests<br/>(Playwright + API tests)"] --> CI["GitHub Actions run<br/>(repeated runs)"]
    CI --> REP["Report file<br/>Playwright JSON or JUnit XML"]
  end

  REP -->|"HTTP POST + secret"| WT["Forge web trigger"]
  REP -.->|"manual upload"| UI["Upload form in Jira"]
  UI --> PARSE
  WT --> PARSE["Parse + normalize<br/>test, status, retries, error"]

  PARSE --> SIG["Error signature<br/>(normalized message + top frame)"]
  SIG --> STORE[("Forge storage<br/>Run / TestResult / TestStats / Cluster / IssueLink")]
  PARSE --> STORE

  STORE --> FLAKE{"Passed after retry<br/>or flip-flops across runs?"}
  FLAKE -->|yes| F["Flaky: flake score up"]
  FLAKE -->|"fails consistently after a commit"| R["Likely regression"]

  F --> VIEWS
  R --> VIEWS
  subgraph VIEWS["What the user sees in Jira"]
    P["Issue panel:<br/>linked tests, flake score, last failures"]
    PP["Project page:<br/>Runs -> Executions -> Test history, clusters"]
  end

  STORE --> AG["Rovo agent + actions<br/>(bonus target)"]
  AG --> Q["'What is blocking release 2.4?'"]
  Q --> ANS["Answer: real regressions vs known flaky,<br/>with linked Jira issues"]
```

## How the pieces map to Zephyr-style structure
```mermaid
flowchart LR
  A["Project"] --> B["Run (cycle)<br/>one CI upload"]
  B --> C["Execution<br/>one test in that run"]
  C --> D["Test<br/>history, flake score,<br/>error cluster"]
  D --> E["Jira issue link"]
```

## Cut order (first to last)
```mermaid
flowchart LR
  c1["rovo:mcp + Marketplace"] --> c2["Quarantine + retention job"] --> c3["Manual cluster linking"] --> c4["Project page"] --> c5["Agent"]
```
Never cut: the demo video, real ingestion.
