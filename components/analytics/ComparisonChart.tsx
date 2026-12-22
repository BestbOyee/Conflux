"use client";

import {
  Bar,
  BarChart,
  CartesianGrid,
  Legend,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";

export interface ComparisonBarDatum {
  metric: string;
  a: number;
  b: number;
}

export interface ComparisonLineDatum {
  minute: number;
  a: number | null;
  b: number | null;
}

interface ComparisonChartProps {
  bars: ComparisonBarDatum[];
  lines: ComparisonLineDatum[];
  labelA: string;
  labelB: string;
}

const TOOLTIP_STYLE = {
  backgroundColor: "#0b1220",
  border: "1px solid rgba(148,163,184,0.3)",
  borderRadius: 6,
  fontSize: 11,
  color: "#e2e8f0",
};

export default function ComparisonChart({ bars, lines, labelA, labelB }: ComparisonChartProps) {
  const hasBars = bars.length > 0;
  const hasLines = lines.some((line) => line.a !== null || line.b !== null);
  return (
    <div className="grid gap-3 lg:grid-cols-2">
      <div className="min-w-0 rounded border border-line/70 bg-void/25 p-2">
        <div className="mb-1 text-[9px] font-semibold uppercase tracking-[0.12em] text-ink-faint">
          Average performance (same conditions)
        </div>
        {hasBars ? (
          <ResponsiveContainer width="100%" height={210}>
            <BarChart data={bars} margin={{ top: 6, right: 6, left: -18, bottom: 0 }}>
              <CartesianGrid strokeDasharray="3 3" stroke="rgba(148,163,184,0.12)" />
              <XAxis dataKey="metric" tick={{ fontSize: 9, fill: "#94a3b8" }} interval={0} />
              <YAxis tick={{ fontSize: 9, fill: "#94a3b8" }} domain={[0, 100]} />
              <Tooltip contentStyle={TOOLTIP_STYLE} />
              <Legend wrapperStyle={{ fontSize: 10 }} />
              <Bar dataKey="a" name={labelA} fill="#38bdf8" radius={[2, 2, 0, 0]} />
              <Bar dataKey="b" name={labelB} fill="#c084fc" radius={[2, 2, 0, 0]} />
            </BarChart>
          </ResponsiveContainer>
        ) : (
          <p className="py-8 text-center text-[10px] text-ink-faint">No pair of measurable values to chart.</p>
        )}
      </div>
      <div className="min-w-0 rounded border border-line/70 bg-void/25 p-2">
        <div className="mb-1 text-[9px] font-semibold uppercase tracking-[0.12em] text-ink-faint">
          Resilience score over observation time
        </div>
        {hasLines ? (
          <ResponsiveContainer width="100%" height={210}>
            <LineChart data={lines} margin={{ top: 6, right: 8, left: -18, bottom: 0 }}>
              <CartesianGrid strokeDasharray="3 3" stroke="rgba(148,163,184,0.12)" />
              <XAxis
                dataKey="minute"
                tick={{ fontSize: 9, fill: "#94a3b8" }}
                tickFormatter={(value: number) => `${value}m`}
              />
              <YAxis tick={{ fontSize: 9, fill: "#94a3b8" }} domain={[0, 100]} />
              <Tooltip contentStyle={TOOLTIP_STYLE} labelFormatter={(value) => `${value} min`} />
              <Legend wrapperStyle={{ fontSize: 10 }} />
              <Line type="monotone" dataKey="a" name={labelA} stroke="#38bdf8" dot={{ r: 2 }} strokeWidth={2} connectNulls={false} />
              <Line type="monotone" dataKey="b" name={labelB} stroke="#c084fc" dot={{ r: 2 }} strokeWidth={2} connectNulls={false} />
            </LineChart>
          </ResponsiveContainer>
        ) : (
          <p className="py-8 text-center text-[10px] text-ink-faint">Resilience score is not measurable at these sample times.</p>
        )}
      </div>
    </div>
  );
}
