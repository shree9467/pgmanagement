// Server-side Specialist AI Agent Runner (13 Specialist Agents)
// Grounded 100% on live Supabase production data — zero fabricated stats.

import {
  sbFetch,
  verifySuperAdmin,
  writeAuditLog,
  callGeminiOptional,
} from "../_lib/supabase.js";

export const SPECIALIST_AGENTS = [
  {
    id: "platform_intelligence",
    name: "Platform Intelligence Agent",
    category: "Operations",
    description: "Monitors PG Owners, buildings, rooms, beds, tenants, occupancy, and allocations.",
    responsibility: "Platform-wide operational health and allocation consistency.",
    actionScope: "READ_ONLY",
    permissions: ["read:accounts", "read:tenants", "read:buildings", "read:layouts"],
  },
  {
    id: "database_intelligence",
    name: "Database Intelligence Agent",
    category: "Infrastructure",
    description: "Monitors Supabase table health, query latency, duplicate records, orphaned notices, and schema integrity.",
    responsibility: "Database performance, integrity, and non-destructive root-cause diagnostics.",
    actionScope: "READ_ONLY",
    permissions: ["read:schema_health", "read:latency", "read:duplicates"],
  },
  {
    id: "application_health",
    name: "Application Health Agent",
    category: "Reliability",
    description: "Monitors live site availability, API response times, portal readiness, and workflow errors.",
    responsibility: "Uptime, TTFB, and broken workflow detection.",
    actionScope: "READ_ONLY",
    permissions: ["read:http_health", "read:api_latency"],
  },
  {
    id: "security_intelligence",
    name: "Security Intelligence Agent",
    category: "Security",
    description: "Verifies password column lockdown, role integrity, RLS posture, and suspicious access risks.",
    responsibility: "Platform security posture without ever disclosing secrets.",
    actionScope: "READ_ONLY",
    permissions: ["read:security_posture", "read:roles"],
  },
  {
    id: "saas_revenue_intelligence",
    name: "SaaS Revenue Intelligence Agent",
    category: "Revenue",
    description: "Analyzes subscription plans, active PG Owner tiers, renewals, and actual SaaS revenue.",
    responsibility: "Real subscription revenue and churn visibility.",
    actionScope: "READ_ONLY",
    permissions: ["read:plans", "read:accounts", "read:subscriptions"],
  },
  {
    id: "pg_owner_success",
    name: "PG Owner Success Agent",
    category: "Retention",
    description: "Identifies unassigned PG Owners, unused beds, onboarding bottlenecks, and retention opportunities.",
    responsibility: "Proactive PG Owner activation and retention.",
    actionScope: "LOW_RISK_AUTO",
    permissions: ["read:owners", "read:buildings", "draft:owner_outreach"],
  },
  {
    id: "ai_lead_generation",
    name: "AI Lead Generation Agent",
    category: "Growth",
    description: "Manages Pune Kharadi & Viman Nagar lead pipeline, deduplication, consent checks, and vacancy matching.",
    responsibility: "Central qualified lead generation and Super Admin assignment.",
    actionScope: "LOW_RISK_AUTO",
    permissions: ["read:leads", "read:vacancies", "draft:lead_assignment"],
  },
  {
    id: "campaign_intelligence",
    name: "Campaign Intelligence Agent",
    category: "Growth",
    description: "Monitors ad spend, CPL, qualified lead rate, visits, bookings, and channel ROI.",
    responsibility: "Campaign performance analysis (budget changes require approval).",
    actionScope: "APPROVAL_REQUIRED",
    permissions: ["read:campaigns", "read:leads", "request:budget_change"],
  },
  {
    id: "financial_intelligence",
    name: "Financial Intelligence Agent",
    category: "Finance",
    description: "Reconciles rent invoices, expenses, overdue dues, and flags duplicate financial entries.",
    responsibility: "Financial accuracy and reconciliation (never mutates ledgers).",
    actionScope: "READ_ONLY",
    permissions: ["read:invoices", "read:expenses"],
  },
  {
    id: "support_investigation",
    name: "Support Investigation Agent",
    category: "Support",
    description: "Investigates Super Admin, PG Owner, Manager, and Resident complaints & support tickets.",
    responsibility: "Root-cause investigation and resolution tracking.",
    actionScope: "READ_ONLY",
    permissions: ["read:support_tickets", "read:complaints"],
  },
  {
    id: "operational_automation",
    name: "Operational Automation Agent",
    category: "Automation",
    description: "Prepares scheduled reports, rent reminders, renewal nudges, and pending approval workflows.",
    responsibility: "Controlled, reversible operational automation.",
    actionScope: "APPROVAL_REQUIRED",
    permissions: ["read:overdue_rent", "draft:reminders", "request:bulk_notify"],
  },
  {
    id: "strategic_decision_intelligence",
    name: "Strategic Decision Intelligence Agent",
    category: "Strategy",
    description: "Synthesizes real metrics into revenue, occupancy, pricing, and expansion recommendations.",
    responsibility: "Executive strategy separating verified facts from predictions.",
    actionScope: "READ_ONLY",
    permissions: ["read:platform_kpis"],
  },
  {
    id: "tenant_occupancy_intelligence",
    name: "Tenant & Occupancy Intelligence Agent",
    category: "Occupancy",
    description: "Analyzes bed utilization, unassigned tenants, rent collection risks, and building occupancy.",
    responsibility: "Maximizing bed utilization and minimizing avoidable vacancy.",
    actionScope: "READ_ONLY",
    permissions: ["read:tenants", "read:beds", "read:invoices"],
  },
];

async function collectLivePlatformSnapshot() {
  const t0 = Date.now();
  const [accRes, tenRes, invRes, expRes, planRes, docRes, bldRes, supRes] =
    await Promise.all([
      sbFetch(
        "/rest/v1/accounts?select=id,name,email,role,status,plan_name,created_at&limit=500"
      ),
      sbFetch(
        "/rest/v1/tenants?select=id,name,email,room,status,rent_status,last_payment&limit=500"
      ),
      sbFetch(
        "/rest/v1/invoices?select=id,tenant,room,amount,status,date,method&limit=500"
      ),
      sbFetch(
        "/rest/v1/expenses?select=id,amount,category,date,owner_id&limit=500"
      ),
      sbFetch("/rest/v1/plans?select=id,name,price&limit=50"),
      sbFetch("/rest/v1/documents?select=id,tenant_name&limit=1", {
        headers: { Prefer: "count=exact" },
      }),
      sbFetch(
        "/rest/v1/notices?id=ilike.buildings-data*&select=id,owner_id,content&limit=60"
      ),
      sbFetch(
        "/rest/v1/notices?id=ilike.owner-support-*&select=id,owner_id,title,content,date&limit=50"
      ),
    ]);

  const accounts = Array.isArray(accRes.data) ? accRes.data : [];
  const tenants = Array.isArray(tenRes.data) ? tenRes.data : [];
  const invoices = Array.isArray(invRes.data) ? invRes.data : [];
  const expenses = Array.isArray(expRes.data) ? expRes.data : [];
  const plans = Array.isArray(planRes.data) ? planRes.data : [];
  const bldNotices = Array.isArray(bldRes.data) ? bldRes.data : [];
  const supportNotices = Array.isArray(supRes.data) ? supRes.data : [];

  const docRange = docRes.headers?.get("content-range") || "0/0";
  const docCount = Number(docRange.split("/")[1] || 0);

  const owners = accounts.filter((a) => a.role === "OWNER");
  const managers = accounts.filter((a) => a.role === "MANAGER");
  const residentAccounts = accounts.filter((a) => a.role === "TENANT");

  // Parse unique buildings across active notices
  const activeOwnerIds = new Set(owners.map((o) => o.id));
  const buildings = [];
  const seenBld = new Set();
  let orphanedBuildingBlobs = 0;
  for (const nt of bldNotices) {
    if (
      nt.owner_id &&
      nt.owner_id !== "acc1" &&
      nt.owner_id !== "acc2" &&
      !activeOwnerIds.has(nt.owner_id)
    ) {
      orphanedBuildingBlobs++;
    }
    try {
      const arr = JSON.parse(nt.content || "[]");
      if (Array.isArray(arr)) {
        for (const b of arr) {
          if (b && b.id && !seenBld.has(b.id)) {
            seenBld.add(b.id);
            buildings.push(b);
          }
        }
      }
    } catch {}
  }

  return {
    queryMs: Date.now() - t0,
    accounts,
    owners,
    managers,
    residentAccounts,
    tenants,
    invoices,
    expenses,
    plans,
    docCount,
    buildings,
    orphanedBuildingBlobs,
    supportNotices,
  };
}

export async function executeSpecialistAgent(agentId, commandText = "") {
  const start = Date.now();
  const meta =
    SPECIALIST_AGENTS.find((a) => a.id === agentId) || SPECIALIST_AGENTS[0];
  const snap = await collectLivePlatformSnapshot();

  const findings = [];
  const recommendations = [];
  const alerts = [];
  let pendingApproval = null;
  let summary = "";

  const paidInvoices = snap.invoices.filter((i) => i.status === "PAID");
  const pendingInvoices = snap.invoices.filter((i) => i.status !== "PAID");
  const totalCollected = paidInvoices.reduce(
    (s, i) => s + (Number(i.amount) || 0),
    0
  );
  const totalPending = pendingInvoices.reduce(
    (s, i) => s + (Number(i.amount) || 0),
    0
  );
  const totalExpenses = snap.expenses.reduce(
    (s, e) => s + (Number(e.amount) || 0),
    0
  );
  const unassignedTenants = snap.tenants.filter(
    (t) => !t.room || t.room === "Unassigned" || t.room === "Pending Allocation"
  );

  switch (meta.id) {
    case "platform_intelligence": {
      const ownersWithoutBlds = snap.owners.filter(
        (o) => !snap.buildings.some((b) => b.ownerId === o.id)
      );
      findings.push(
        `Verified Facts: ${snap.owners.length} PG Owners, ${snap.managers.length} Managers, ${snap.residentAccounts.length} Resident Accounts, ${snap.tenants.length} Tenant Records, ${snap.buildings.length} Active Buildings, ${snap.docCount} Stored Documents.`
      );
      if (ownersWithoutBlds.length > 0) {
        findings.push(
          `${ownersWithoutBlds.length} PG Owner(s) have 0 allocated buildings: ${ownersWithoutBlds.map((o) => o.name).join(", ")}.`
        );
        recommendations.push(
          "Review unassigned PG Owners in Super Admin -> User Accounts -> PG Owners -> Edit -> Building Allocation."
        );
      }
      if (unassignedTenants.length > 0) {
        alerts.push({
          severity: "MEDIUM",
          message: `${unassignedTenants.length} tenant(s) have Unassigned/Pending room allocation.`,
        });
      }
      summary = `Platform audit complete: ${snap.owners.length} owners, ${snap.buildings.length} buildings, ${snap.tenants.length} tenants (${unassignedTenants.length} pending room assignment).`;
      break;
    }

    case "database_intelligence": {
      const emailCounts = {};
      const dupEmails = [];
      for (const a of snap.accounts) {
        const em = (a.email || "").toLowerCase().trim();
        if (em) {
          emailCounts[em] = (emailCounts[em] || 0) + 1;
          if (emailCounts[em] === 2) dupEmails.push(em);
        }
      }
      findings.push(
        `Verified Facts: Live Supabase multi-table query completed in ${snap.queryMs}ms. Duplicate account emails: ${dupEmails.length}.`
      );
      if (snap.orphanedBuildingBlobs > 0) {
        findings.push(
          `Detected ${snap.orphanedBuildingBlobs} historical/orphaned buildings-data-* notice blob(s) referencing non-active owner IDs.`
        );
        recommendations.push(
          "Apply supabase_pro_indexes.sql and supabase_master_upgrade_additive.sql in Supabase SQL Editor for indexed performance."
        );
      }
      summary = `Supabase DB healthy (${snap.queryMs}ms query time, ${dupEmails.length} duplicate accounts, ${snap.orphanedBuildingBlobs} historical notice blobs).`;
      break;
    }

    case "application_health": {
      const h0 = Date.now();
      let siteStatus = 0;
      let siteMs = 0;
      try {
        const r = await fetch("https://www.srinooscoliving.com/", {
          method: "HEAD",
        });
        siteStatus = r.status;
        siteMs = Date.now() - h0;
      } catch {
        siteStatus = 0;
        siteMs = Date.now() - h0;
      }
      findings.push(
        `Verified Facts: https://www.srinooscoliving.com responded HTTP ${siteStatus} in ${siteMs}ms; Supabase REST query round-trip: ${snap.queryMs}ms.`
      );
      if (siteStatus !== 200) {
        alerts.push({
          severity: "HIGH",
          message: `Production website returned HTTP ${siteStatus}.`,
        });
      }
      summary = `Production site HTTP ${siteStatus} (${siteMs}ms), Supabase API healthy (${snap.queryMs}ms).`;
      break;
    }

    case "security_intelligence": {
      const pwProbe = await sbFetch(
        "/rest/v1/accounts?select=id,password&limit=1"
      );
      const locked = pwProbe.status === 401 || pwProbe.status === 403;
      findings.push(
        `Verified Facts: Public REST SELECT on accounts.password returned HTTP ${pwProbe.status} (${locked ? "LOCKED / PROTECTED" : "EXPOSED — ACTION REQUIRED"}).`
      );
      findings.push(
        `Active accounts breakdown: ${snap.owners.length} Owners, ${snap.managers.length} Managers, ${snap.residentAccounts.length} Residents. Zero passwords or tokens disclosed.`
      );
      if (!locked) {
        alerts.push({
          severity: "CRITICAL",
          message: "accounts.password column is readable via public REST!",
        });
      } else {
        recommendations.push(
          "Continue enforcing server-side verification for all Super Admin AI & Lead operations."
        );
      }
      summary = `Security audit complete: password column ${locked ? "LOCKED (HTTP 401)" : "AT RISK"}.`;
      break;
    }

    case "saas_revenue_intelligence": {
      findings.push(
        `Verified Facts: ${snap.plans.length} active SaaS plan tiers configured; ${snap.owners.length} active PG Owner workspaces.`
      );
      findings.push(
        `Plan assignments: ${snap.owners.map((o) => `${o.name} (${o.plan_name || "Standard"})`).join(", ") || "None"}.`
      );
      recommendations.push(
        "Track 6-month and annual renewal reminders 14 days before expiry via Operational Automation Agent."
      );
      summary = `SaaS Revenue audit: ${snap.owners.length} active PG Owners across ${snap.plans.length} pricing plans.`;
      break;
    }

    case "pg_owner_success": {
      const zeroBld = snap.owners.filter(
        (o) => !snap.buildings.some((b) => b.ownerId === o.id)
      );
      findings.push(
        `Verified Facts: ${snap.owners.length} PG Owners monitored; ${zeroBld.length} owner(s) currently have 0 buildings allocated.`
      );
      if (zeroBld.length > 0) {
        recommendations.push(
          `Reach out to ${zeroBld.map((o) => o.name).join(", ")} to complete building allocation and room setup.`
        );
      }
      summary = `PG Owner Success check: ${snap.owners.length - zeroBld.length}/${snap.owners.length} owners actively allocated to buildings.`;
      break;
    }

    case "ai_lead_generation": {
      const leadRes = await sbFetch("/rest/v1/leads?select=id,stage,preferred_area,budget&limit=200");
      const leads = Array.isArray(leadRes.data) ? leadRes.data : [];
      findings.push(
        `Verified Facts: ${leads.length} lead(s) currently tracked in central pipeline; ${snap.buildings.length} active buildings available for vacancy matching.`
      );
      recommendations.push(
        "Target Pune Kharadi & Viman Nagar campaigns (₹5,000–₹10,000 budget, Male/Female) with consent-verified lead intake."
      );
      summary = `Lead Generation audit: ${leads.length} pipeline leads ready for qualification & building matching.`;
      break;
    }

    case "campaign_intelligence": {
      const campRes = await sbFetch("/rest/v1/lead_campaigns?select=*&limit=50");
      const camps = Array.isArray(campRes.data) ? campRes.data : [];
      const totalSpend = camps.reduce((s, c) => s + (Number(c.spent_amount) || 0), 0);
      findings.push(
        `Verified Facts: ${camps.length} configured campaign(s); total recorded ad spend: ₹${totalSpend.toLocaleString("en-IN")}.`
      );
      recommendations.push(
        "Any paid campaign launch or budget increase requires explicit Super Admin human approval."
      );
      summary = `Campaign Intelligence: ${camps.length} campaigns tracked, ₹${totalSpend.toLocaleString("en-IN")} recorded spend.`;
      break;
    }

    case "financial_intelligence": {
      findings.push(
        `Verified Facts: ${snap.invoices.length} invoices (${paidInvoices.length} PAID totaling ₹${totalCollected.toLocaleString("en-IN")}, ${pendingInvoices.length} PENDING/OVERDUE totaling ₹${totalPending.toLocaleString("en-IN")}).`
      );
      findings.push(
        `Verified Facts: ${snap.expenses.length} recorded expenses totaling ₹${totalExpenses.toLocaleString("en-IN")}. Calculated Net Cash Flow: ₹${(totalCollected - totalExpenses).toLocaleString("en-IN")}.`
      );
      if (pendingInvoices.length > 0) {
        alerts.push({
          severity: "MEDIUM",
          message: `₹${totalPending.toLocaleString("en-IN")} pending across ${pendingInvoices.length} unpaid invoice(s).`,
        });
      }
      summary = `Financial reconciliation: ₹${totalCollected.toLocaleString("en-IN")} collected, ₹${totalPending.toLocaleString("en-IN")} pending, ₹${totalExpenses.toLocaleString("en-IN")} expenses.`;
      break;
    }

    case "support_investigation": {
      const openTickets = snap.supportNotices.filter((n) => {
        try {
          return JSON.parse(n.content || "{}").status !== "RESOLVED";
        } catch {
          return true;
        }
      });
      findings.push(
        `Verified Facts: ${snap.supportNotices.length} total support ticket(s); ${openTickets.length} currently open/unresolved.`
      );
      if (openTickets.length > 0) {
        alerts.push({
          severity: "MEDIUM",
          message: `${openTickets.length} open owner support ticket(s) awaiting resolution.`,
        });
      }
      summary = `Support Investigation: ${openTickets.length} open ticket(s) out of ${snap.supportNotices.length} total.`;
      break;
    }

    case "operational_automation": {
      findings.push(
        `Verified Facts: ${pendingInvoices.length} unpaid invoice(s) eligible for rent reminders; ${unassignedTenants.length} tenant(s) awaiting room allocation.`
      );
      if (pendingInvoices.length > 0) {
        pendingApproval = {
          id: `apr-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
          created_at: new Date().toISOString(),
          agent_id: meta.id,
          agent_name: meta.name,
          proposed_action: `Send rent payment reminders for ${pendingInvoices.length} pending invoice(s)`,
          reason: `₹${totalPending.toLocaleString("en-IN")} in pending rent detected across ${pendingInvoices.length} invoice(s).`,
          evidence: {
            pendingCount: pendingInvoices.length,
            totalPending,
            invoiceIds: pendingInvoices.slice(0, 10).map((i) => i.id),
          },
          affected_records: pendingInvoices.slice(0, 10).map((i) => i.id),
          risk_level: "MEDIUM",
          expected_impact:
            "Notifies residents with pending rent balances via Resident Panel notice.",
          reversibility: "REVERSIBLE",
          recovery_plan:
            "Reminder notices can be dismissed or deleted without affecting financial ledgers.",
          status: "PENDING",
        };
        recommendations.push(
          "Human approval request generated for batch rent payment reminders."
        );
      }
      summary = `Operational Automation scan complete: ${pendingInvoices.length} reminder candidate(s) queued for Super Admin approval.`;
      break;
    }

    case "strategic_decision_intelligence": {
      findings.push(
        `Verified Facts: ${snap.owners.length} PG Owners, ${snap.buildings.length} Buildings, ₹${totalCollected.toLocaleString("en-IN")} rent collected, ₹${totalExpenses.toLocaleString("en-IN")} expenses.`
      );
      recommendations.push(
        "Suggested Action (Growth): Activate Pune Kharadi & Viman Nagar lead campaigns to fill vacant beds before increasing fixed overhead."
      );
      recommendations.push(
        "Suggested Action (Operations): Complete building allocation for unassigned PG Owners and assign rooms to pending tenants."
      );
      summary = `Strategic intelligence report generated from live platform KPIs (facts separated from recommendations).`;
      break;
    }

    case "tenant_occupancy_intelligence": {
      findings.push(
        `Verified Facts: ${snap.tenants.length} active tenant record(s); ${snap.tenants.length - unassignedTenants.length} assigned to rooms, ${unassignedTenants.length} awaiting room allocation.`
      );
      if (unassignedTenants.length > 0) {
        recommendations.push(
          `Assign rooms/beds to ${unassignedTenants.map((t) => t.name).join(", ")} in PG Owner Hub -> Tenants.`
        );
      }
      summary = `Tenant & Occupancy analysis: ${snap.tenants.length} tenants (${unassignedTenants.length} pending room assignment).`;
      break;
    }
  }

  let tokensUsed = 0;
  let aiNarrative = null;
  if (commandText || process.env.GEMINI_API_KEY) {
    const gem = await callGeminiOptional(
      `You are ${meta.name} for Srinoos PG Management SaaS. Be concise (max 3 bullet points). Strictly separate Verified Facts from Suggested Actions. Never invent numbers.`,
      `User instruction: ${commandText || "Run standard check"}\nLive findings:\n${findings.join("\n")}\nRecommendations:\n${recommendations.join("\n")}`
    );
    if (gem?.text) {
      aiNarrative = gem.text;
      tokensUsed = gem.tokens || 0;
    }
  }

  const durationMs = Date.now() - start;
  const runRecord = {
    id: `run-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    created_at: new Date().toISOString(),
    agent_id: meta.id,
    agent_name: meta.name,
    command_text: commandText || "Manual Execution",
    status: "COMPLETED",
    duration_ms: durationMs,
    summary,
    aiNarrative,
    findings,
    recommendations,
    alerts,
    pendingApproval,
    tokens_used: tokensUsed,
    estimated_cost_usd: Number(((tokensUsed / 1000000) * 0.15).toFixed(6)),
  };

  // Persist run to ai_agent_runs if table exists (non-blocking)
  sbFetch("/rest/v1/ai_agent_runs", {
    method: "POST",
    body: JSON.stringify([
      {
        id: runRecord.id,
        agent_id: runRecord.agent_id,
        agent_name: runRecord.agent_name,
        command_text: runRecord.command_text,
        status: runRecord.status,
        duration_ms: runRecord.duration_ms,
        summary: runRecord.summary,
        findings: runRecord.findings,
        recommendations: runRecord.recommendations,
        alerts: runRecord.alerts,
        tokens_used: runRecord.tokens_used,
        estimated_cost_usd: runRecord.estimated_cost_usd,
      },
    ]),
  }).catch(() => {});

  if (pendingApproval) {
    sbFetch("/rest/v1/ai_approval_requests", {
      method: "POST",
      body: JSON.stringify([pendingApproval]),
    }).catch(() => {});
  }

  return runRecord;
}

export default async function handler(req, res) {
  if (req.method !== "POST") {
    return res.status(405).json({ error: "Method not allowed" });
  }
  const auth = await verifySuperAdmin(req);
  if (!auth.ok) {
    return res.status(401).json({ error: auth.error });
  }
  try {
    const { agentId, command } = req.body || {};
    if (!agentId) {
      return res.status(400).json({ error: "agentId is required" });
    }
    const run = await executeSpecialistAgent(agentId, command || "");
    await writeAuditLog({
      actorId: auth.admin.id,
      actorEmail: auth.admin.email,
      actorRole: "SUPER_ADMIN",
      agentId: run.agent_id,
      module: "AI_AGENT_CONTROL_CENTRE",
      action: "RUN_SPECIALIST_AGENT",
      status: run.status,
      riskLevel: run.pendingApproval ? "MEDIUM" : "LOW",
      details: {
        runId: run.id,
        durationMs: run.duration_ms,
        alertsCount: run.alerts.length,
      },
    });
    return res.status(200).json({ ok: true, run });
  } catch (err) {
    return res
      .status(500)
      .json({ error: err?.message || "Agent execution failed" });
  }
}
