"use client";
import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";

export function StatusChart({ data, empty }: { data: { name: string; value: number }[]; empty: string }) {
  if (!data.length || data.every((d) => d.value === 0)) return <p className="py-8 text-center text-sm text-muted">{empty}</p>;
  return (
    <div className="h-64" role="img" aria-label="Tareas por estado">
      <ResponsiveContainer width="100%" height="100%">
        <BarChart data={data} layout="vertical" margin={{ left: 8, right: 8 }}>
          <CartesianGrid stroke="var(--border)" horizontal={false} />
          <XAxis type="number" allowDecimals={false} stroke="var(--muted)" fontSize={12} />
          <YAxis type="category" dataKey="name" width={96} stroke="var(--muted)" fontSize={12} />
          <Tooltip cursor={{ fill: "var(--surface-2)" }} contentStyle={{ background: "var(--surface)", border: "1px solid var(--border)", borderRadius: 8, color: "var(--foreground)" }} />
          <Bar dataKey="value" fill="var(--accent)" radius={[0, 4, 4, 0]} />
        </BarChart>
      </ResponsiveContainer>
    </div>
  );
}
