import React, { useMemo } from "react";

const clamp = (value, min, max) => Math.max(min, Math.min(value, max));

const toNumber = (value, fallback = 0) => {
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : fallback;
};

const formatDate = (value) => {
  if (!value) {
    return "Today";
  }

  const parsedDate = new Date(value);
  if (Number.isNaN(parsedDate.getTime())) {
    return "Unknown date";
  }

  return parsedDate.toLocaleDateString(undefined, {
    month: "short",
    day: "numeric"
  });
};

function InteractionTimeline({ deal }) {
  const activityItems = useMemo(() => {
    const explicitHistory = Array.isArray(deal?.activity_history) ? deal.activity_history : [];

    if (explicitHistory.length) {
      return explicitHistory.map((item, index) => ({
        id: item.id || `${item.date || "activity"}-${index}`,
        date: item.date || item.timestamp || "",
        dayLabel: item.dayLabel || formatDate(item.date || item.timestamp),
        clientTalkMinutes: Number(item.clientTalkMinutes ?? item.client_minutes ?? 0),
        salesTalkMinutes: Number(item.salesTalkMinutes ?? item.sales_minutes ?? 0),
        topic: item.topic || item.title || `Interaction ${index + 1}`
      }));
    }

    const interactionCount = Math.max(
      0,
      Math.min(
        12,
        Math.floor(toNumber(deal?.meetings_followups ?? deal?.num_interactions, 0))
      )
    );

    if (!interactionCount) {
      return [];
    }

    const daysInPipeline = Math.max(
      1,
      Math.floor(toNumber(deal?.days_in_pipeline, interactionCount * 3))
    );
    const engagementScore = toNumber(deal?.engagement_score, 0);
    const dealValue = toNumber(deal?.deal_value, 0);
    const today = new Date();

    return Array.from({ length: interactionCount }, (_, index) => {
      const progress = interactionCount === 1 ? 1 : index / (interactionCount - 1);
      const daysAgo = Math.max(0, Math.round(daysInPipeline - progress * daysInPipeline));
      const date = new Date(today);
      date.setDate(today.getDate() - daysAgo);

      const clientTalkMinutes = clamp(
        Math.round(4 + engagementScore * 0.35 + (index % 3) * 1.5),
        3,
        30
      );
      const salesTalkMinutes = clamp(
        Math.round(6 + dealValue / 150000 + (interactionCount - index) * 1.2),
        4,
        34
      );

      return {
        id: `synthetic-${index}`,
        date: date.toISOString(),
        dayLabel: `${daysAgo} day${daysAgo === 1 ? "" : "s"} ago`,
        clientTalkMinutes,
        salesTalkMinutes,
        topic: `Interaction ${index + 1}`
      };
    });
  }, [deal]);

  if (!activityItems.length) {
    return (
      <div className="activity-empty">
        <strong>No interaction history yet.</strong>
        <p>The interaction timeline appears automatically from the deal inputs.</p>
      </div>
    );
  }

  const maxMinutes = Math.max(
    10,
    ...activityItems.flatMap((item) => [Number(item.clientTalkMinutes || 0), Number(item.salesTalkMinutes || 0)])
  );

  return (
    <div className="activity-timeline">
      <div className="activity-timeline-header">
        <div>
          <span className="panel-kicker">Activity</span>
          <h3>Client and Sales Conversation Dots</h3>
        </div>
        <p>
          Dot size follows talk time. Client is shown in blue, sales in amber.
        </p>
      </div>

      <div
        className="activity-line-wrap activity-line-horizontal"
        style={{ gridTemplateColumns: `repeat(${activityItems.length}, minmax(140px, 1fr))` }}
      >
        <div className="activity-track activity-track-horizontal" aria-hidden="true" />

        {activityItems.map((item, index) => {
          const clientSize = clamp(10 + (item.clientTalkMinutes / maxMinutes) * 24, 10, 34);
          const salesSize = clamp(10 + (item.salesTalkMinutes / maxMinutes) * 24, 10, 34);
          const interactionLabel = `Interaction ${index + 1}`;

          return (
            <div key={item.id} className="activity-step activity-step-horizontal">
              <div className="activity-step-label activity-step-label-top">
                <strong>{interactionLabel}</strong>
                <span>{item.dayLabel}</span>
              </div>

              <div className="activity-step-timeline-horizontal">
                <span
                  className="activity-dot activity-dot-client activity-dot-on-line activity-dot-client-on-line"
                  style={{
                    width: `${clientSize}px`,
                    height: `${clientSize}px`
                  }}
                  title={`Client talk ${item.clientTalkMinutes} min`}
                >
                  C
                </span>
                <span
                  className="activity-dot activity-dot-sales activity-dot-on-line activity-dot-sales-on-line"
                  style={{
                    width: `${salesSize}px`,
                    height: `${salesSize}px`
                  }}
                  title={`Sales talk ${item.salesTalkMinutes} min`}
                >
                  S
                </span>
              </div>

              <div className="activity-step-meta">
                <span>{formatDate(item.date)}</span>
                <strong>
                  C {item.clientTalkMinutes}m / S {item.salesTalkMinutes}m
                </strong>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}

export default InteractionTimeline;
