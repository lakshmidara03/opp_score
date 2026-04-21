import React from "react";
import {
  CartesianGrid,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis
} from "recharts";

function DealChart({ deals }) {
  const data = deals.map((deal, index) => ({
    name: `Deal ${index + 1}`,
    revenue: Number(deal.expected_revenue || 0)
  }));

  return (
    <div className="chart-shell">
      {data.length ? (
        <ResponsiveContainer width="100%" height={320}>
          <LineChart data={data} margin={{ top: 10, right: 10, left: -16, bottom: 0 }}>
            <CartesianGrid stroke="rgba(255,255,255,0.08)" vertical={false} />
            <XAxis
              dataKey="name"
              tick={{ fill: "#90a4c3", fontSize: 12 }}
              axisLine={false}
              tickLine={false}
            />
            <YAxis
              tick={{ fill: "#90a4c3", fontSize: 12 }}
              axisLine={false}
              tickLine={false}
            />
            <Tooltip
              cursor={{ fill: "rgba(255,255,255,0.04)" }}
              contentStyle={{
                background: "#0b1728",
                border: "1px solid rgba(255,255,255,0.08)",
                borderRadius: "14px",
                color: "#e5eefc"
              }}
            />
            <Line
              type="monotone"
              dataKey="revenue"
              stroke="#47c0ff"
              strokeWidth={3}
              dot={{ r: 4, fill: "#ffb84d", stroke: "#47c0ff", strokeWidth: 2 }}
              activeDot={{ r: 6, fill: "#ffffff", stroke: "#47c0ff", strokeWidth: 3 }}
            />
          </LineChart>
        </ResponsiveContainer>
      ) : (
        <div className="empty-state">
          <h3>No chart data yet</h3>
          <p>Add and score a deal to populate the revenue visualization.</p>
        </div>
      )}
    </div>
  );
}

export default DealChart;
