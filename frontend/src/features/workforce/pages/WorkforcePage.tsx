import { useEffect, useState } from "react";
import { useParams } from "react-router-dom";
import { PageHeader } from "../../../components/ui/PageHeader";
import { Card } from "../../../components/ui/Card";
import { listAssignments, listTasks, createTask, listAttendance, recordAttendance } from "../api/workforceApi";
import { useAuth } from "../../../hooks/useAuth";

export function WorkforcePage() {
  const { projectId } = useParams();
  const { hasRole } = useAuth();
  const [assignments, setAssignments] = useState<any[]>([]);
  const [tasks, setTasks] = useState<any[]>([]);
  const [attendance, setAttendance] = useState<any[]>([]);
  const [taskForm, setTaskForm] = useState({ title: "", description: "" });
  const [attForm, setAttForm] = useState({ workerId: "", status: "PRESENT", hoursWorked: "" });

  const load = async () => {
    if (!projectId) return;
    try {
      const [a,t,att] = await Promise.all([listAssignments(projectId), listTasks(projectId), listAttendance(projectId)]);
      setAssignments(((a as any).data?.assignments)||[]);
      setTasks(((t as any).data?.tasks)||[]);
      setAttendance(((att as any).data?.attendance)||[]);
    } catch {}
  };

  useEffect(()=>{void load();},[projectId]);

  const createNewTask = async () => {
    if (!projectId) return;
    await createTask(projectId, { title: taskForm.title, description: taskForm.description });
    setTaskForm({title:"",description:""});
    await load();
  };
  const recordAtt = async () => {
    if (!projectId) return;
    await recordAttendance(projectId, { workerId: attForm.workerId, status: attForm.status, hoursWorked: attForm.hoursWorked ? Number(attForm.hoursWorked) : null });
    setAttForm({workerId:"",status:"PRESENT",hoursWorked:""});
    await load();
  };

  return (
    <section className="space-y-6">
      <PageHeader title="Workforce Management" description="Workers, assignments, attendance, and task tracking per project." />
      <div className="grid gap-6 lg:grid-cols-2">
        <Card>
          <h3 className="mb-2 text-lg font-semibold">Assignments</h3>
          {assignments.length===0 ? <p>No assignments.</p> : <ul className="space-y-1">{assignments.map((a:any)=>(<li key={a.id}>{a.Worker?.firstName} {a.Worker?.lastName} - {a.role||""}</li>))}</ul>}
        </Card>
        <Card>
          <h3 className="mb-2 text-lg font-semibold">Tasks</h3>
          <div className="mb-2 space-y-1">
            <input className="w-full rounded border px-2 py-1" placeholder="Title" value={taskForm.title} onChange={e=>setTaskForm({...taskForm,title:e.target.value})} />
            <input className="w-full rounded border px-2 py-1" placeholder="Description" value={taskForm.description} onChange={e=>setTaskForm({...taskForm,description:e.target.value})} />
            {(hasRole("CONTRACTOR","CLIENT","ADMIN")) && <button className="rounded bg-[#0f3d3a] px-2 py-1 text-white" onClick={createNewTask}>Create Task</button>}
          </div>
          {tasks.length===0 ? <p>No tasks.</p> : <ul className="space-y-1">{tasks.map((t:any)=>(<li key={t.id}>{t.title} - {t.status}</li>))}</ul>}
        </Card>
        <Card>
          <h3 className="mb-2 text-lg font-semibold">Attendance</h3>
          <div className="mb-2 grid grid-cols-3 gap-2">
            <input className="rounded border px-2 py-1" placeholder="Worker ID" value={attForm.workerId} onChange={e=>setAttForm({...attForm,workerId:e.target.value})} />
            <select className="rounded border px-2 py-1" value={attForm.status} onChange={e=>setAttForm({...attForm,status:e.target.value})}>
              <option value="PRESENT">PRESENT</option>
              <option value="ABSENT">ABSENT</option>
              <option value="HALF_DAY">HALF_DAY</option>
              <option value="OVERTIME">OVERTIME</option>
            </select>
            <input className="rounded border px-2 py-1" placeholder="Hours" value={attForm.hoursWorked} onChange={e=>setAttForm({...attForm,hoursWorked:e.target.value})} />
          </div>
          {(hasRole("CONTRACTOR","CLIENT","ADMIN")) && <button className="rounded bg-[#0f3d3a] px-2 py-1 text-white" onClick={recordAtt}>Record</button>}
          {attendance.length===0 ? <p>No attendance.</p> : <ul className="space-y-1">{attendance.map((a:any)=>(<li key={a.id}>{a.Worker?.firstName} {a.Worker?.lastName} - {a.status} {a.hoursWorked?`(${a.hoursWorked}h)`:''}</li>))}</ul>}
        </Card>
      </div>
    </section>
  );
}
