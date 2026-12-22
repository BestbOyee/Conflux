"use client";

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

export interface TimeSeriesChartDatum {
  minute: number;
  coverage: number | null;
  ground: number | null;
  network: number | null;
  score: number | null;
}

interface TimeSeriesChartProps {
  data: TimeSeriesChartDatum[];
}

const TOOLTIP_STYLE = {
  backgroundColor: "#0b1220",
  border: "1px solid rgba(148,163,184,0.3)",
  borderRadius: 6,
  fontSize: 11,
  color: "#e2e8f0",
};

export default function TimeSeriesChart({ data }: TimeSeriesChartProps) {
  return (
    <div className="min-w-0 rounded border border-line/70 bg-void/25 p-2">
      <ResponsiveContainer width="100%" height={230}>
        <LineChart data={data} margin={{ top: 6, right: 10, left: -18, bottom: 0 }}>
          <CartesianGrid strokeDasharray="3 3" stroke="rgba(148,163,184,0.12)" />
          <XAxis
            dataKey="minute"
            tick={{ fontSize: 9, fill: "#94a3b8" }}
            tickFormatter={(value: number) => `${value}m`}
          />
          <YAxis tick={{ fontSize: 9, fill: "#94a3b8" }} domain={[0, 100]} />
          <Tooltip contentStyle={TOOLTIP_STYLE} labelFormatter={(value) => `${value} min`} />
          <Legend wrapperStyle={{ fontSize: 10 }} />
          <Line type="monotone" dataKey="coverage" name="Coverage %" stroke="#38bdf8" dot={{ r: 2 }} strokeWidth={1.8} connectNulls={false} />
          <Line type="monotone" dataKey="ground" name="Ground-connected %" stroke="#34d399" dot={{ r: 2 }} strokeWidth={1.8} connectNulls={false} />
          <Line type="monotone" dataKey="network" name="Network connectivity %" stroke="#fbbf24" dot={{ r: 2 }} strokeWidth={1.8} connectNulls={false} />
          <Line type="monotone" dataKey="score" name="Resilience score" stroke="#c084fc" dot={{ r: 2 }} strokeWidth={2} connectNulls={false} />
        </LineChart>
      </ResponsiveContainer>
    </div>
  );
}
