// Private dataset catalogue: what buyers see is name, description and price.
// The rows themselves never leave the server; buyers pay per question and
// receive an AI insight from the enclave, never the raw dataset.
export type DatasetMeta = { id: string; name: string; category: string; description: string; records: string; price: string; sampleQuestions: string[] };
export const DATASETS: DatasetMeta[] = [
  { id: "security-research", name: "Smart Contract Security Research", category: "Security", description: "Audited findings across DeFi protocols: vulnerability classes, severity, exploit patterns and remediation outcomes.", records: "1,240 findings", price: "0.002", sampleQuestions: ["Which vulnerability class causes the most critical findings?", "What should a lending protocol audit first?"] },
  { id: "nigeria-land-prices", name: "Nigeria Land Price Intelligence", category: "Real Estate", description: "Verified land transactions and asking prices across Lagos, Abuja, Port Harcourt and emerging corridors, with title type.", records: "3,860 transactions", price: "0.002", sampleQuestions: ["Where is land appreciating fastest with clean title?", "What does a plot in Ibeju-Lekki really sell for?"] },
  { id: "campus-spending", name: "Campus Student Spending Patterns", category: "Consumer", description: "How Nigerian university students spend monthly: food, transport, data, betting, fashion — by campus and income band.", records: "9,400 students", price: "0.001", sampleQuestions: ["What do students spend most on after food?", "Which campus has the highest data spend?"] },
  { id: "sme-credit", name: "SME Trade Credit Behaviour", category: "Finance", description: "Repayment behaviour of small shops buying stock on credit: default signals, seasonality and supplier terms.", records: "2,150 shops", price: "0.002", sampleQuestions: ["What predicts a shop defaulting on supplier credit?", "Which trade categories repay fastest?"] },
  { id: "crypto-community", name: "Web3 Community Growth Data", category: "Web3", description: "Community metrics from 300+ crypto projects: moderator activity, shill campaign results, retention after airdrops.", records: "312 projects", price: "0.0015", sampleQuestions: ["What actually keeps a community alive after TGE?", "Do paid shill campaigns retain users?"] },
  { id: "transport-routes", name: "Intercity Transport Demand", category: "Mobility", description: "Route demand, fares and seasonality for Nigerian intercity travel, including festive spikes.", records: "540 routes", price: "0.001", sampleQuestions: ["Which routes spike most in December?", "Where are fares rising fastest?"] },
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
  "nigeria-land-prices": { columns: ["area", "city", "price_per_plot_ngn", "title", "yoy_growth_pct", "risk"], rows: [
    ["Ibeju-Lekki", "Lagos", "18000000", "C of O", "22", "low"],
    ["Epe", "Lagos", "9500000", "registered survey", "31", "medium"],
    ["Guzape", "Abuja", "85000000", "C of O", "14", "low"],
    ["Lugbe", "Abuja", "22000000", "C of O", "18", "low"],
    ["Igwuruta", "Port Harcourt", "12000000", "deed of assignment", "16", "medium"],
    ["Mowe", "Ogun", "6500000", "excision", "27", "medium"],
    ["Ajah", "Lagos", "45000000", "governor consent", "12", "low"],
    ["Kuje", "Abuja", "8000000", "right of occupancy", "24", "medium"],
  ]},
  "campus-spending": { columns: ["campus", "food_ngn", "transport_ngn", "data_ngn", "betting_ngn", "fashion_ngn"], rows: [
    ["UNILAG", "45000", "18000", "9000", "6000", "15000"],
    ["AE-FUNAI", "28000", "7000", "6000", "4000", "8000"],
    ["UI Ibadan", "35000", "10000", "7500", "5000", "11000"],
    ["ABU Zaria", "30000", "8000", "6500", "2500", "9000"],
    ["UNN", "32000", "9000", "7000", "5500", "10000"],
  ]},
  "sme-credit": { columns: ["trade", "avg_credit_days", "default_rate_pct", "best_predictor", "seasonality"], rows: [
    ["provisions", "14", "4.2", "daily sales consistency", "festive spike"],
    ["electronics", "30", "9.8", "inventory turnover", "ember months"],
    ["fashion", "21", "7.5", "repeat customer share", "festive spike"],
    ["building materials", "45", "6.1", "project pipeline", "dry season"],
    ["pharmacy", "14", "2.3", "prescription volume", "rainy season"],
  ]},
  "crypto-community": { columns: ["project_type", "mod_hours_week", "shill_campaign", "retention_90d_pct", "airdrop"], rows: [
    ["defi", "40", "yes", "18", "yes"],
    ["defi", "40", "no", "31", "no"],
    ["gaming", "25", "yes", "12", "yes"],
    ["nft", "30", "yes", "9", "yes"],
    ["infra", "20", "no", "44", "no"],
    ["meme", "60", "yes", "6", "no"],
  ]},
  "transport-routes": { columns: ["route", "base_fare_ngn", "december_fare_ngn", "demand_growth_pct"], rows: [
    ["Lagos-Abuja", "35000", "55000", "18"],
    ["Lagos-Onitsha", "28000", "48000", "22"],
    ["Abuja-Jos", "15000", "22000", "9"],
    ["PH-Enugu", "18000", "30000", "14"],
    ["Lagos-Ibadan", "6000", "9000", "11"],
  ]},
};
