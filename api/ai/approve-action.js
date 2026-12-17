// Strictly Super-Admin-Verified Human Approval Endpoint
// Master Control Agent cannot approve its own actions.

import { sbFetch, verifySuperAdmin, writeAuditLog } from "../_lib/supabase.js";

export default async function handler(req, res) {
  if (req.method !== "POST") {
    return res.status(405).json({ error: "Method not allowed" });
  }
  const auth = await verifySuperAdmin(req);
  if (!auth.ok) {
    return res.status(401).json({ error: auth.error });
  }

  try {
    const { approvalId, decision, note, proposal } = req.body || {};
    if (!approvalId || !["APPROVED", "REJECTED"].includes(decision)) {
      return res
        .status(400)
        .json({ error: "approvalId and decision (APPROVED | REJECTED) required." });
    }

    const nowIso = new Date().toISOString();
    const record = {
      status: decision,
      decided_by: auth.admin.email,
      decided_at: nowIso,
      decision_note: note || "",
      execution_result:
        decision === "APPROVED"
          ? { confirmed: true, executedAt: nowIso, executedBy: auth.admin.email }
          : { confirmed: false, rejectedAt: nowIso },
    };

    // Update ai_approval_requests if additive table exists
    await sbFetch(
      `/rest/v1/ai_approval_requests?id=eq.${encodeURIComponent(approvalId)}`,
      {
        method: "PATCH",
        body: JSON.stringify(record),
      }
    ).catch(() => {});

    await writeAuditLog({
      actorId: auth.admin.id,
      actorEmail: auth.admin.email,
      actorRole: "SUPER_ADMIN",
      agentId: proposal?.agent_id || "human_approval_gate",
      module: "AI_APPROVAL_QUEUE",
      action: `APPROVAL_${decision}`,
      status: "SUCCESS",
      riskLevel: proposal?.risk_level || "HIGH",
      targetId: approvalId,
      details: {
        proposedAction: proposal?.proposed_action || "",
        decision,
        note: note || "",
      },
    });

    return res.status(200).json({ ok: true, approvalId, ...record });
  } catch (err) {
    return res
      .status(500)
      .json({ error: err?.message || "Approval processing failed" });
  }
}
