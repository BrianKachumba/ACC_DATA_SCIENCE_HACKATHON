"use client";
// Single-series bar charts (one brand hue, so no legend), thin bars with rounded data
// ends, recessive grid, hover tooltip, and a table view for accessibility.
import { useState } from "react";
import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { Card } from "@/components/ui";

type Set = { title: string; data: { name: string; value: number }[]; horizontal?: boolean };

export default function Charts({ sets }: { sets: Set[] }) {
  return (
    <div className="grid gap-4 md:grid-cols-2">
      {sets.map((s) => <ChartCard key={s.title} s={s} />)}
    </div>
  );
}

function ChartCard({ s }: { s: Set }) {
  const [table, setTable] = useState(false);
  const empty = s.data.every((d) => d.value === 0) || s.data.length === 0;
  const height = s.horizontal ? Math.max(160, s.data.length * 32 + 40) : 220;
  return (
    <Card>
      <div className="mb-3 flex items-center justify-between">
        <h2 className="text-sm font-semibold">{s.title}</h2>
        {!empty && <button onClick={() => setTable(!table)} className="text-xs text-brand underline">{table ? "Show chart" : "Show table"}</button>}
      </div>
      {empty ? (
        <p className="py-10 text-center text-sm text-muted">No data yet.</p>
      ) : table ? (
        <table className="w-full text-sm">
          <tbody>{s.data.map((d) => <tr key={d.name} className="border-b border-line/60"><td className="py-1">{d.name}</td><td className="py-1 text-right">{d.value}</td></tr>)}</tbody>
        </table>
      ) : (
        <ResponsiveContainer width="100%" height={height}>
          {s.horizontal ? (
            <BarChart data={s.data} layout="vertical" margin={{ left: 8, right: 16 }}>
              <CartesianGrid horizontal={false} stroke="#e8ece9" />
              <XAxis type="number" allowDecimals={false} tick={{ fontSize: 11, fill: "#5b6662" }} axisLine={false} tickLine={false} />
              <YAxis type="category" dataKey="name" width={150} tick={{ fontSize: 11, fill: "#1c2321" }} axisLine={false} tickLine={false} />
              <Tooltip cursor={{ fill: "#f2f4f2" }} contentStyle={{ fontSize: 12, borderRadius: 8 }} />
              <Bar dataKey="value" name="Complaints" fill="#0f5c4a" radius={[0, 4, 4, 0]} barSize={16} />
            </BarChart>
          ) : (
            <BarChart data={s.data} margin={{ top: 8 }}>
              <CartesianGrid vertical={false} stroke="#e8ece9" />
              <XAxis dataKey="name" tick={{ fontSize: 11, fill: "#5b6662" }} axisLine={false} tickLine={false} />
              <YAxis allowDecimals={false} width={28} tick={{ fontSize: 11, fill: "#5b6662" }} axisLine={false} tickLine={false} />
              <Tooltip cursor={{ fill: "#f2f4f2" }} contentStyle={{ fontSize: 12, borderRadius: 8 }} />
              <Bar dataKey="value" name="Complaints" fill="#0f5c4a" radius={[4, 4, 0, 0]} maxBarSize={36} />
            </BarChart>
          )}
        </ResponsiveContainer>
      )}
    </Card>
  );
}
