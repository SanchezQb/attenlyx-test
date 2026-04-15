"use client";

import { useMemo } from "react";
import { formatEmotionLabel, normalizeEmotionKey } from "@/lib/emotion-labels";
import {
  CartesianGrid,
  Legend,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";

export type TrendRow = Record<string, number | string>;

const EMOTION_COLORS: Record<string, string> = {
  happy: "#22c55e",
  happiness: "#22c55e",
  sad: "#3b82f6",
  sadness: "#3b82f6",
  angry: "#ef4444",
  anger: "#ef4444",
  fear: "#a855f7",
  surprise: "#f59e0b",
  disgust: "#84cc16",
  neutral: "#94a3b8",
  contempt: "#64748b",
  unknown: "#64748b",
};

function colorForLabel(label: string, i: number): string {
  const k = normalizeEmotionKey(label);
  if (EMOTION_COLORS[k]) return EMOTION_COLORS[k];
  const fallback = [
    "#06b6d4",
    "#ec4899",
    "#eab308",
    "#10b981",
    "#8b5cf6",
    "#f97316",
  ];
  return fallback[i % fallback.length];
}

type Props = {
  data: TrendRow[];
  emotionKeys: string[];
};

export function EmotionTrendChart({ data, emotionKeys }: Props) {
  const sortedData = useMemo(() => {
    return [...data].sort((a, b) => Number(a.t) - Number(b.t));
  }, [data]);

  if (sortedData.length === 0 || emotionKeys.length === 0) {
    return (
      <div className="flex h-64 items-center justify-center rounded-xl border border-zinc-800 bg-zinc-950/50 text-sm text-zinc-500">
        Start the camera to chart emotion confidence over time.
      </div>
    );
  }

  return (
    <div className="h-80 w-full min-w-0">
      <ResponsiveContainer width="100%" height="100%">
        <LineChart
          data={sortedData}
          margin={{ top: 12, right: 16, left: 8, bottom: 28 }}
        >
          <CartesianGrid strokeDasharray="3 3" stroke="#27272a" />
          <XAxis
            dataKey="t"
            type="number"
            domain={["dataMin", "dataMax"]}
            tick={{ fill: "#71717a", fontSize: 10 }}
            tickLine={false}
            tickFormatter={(ts) =>
              new Date(ts).toLocaleTimeString(undefined, {
                hour: "2-digit",
                minute: "2-digit",
                second: "2-digit",
              })
            }
            label={{
              value: "Time (capture)",
              position: "insideBottom",
              offset: -18,
              fill: "#52525b",
              fontSize: 11,
            }}
          />
          <YAxis
            domain={[0, 100]}
            tick={{ fill: "#71717a", fontSize: 11 }}
            tickLine={false}
            tickFormatter={(v) => `${v}%`}
            width={48}
            label={{
              value: "Confidence",
              angle: -90,
              position: "insideLeft",
              fill: "#52525b",
              fontSize: 11,
              offset: 2,
            }}
          />
          <Tooltip
            contentStyle={{
              backgroundColor: "#18181b",
              border: "1px solid #3f3f46",
              borderRadius: "8px",
              fontSize: "12px",
            }}
            labelFormatter={(_, payload) => {
              const row = payload?.[0]?.payload as TrendRow | undefined;
              if (row && typeof row.t === "number") {
                return new Date(row.t).toLocaleString();
              }
              return "";
            }}
            formatter={(value, name) => [
              typeof value === "number"
                ? `${value.toFixed(1)}%`
                : value != null
                  ? String(value)
                  : "",
              typeof name === "string" ? formatEmotionLabel(name) : "",
            ]}
          />
          <Legend
            wrapperStyle={{ fontSize: "12px", paddingTop: "8px" }}
            formatter={(value) => (
              <span className="text-zinc-300">
                {typeof value === "string" ? formatEmotionLabel(value) : value}
              </span>
            )}
          />
          {emotionKeys.map((key, i) => (
            <Line
              key={key}
              type="monotone"
              dataKey={key}
              name={key}
              stroke={colorForLabel(key, i)}
              strokeWidth={2}
              dot={false}
              connectNulls
              isAnimationActive={sortedData.length < 120}
            />
          ))}
        </LineChart>
      </ResponsiveContainer>
    </div>
  );
}
