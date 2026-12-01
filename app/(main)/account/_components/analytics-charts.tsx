"use client";

import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Legend,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";

import type { AnalyticsDailyTotal } from "@/lib/analytics";
import { formatCurrency } from "@/lib/currency";

type CategoryChartItem = {
  id: string;
  category: string;
  amount: number;
  share: number;
  color: string;
};

function formatChartDate(date: string) {
  return new Intl.DateTimeFormat("en-US", {
    month: "short",
    day: "2-digit",
  }).format(new Date(`${date}T12:00:00`));
}

export function TransactionBarChart({ data }: { data: AnalyticsDailyTotal[] }) {
  return (
    <ResponsiveContainer width="100%" height="100%">
      <BarChart data={data} margin={{ top: 8, right: 4, left: 0, bottom: 0 }}>
        <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#ede9fe" />
        <XAxis
          dataKey="date"
          fontSize={11}
          tickLine={false}
          axisLine={false}
          interval="preserveStartEnd"
          minTickGap={18}
          tickFormatter={formatChartDate}
          tick={{ fill: "#7c3aed", opacity: 0.65 }}
        />
        <YAxis
          fontSize={11}
          tickLine={false}
          axisLine={false}
          width={68}
          tickFormatter={(value) => formatCurrency(value)}
          tick={{ fill: "#7c3aed", opacity: 0.65 }}
        />
        <Tooltip
          content={<OverviewBarTooltip />}
          cursor={{ fill: "rgba(139,92,246,0.06)" }}
          wrapperStyle={{ zIndex: 20 }}
          allowEscapeViewBox={{ x: true, y: true }}
        />
        <Legend wrapperStyle={{ fontSize: 12, paddingTop: 8 }} iconType="circle" iconSize={8} />
        <Bar dataKey="expense" name="Expense" fill="#ef4444" radius={[5, 5, 0, 0]} maxBarSize={28} />
        <Bar dataKey="income" name="Income" fill="#22c55e" radius={[5, 5, 0, 0]} maxBarSize={28} />
      </BarChart>
    </ResponsiveContainer>
  );
}

export function CategoryDonutChart({ items }: { items: CategoryChartItem[] }) {
  return (
    <ResponsiveContainer width="100%" height="100%">
      <PieChart>
        <Pie
          data={items}
          dataKey="amount"
          nameKey="category"
          cx="50%"
          cy="50%"
          innerRadius="52%"
          outerRadius="80%"
          paddingAngle={2}
          stroke="none"
          label={false}
          labelLine={false}
        >
          {items.map((item) => (
            <Cell key={item.id} fill={item.color} />
          ))}
        </Pie>
        <Tooltip
          content={<CategoryPieTooltip />}
          cursor={false}
          wrapperStyle={{ zIndex: 20 }}
          allowEscapeViewBox={{ x: true, y: true }}
        />
      </PieChart>
    </ResponsiveContainer>
  );
}

function CategoryPieTooltip({
  active,
  payload,
}: {
  active?: boolean;
  payload?: Array<{ value?: number; payload?: CategoryChartItem }>;
}) {
  if (!active || !payload?.length || !payload[0]?.payload) {
    return null;
  }

  const item = payload[0].payload;

  return (
    <div className="rounded-xl border border-violet-100 bg-white px-3 py-2 shadow-lg shadow-violet-100/50">
      <div className="flex items-center gap-2">
        <span className="h-2.5 w-2.5 rounded-full" style={{ backgroundColor: item.color }} />
        <p className="text-xs font-semibold text-slate-900">{item.category}</p>
      </div>
      <p className="mt-1.5 text-sm font-bold text-slate-900">{formatCurrency(item.amount)}</p>
      <p className="mt-0.5 text-[11px] text-violet-700/60 font-medium">
        {item.share.toFixed(1)}% of total
      </p>
    </div>
  );
}

function OverviewBarTooltip({
  active,
  payload,
  label,
}: {
  active?: boolean;
  payload?: Array<{ dataKey?: string; value?: number; color?: string; name?: string }>;
  label?: string;
}) {
  if (!active || !payload?.length) {
    return null;
  }

  return (
    <div className="min-w-[140px] rounded-xl border border-violet-100 bg-white px-3 py-2 shadow-lg shadow-violet-100/50">
      <p className="text-xs font-semibold text-slate-900">{label ? formatChartDate(label) : ""}</p>
      <div className="mt-2 space-y-1.5">
        {payload.map((entry) => {
          const value = Number(entry.value ?? 0);
          if (value <= 0) return null;

          return (
            <div key={entry.dataKey ?? entry.name} className="flex items-center justify-between gap-4 text-xs">
              <div className="flex items-center gap-1.5">
                <span className="h-2 w-2 rounded-full" style={{ backgroundColor: entry.color }} />
                <span className="text-slate-600 font-medium">{entry.name}</span>
              </div>
              <span className="font-bold text-slate-900">{formatCurrency(value)}</span>
            </div>
          );
        })}
      </div>
    </div>
  );
}
