"use client";

import { formatEmotionLabel } from "@/lib/emotion-labels";
import {
  Bar,
  BarChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";

type Props = {
  distribution: Record<string, number>;
};

export function CurrentEmotionBars({ distribution }: Props) {
  const rows = Object.entries(distribution)
    .map(([canonical, share]) => ({
      canonical,
      label: formatEmotionLabel(canonical),
      pct: Math.round(share * 1000) / 10,
    }))
    .sort((a, b) => b.pct - a.pct);

  if (rows.length === 0) {
    return (
      <p className="text-sm text-zinc-500">Waiting for detections…</p>
    );
  }

  return (
    <div className="h-48 w-full min-w-0">
      <ResponsiveContainer width="100%" height="100%">
        <BarChart
          data={rows}
          layout="vertical"
          margin={{ top: 4, right: 16, left: 4, bottom: 4 }}
        >
          <XAxis type="number" domain={[0, 100]} tickFormatter={(v) => `${v}%`} />
          <YAxis
            type="category"
            dataKey="label"
            width={88}
            tick={{ fill: "#a1a1aa", fontSize: 11 }}
          />
          <Tooltip
            cursor={{ fill: "rgba(63, 63, 70, 0.35)" }}
            contentStyle={{
              backgroundColor: "#18181b",
              border: "1px solid #3f3f46",
              borderRadius: "8px",
              fontSize: "12px",
            }}
            formatter={(value) => [
              typeof value === "number" ? `${value}%` : "",
              "Confidence",
            ]}
          />
          <Bar dataKey="pct" fill="#22c55e" radius={[0, 4, 4, 0]} name="Share" />
        </BarChart>
      </ResponsiveContainer>
    </div>
  );
}
