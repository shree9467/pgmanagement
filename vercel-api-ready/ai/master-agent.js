// Server-side Master Control Agent Orchestrator
// Routes natural-language Super Admin commands to relevant specialist agents,
// coordinates multi-agent investigations, and never claims unverified success.

import { verifySuperAdmin, writeAuditLog, callGeminiOptional } from "../_lib/supabase.js";
import { executeSpecialistAgent, SPECIALIST_AGENTS } from "./run-agent.js";

function routeCommandToAgents(command) {
  const q = String(command || "").toLowerCase();
  const selected = new Set();

  if (q.includes("complete health") || q.includes("entire platform") || q.includes("full report") || q.includes("all")) {
    selected.add("platform_intelligence");
    selected.add("database_intelligence");
    selected.add("application_health");
    selected.add("security_intelligence");
    selected.add("financial_intelligence");
  }
  if (q.includes("owner") || q.includes("inactive") || q.includes("building") || q.includes("occupancy")) {
    selected.add("platform_intelligence");
    selected.add("pg_owner_success");
    selected.add("tenant_occupancy_intelligence");
  }
  if (q.includes("overdue") || q.includes("rent") || q.includes("revenue") || q.includes("expense") || q.includes("finance")) {
    selected.add("financial_intelligence");
    selected.add("saas_revenue_intelligence");
  }
  if (q.includes("database") || q.includes("supabase") || q.includes("document") || q.includes("error") || q.includes("slow")) {
    selected.add("database_intelligence");
    selected.add("application_health");
  }
  if (q.includes("security") || q.includes("suspicious") || q.includes("rls") || q.includes("password") || q.includes("login")) {
    selected.add("security_intelligence");
  }
  if (q.includes("subscription") || q.includes("renewal") || q.includes("plan") || q.includes("churn")) {
    selected.add("saas_revenue_intelligence");
  }
  if (q.includes("lead") || q.includes("kharadi") || q.includes("viman") || q.includes("campaign") || q.includes("ads")) {
    selected.add("ai_lead_generation");
    selected.add("campaign_intelligence");
  }
  if (q.includes("support") || q.includes("complaint") || q.includes("ticket") || q.includes("problem")) {
    selected.add("support_investigation");
  }
  if (q.includes("remind") || q.includes("automat") || q.includes("approv")) {
    selected.add("operational_automation");
  }
  if (q.includes("strateg") || q.includes("grow") || q.includes("expand") || q.includes("forecast")) {
    selected.add("strategic_decision_intelligence");
  }

  if (selected.size === 0) {
    selected.add("platform_intelligence");
    selected.add("financial_intelligence");
    selected.add("security_intelligence");
  }

  return Array.from(selected);
}

export default async function handler(req, res) {
  if (req.method !== "POST") {
    return res.status(405).json({ error: "Method not allowed" });
  }
  const auth = await verifySuperAdmin(req);
  if (!auth.ok) {
    return res.status(401).json({ error: auth.error });
  }

  const start = Date.now();
  try {
    const command = String(req.body?.command || "").trim();
    if (!command) {
      return res.status(400).json({ error: "Command text is required." });
    }

    const routedIds = routeCommandToAgents(command);
    const runs = await Promise.all(
      routedIds.map((id) => executeSpecialistAgent(id, command))
    );

    const allFindings = runs.flatMap((r) =>
      r.findings.map((f) => `[${r.agent_name}] ${f}`)
    );
    const allRecommendations = runs.flatMap((r) =>
      r.recommendations.map((rec) => `[${r.agent_name}] ${rec}`)
    );
    const allAlerts = runs.flatMap((r) =>
      r.alerts.map((al) => ({ ...al, agent: r.agent_name }))
    );
    const pendingApprovals = runs
      .map((r) => r.pendingApproval)
      .filter(Boolean);

    const gem = await callGeminiOptional(
      "You are the Master Control Agent for Srinoos PG Management SaaS. Synthesize the specialist agent outputs into a crisp executive brief with clear sections: Verified Facts, Alerts, and Recommended Next Steps. Never fabricate data or claim unexecuted actions succeeded.",
      `Super Admin Command: ${command}\n\nSpecialist Findings:\n${allFindings.join("\n")}\n\nRecommendations:\n${allRecommendations.join("\n")}`
    );

    const response = {
      id: `master-${Date.now()}`,
      created_at: new Date().toISOString(),
      command,
      routedAgents: routedIds.map(
        (id) => SPECIALIST_AGENTS.find((a) => a.id === id)?.name || id
      ),
      duration_ms: Date.now() - start,
      executiveSummary:
        gem?.text ||
        runs.map((r) => `• ${r.agent_name}: ${r.summary}`).join("\n"),
      findings: allFindings,
      recommendations: allRecommendations,
      alerts: allAlerts,
      pendingApprovals,
      runs,
      geminiConnected: Boolean(process.env.GEMINI_API_KEY),
    };

    await writeAuditLog({
      actorId: auth.admin.id,
      actorEmail: auth.admin.email,
      actorRole: "SUPER_ADMIN",
      agentId: "master_control_agent",
      module: "AI_AGENT_CONTROL_CENTRE",
      action: "MASTER_COMMAND_EXECUTED",
      status: "SUCCESS",
      riskLevel: pendingApprovals.length > 0 ? "MEDIUM" : "LOW",
      details: {
        command,
        routedAgents: routedIds,
        durationMs: response.duration_ms,
        alertsCount: allAlerts.length,
      },
    });

    return res.status(200).json({ ok: true, result: response });
  } catch (err) {
    return res
      .status(500)
      .json({ error: err?.message || "Master Control Agent execution failed" });
  }
}
