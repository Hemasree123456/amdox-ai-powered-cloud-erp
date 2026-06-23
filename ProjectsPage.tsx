import { useEffect, useState } from 'react';
import { api } from '../api/client';
import { Project } from '../types';

export default function ProjectsPage() {
  const [projects, setProjects] = useState<Project[]>([]);
  const [expanded, setExpanded] = useState<string | null>(null);

  useEffect(() => {
    api.get<Project[]>('/projects').then((r) => setProjects(r.data));
  }, []);

  return (
    <div>
      <h1 className="text-2xl font-bold text-amdox-navy">Project Management</h1>
      <p className="text-slate-500 text-sm mt-1">Milestones, budget tracking, and resource allocation.</p>

      <div className="space-y-4 mt-6">
        {projects.map((p) => {
          const totalDays = Math.max(
            1,
            (new Date(p.endDate).getTime() - new Date(p.startDate).getTime()) / (1000 * 60 * 60 * 24)
          );

          return (
            <div key={p.id} className="card p-5">
              <div className="flex justify-between items-start">
                <div>
                  <h2 className="font-semibold text-amdox-navy">{p.name}</h2>
                  <p className="text-sm text-slate-500 mt-0.5">{p.description}</p>
                </div>
                <span className="badge bg-blue-100 text-blue-700">{p.status.replace('_', ' ')}</span>
              </div>

              <div className="grid grid-cols-3 gap-4 mt-4 text-sm">
                <div>
                  <span className="label-text">Budget</span>
                  <p className="font-semibold">${Number(p.budget).toLocaleString()}</p>
                </div>
                <div>
                  <span className="label-text">Actual Spend</span>
                  <p className="font-semibold">${Number(p.actualSpend).toLocaleString()}</p>
                </div>
                <div>
                  <span className="label-text">Variance</span>
                  <p className={`font-semibold ${p.overBudgetAlert ? 'text-amdox-red' : 'text-green-600'}`}>
                    {p.variancePct > 0 ? '+' : ''}
                    {p.variancePct}%{p.overBudgetAlert ? ' — over budget alert' : ''}
                  </p>
                </div>
              </div>

              <div className="w-full bg-slate-100 rounded-full h-2 mt-3 overflow-hidden">
                <div
                  className={`h-2 rounded-full ${p.overBudgetAlert ? 'bg-amdox-red' : 'bg-amdox-blue'}`}
                  style={{ width: `${Math.min(100, (Number(p.actualSpend) / Number(p.budget)) * 100)}%` }}
                />
              </div>

              <button
                className="text-xs text-amdox-blue font-medium mt-4"
                onClick={() => setExpanded(expanded === p.id ? null : p.id)}
              >
                {expanded === p.id ? 'Hide tasks' : `Show tasks (${p.tasks.length})`}
              </button>

              {expanded === p.id && (
                <div className="mt-4 space-y-2">
                  {p.tasks.map((task) => {
                    const taskStart =
                      (new Date(task.startDate).getTime() - new Date(p.startDate).getTime()) / (1000 * 60 * 60 * 24);
                    const taskDuration = Math.max(
                      1,
                      (new Date(task.endDate).getTime() - new Date(task.startDate).getTime()) / (1000 * 60 * 60 * 24)
                    );
                    return (
                      <div key={task.id} className="flex items-center gap-3">
                        <span className="text-xs text-slate-600 w-48 truncate">{task.name}</span>
                        <div className="flex-1 bg-slate-100 rounded h-5 relative">
                          <div
                            className="absolute h-5 bg-amdox-blue/80 rounded text-[10px] text-white flex items-center px-1.5"
                            style={{
                              left: `${(taskStart / totalDays) * 100}%`,
                              width: `${(taskDuration / totalDays) * 100}%`,
                            }}
                          >
                            {task.status}
                          </div>
                        </div>
                      </div>
                    );
                  })}
                  {p.tasks.length === 0 && <p className="text-xs text-slate-400">No tasks added yet.</p>}
                </div>
              )}
            </div>
          );
        })}
        {projects.length === 0 && <p className="text-slate-400 text-sm">No projects yet.</p>}
      </div>
    </div>
  );
}
