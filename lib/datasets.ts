// Private dataset catalogue: buyers see name, description and price only.
// Rows never leave the server; buyers pay per question and receive an AI
// insight from the enclave, never the raw dataset.
export type DatasetMeta = { id: string; name: string; category: string; description: string; records: string; price: string; sampleQuestions: string[] };
export const DATASETS: DatasetMeta[] = [
  { id: "security-research", name: "Smart Contract Audit Findings", category: "Security Research", description: "Audited findings across DeFi protocols: vulnerability classes, severity, exploit paths, losses and remediation outcomes.", records: "1,240 findings", price: "0.002", sampleQuestions: ["Which vulnerability class causes the most critical findings?", "What should a lending protocol audit first?"] },
  { id: "wallet-labels", name: "Onchain Wallet Labels & Clusters", category: "Onchain Intelligence", description: "Labelled wallets and entity clusters: market makers, funds, bridges, mixers, exploiters and dormant whale cohorts.", records: "2.4M wallets", price: "0.003", sampleQuestions: ["Which entity clusters accumulated before the last rally?", "How are dormant whale wallets behaving this quarter?"] },
  { id: "mev", name: "MEV Extraction & Searcher Behaviour", category: "Market Structure", description: "Sandwich, arbitrage and liquidation extraction by searcher, pool and chain, with victim loss estimates.", records: "890K transactions", price: "0.0025", sampleQuestions: ["Which pools leak the most to sandwich attacks?", "Who are the dominant liquidation searchers?"] },
  { id: "sybil", name: "Airdrop Sybil & Farming Clusters", category: "Growth Integrity", description: "Sybil cluster fingerprints from major airdrops: funding trees, timing patterns and eligibility leakage rates.", records: "640K addresses", price: "0.002", sampleQuestions: ["What fingerprint catches most sybil clusters?", "How much of a typical airdrop leaks to farmers?"] },
  { id: "unlocks", name: "Token Unlocks & Insider Selling", category: "Tokenomics", description: "Unlock schedules matched to post-unlock exchange inflows and price impact across 180 tokens.", records: "180 tokens", price: "0.002", sampleQuestions: ["How much price impact follows a 5% supply unlock?", "Which unlock types trigger the most insider selling?"] },
  { id: "exchange-flows", name: "Exchange Inflow / Outflow Signals", category: "Market Signals", description: "Labelled exchange flows by asset and cohort, with historical signal accuracy for major moves.", records: "5 years of flows", price: "0.0025", sampleQuestions: ["Do stablecoin inflows still predict rallies?", "Which cohort's exchange deposits precede dumps?"] },
  { id: "bridge-exploits", name: "Bridge & Cross-Chain Exploit Database", category: "Security Research", description: "Every major bridge exploit: root cause, validator setup, detection lag and recovery rate.", records: "96 incidents", price: "0.0015", sampleQuestions: ["What root cause dominates bridge exploits?", "How fast are bridge hacks usually detected?"] },
  { id: "governance", name: "DAO Governance & Delegate Voting", category: "Governance", description: "Delegate voting records, quorum failures, whale override events and proposal outcomes across major DAOs.", records: "42 DAOs", price: "0.0015", sampleQuestions: ["How often do whales override delegate votes?", "Which DAOs fail quorum most?"] },
];

// Server-only contents (demo aggregates). Never import this into client code.
export const DATASET_ROWS: Record<string, { columns: string[]; rows: string[][] }> = {
  "security-research": { columns: ["finding", "protocol_type", "severity", "vuln_class", "loss_usd", "remediation"], rows: [
    ["Reentrancy in withdraw", "lending", "critical", "reentrancy", "4200000", "checks-effects-interactions"],
    ["Oracle price manipulation", "dex", "critical", "oracle", "9800000", "twap + circuit breaker"],
    ["Missing access control on mint", "token", "critical", "access-control", "1500000", "role-based mint"],
    ["Flash loan governance attack", "dao", "high", "governance", "6700000", "snapshot voting delay"],
    ["Unchecked external call", "vault", "high", "external-call", "830000", "return value checks"],
    ["Signature replay across chains", "bridge", "critical", "signature", "12000000", "chainid in domain separator"],
    ["Rounding error drains pool", "amm", "medium", "math", "210000", "round against user"],
    ["Centralised admin key", "lending", "high", "centralisation", "0", "multisig + timelock"],
  ]},
  "wallet-labels": { columns: ["cluster", "entity_type", "wallets", "net_flow_90d_usd", "behaviour"], rows: [
    ["MM cluster A", "market maker", "340", "125000000", "accumulating"],
    ["Fund cohort 7", "fund", "1200", "480000000", "accumulating"],
    ["Dormant whales 2017", "whale", "860", "-92000000", "distributing"],
    ["Bridge relayers", "bridge", "210", "34000000", "neutral"],
    ["Exploiter-linked", "exploiter", "95", "-18000000", "mixing"],
  ]},
  "mev": { columns: ["pool_type", "attack", "monthly_extraction_usd", "victim_loss_pct", "top_searcher_share_pct"], rows: [
    ["volatile AMM", "sandwich", "8400000", "0.42", "38"],
    ["stable AMM", "arbitrage", "2100000", "0.03", "51"],
    ["lending", "liquidation", "5600000", "1.8", "44"],
    ["perps", "oracle frontrun", "3900000", "0.67", "29"],
  ]},
  "sybil": { columns: ["airdrop_type", "sybil_share_pct", "top_fingerprint", "detection_rate_pct"], rows: [
    ["points program", "34", "common funding source", "71"],
    ["testnet tasks", "47", "timing synchrony", "63"],
    ["social quests", "28", "device fingerprint overlap", "58"],
    ["liquidity mining", "19", "amount patterning", "66"],
  ]},
  "unlocks": { columns: ["unlock_type", "supply_pct", "exchange_inflow_7d_pct", "price_impact_14d_pct"], rows: [
    ["team cliff", "8", "22", "-14.2"],
    ["investor linear", "3", "9", "-4.1"],
    ["ecosystem grants", "5", "4", "-2.3"],
    ["treasury", "6", "12", "-7.8"],
  ]},
  "exchange-flows": { columns: ["signal", "cohort", "accuracy_pct", "lead_time_days", "asset"], rows: [
    ["stablecoin inflow spike", "all", "68", "6", "BTC"],
    ["whale deposit to exchange", "whale", "74", "2", "ETH"],
    ["retail withdrawal wave", "retail", "57", "11", "BTC"],
    ["miner outflow drop", "miner", "63", "9", "BTC"],
  ]},
  "bridge-exploits": { columns: ["incident_type", "root_cause", "loss_usd", "detection_lag_hours", "recovery_pct"], rows: [
    ["validator compromise", "key management", "624000000", "5", "12"],
    ["signature verification bug", "code", "326000000", "1", "0"],
    ["relayer spoofing", "infrastructure", "190000000", "9", "31"],
    ["oracle manipulation", "design", "120000000", "2", "8"],
  ]},
  "governance": { columns: ["dao_type", "quorum_fail_pct", "whale_override_pct", "delegate_participation_pct"], rows: [
    ["defi lending", "18", "9", "72"],
    ["dex", "24", "14", "61"],
    ["l2", "11", "6", "80"],
    ["gaming", "37", "21", "44"],
  ]},
};
