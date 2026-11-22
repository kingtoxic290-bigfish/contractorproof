async function j<T>(url: string, opts: RequestInit = {}): Promise<T> {
  const r = await fetch(url, { credentials: "include", headers: { "Content-Type": "application/json", ...(opts.headers||{}) }, ...opts });
  if (!r.ok) { const t = await r.text(); throw new Error(t || r.statusText); }
  return r.json() as Promise<T>;
}
export const financeApi = {
  overview: (projectId: string) => j<{finance:any}>(`/api/v1/projects/${projectId}/finance/overview`),
  listExpenses: (projectId: string, q = "") => j<{expenses:any[]}>(`/api/v1/projects/${projectId}/finance/expenses${q}`),
  createExpense: (projectId: string, body: any) => j(`/api/v1/projects/${projectId}/finance/expenses`, { method: "POST", body: JSON.stringify(body) }),
  correctExpense: (projectId: string, expenseId: string, body: any) => j(`/api/v1/projects/${projectId}/finance/expenses/${expenseId}/correct`, { method: "POST", body: JSON.stringify(body) }),
};
