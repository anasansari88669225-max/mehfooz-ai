import { Building2, ChartNoAxesCombined } from 'lucide-react';
import { Cell, Pie, PieChart, ResponsiveContainer } from 'recharts';
import type { Incident } from './api';
import { severities, severityOrder } from './presentation';

export function DashboardCharts({ incidents }: { incidents: Incident[] }) {
  const distribution = severityOrder.map((severity) => ({
    ...severities[severity], value: incidents.filter((incident) => incident.analysis.severity === severity).length,
  }));
  const departmentCounts = new Map<string, number>();
  for (const incident of incidents) {
    const department = incident.analysis.department;
    departmentCounts.set(department, (departmentCounts.get(department) ?? 0) + 1);
  }
  const departments = [...departmentCounts].sort((a, b) => b[1] - a[1]);
  const max = departments[0]?.[1] ?? 1;
  const chart = incidents.length ? distribution.filter(({ value }) => value > 0) : [{ label: 'No reports', value: 1, color: '#26384d' }];
  return (
    <div className="chart-grid">
      <section className="panel chart-panel" aria-labelledby="severity-title">
        <header className="panel-heading"><div className="panel-title"><span className="panel-symbol"><ChartNoAxesCombined size={17} /></span><h2 id="severity-title">Risk distribution</h2></div></header>
        <div className="distribution">
          <div className="donut" aria-hidden="true">
            <ResponsiveContainer width="100%" height="100%">
              <PieChart accessibilityLayer={false}><Pie data={chart} dataKey="value" nameKey="label" innerRadius="70%" outerRadius="94%" stroke="none" isAnimationActive={false} rootTabIndex={-1}>
                {chart.map(({ label, color }) => <Cell key={label} fill={color} />)}
              </Pie></PieChart>
            </ResponsiveContainer>
            <div className="donut-center"><strong>{incidents.length}</strong><span>Reports</span></div>
          </div>
          <ul className="chart-key">{distribution.map(({ label, value, color }) => (
            <li key={label}><span><i style={{ background: color }} />{label}</span><strong>{value}</strong></li>
          ))}</ul>
        </div>
      </section>
      <section className="panel chart-panel" aria-labelledby="department-title">
        <header className="panel-heading"><div className="panel-title"><span className="panel-symbol"><Building2 size={17} /></span><h2 id="department-title">Recommended departments</h2></div></header>
        {departments.length ? <ul className="department-chart">{departments.map(([name, count]) => (
          <li key={name}>
            <div><span>{name}</span><strong>{count}</strong></div>
            <div className="bar-track"><span style={{ width: `${count / max * 100}%` }} /></div>
          </li>
        ))}</ul> : <div className="empty-state"><p>No department recommendations yet.</p></div>}
      </section>
    </div>
  );
}
