const clamp = (value, min, max) => Math.max(min, Math.min(value, max));

const toNumber = (value, fallback = 0) => {
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : fallback;
};

const parseDate = (value) => {
  if (!value) {
    return null;
  }

  const parsedDate = new Date(value);
  return Number.isNaN(parsedDate.getTime()) ? null : parsedDate;
};

const daysBetween = (fromDate, toDate = new Date()) => {
  if (!fromDate) {
    return null;
  }

  const diffMs = toDate.getTime() - fromDate.getTime();
  return Math.max(0, Math.floor(diffMs / (1000 * 60 * 60 * 24)));
};

const getDealName = (deal, index) =>
  deal.deal_name || deal.name || deal.deal_id || `Deal ${index + 1}`;

const getCurrentRiskScore = (deal) => {
  if (deal.risk_score !== undefined && deal.risk_score !== null) {
    return clamp(toNumber(deal.risk_score), 0, 100);
  }

  if (deal.risk !== undefined && deal.risk !== null) {
    return clamp(toNumber(deal.risk) * 33, 0, 100);
  }

  if (deal.priority_score !== undefined && deal.priority_score !== null) {
    return clamp(100 - toNumber(deal.priority_score), 0, 100);
  }

  return 0;
};

const getProbability = (deal) =>
  clamp(toNumber(deal.probability ?? deal.win_probability ?? 0), 0, 1);

const getActivityCount = (deal) =>
  Math.max(0, Math.floor(toNumber(deal.activity_count ?? deal.num_interactions ?? 0)));

const getStageAgeDays = (deal, fallbackDays = null) => {
  const stageDate =
    parseDate(
      deal.stage_last_updated_date ||
        deal.stage_updated_date ||
        deal.stage_changed_date ||
        deal.stage_updated_at
    ) || parseDate(deal.last_updated_date || deal.updated_at || deal.last_activity_date);

  if (stageDate) {
    return daysBetween(stageDate);
  }

  return fallbackDays;
};

const getTrendFromHistory = (deal) => {
  const history = Array.isArray(deal.risk_history) ? deal.risk_history : [];

  if (history.length < 2) {
    return null;
  }

  const previous = toNumber(history[history.length - 2]);
  const current = toNumber(history[history.length - 1]);
  return current - previous;
};

const riskBand = (score) => {
  if (score < 35) return "Low";
  if (score < 70) return "Medium";
  if (score < 85) return "High";
  return "Critical";
};

const suggestedActionFor = (signals) => {
  if (signals.activityCount <= 1 || signals.daysSinceUpdate >= 10) {
    return "Schedule a meeting";
  }

  if (signals.stageStalledDays >= 14) {
    return "Follow up with client";
  }

  if (signals.riskIncrease >= 12 || signals.trendDelta > 0) {
    return "Escalate internally";
  }

  return "Review with owner";
};

export function getImmediateActionDeals(deals, limit = 8) {
  const now = new Date();

  return deals
    .map((deal, index) => {
      const currentRiskScore = getCurrentRiskScore(deal);
      const probability = getProbability(deal);
      const activityCount = getActivityCount(deal);
      const daysSinceUpdate = daysBetween(
        parseDate(deal.last_updated_date || deal.updated_at || deal.last_activity_date),
        now
      );
      const stageStalledDays = getStageAgeDays(deal, daysSinceUpdate);
      const trendDelta = getTrendFromHistory(deal) ?? 0;

      let riskIncrease = 0;
      const reasons = [];

      if (trendDelta > 0) {
        riskIncrease += clamp(trendDelta * 1.5, 0, 30);
        reasons.push(`Risk score is trending up by ${trendDelta.toFixed(1)} points.`);
      }

      if (daysSinceUpdate !== null && daysSinceUpdate >= 5) {
        riskIncrease += daysSinceUpdate >= 10 ? 28 : daysSinceUpdate >= 7 ? 18 : 10;
        reasons.push(`No recent update for ${daysSinceUpdate} day(s).`);
      }

      if (activityCount <= 2) {
        riskIncrease += activityCount === 0 ? 25 : 15;
        reasons.push(`Low activity count (${activityCount}).`);
      }

      if (stageStalledDays !== null && stageStalledDays >= 10) {
        riskIncrease += stageStalledDays >= 21 ? 22 : 14;
        reasons.push(`Deal appears stuck in the same stage for ${stageStalledDays} day(s).`);
      }

      if (probability < 0.35) {
        riskIncrease += 10;
        reasons.push("Win probability is still weak.");
      }

      const projectedRiskScore = clamp(currentRiskScore + riskIncrease, 0, 100);
      const predictedTrend = `${riskBand(currentRiskScore)} \u2192 ${riskBand(projectedRiskScore)}`;

      const hasConcern =
        trendDelta > 0 ||
        (daysSinceUpdate !== null && daysSinceUpdate >= 5) ||
        activityCount <= 2 ||
        (stageStalledDays !== null && stageStalledDays >= 10) ||
        currentRiskScore >= 40;

      const priorityScore = clamp(
        projectedRiskScore * 0.45 +
          clamp((daysSinceUpdate || 0) * 6, 0, 30) +
          clamp((3 - activityCount) * 12, 0, 36) +
          clamp((stageStalledDays || 0) * 4, 0, 28) +
          clamp(trendDelta * 2.5, 0, 20),
        0,
        100
      );

      return {
        deal_name: getDealName(deal, index),
        current_risk: currentRiskScore,
        current_risk_label: riskBand(currentRiskScore),
        predicted_risk_trend: predictedTrend,
        reason: reasons.length ? reasons.join(" ") : "Monitoring signals are beginning to weaken.",
        suggested_action: suggestedActionFor({
          activityCount,
          daysSinceUpdate: daysSinceUpdate ?? 0,
          stageStalledDays: stageStalledDays ?? 0,
          riskIncrease,
          trendDelta
        }),
        priority_score: priorityScore,
        originalIndex: index,
        sourceDeal: deal,
        hasConcern
      };
    })
    .filter((item) => item.hasConcern)
    .sort((firstItem, secondItem) => secondItem.priority_score - firstItem.priority_score)
    .slice(0, limit);
}
