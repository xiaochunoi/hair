"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useMemo, useState } from "react";
import AdminOperationsPanel from "./AdminOperationsPanel";
import AdminAnnouncementPanel from "./AdminAnnouncementPanel";
import AdminExportButton from "./AdminExportButton";

type CurrentUser = { id: string; email: string; role?: string; unlimitedGenerations?: boolean; isSuperAdmin?: boolean };

type AdminUser = {
  id: string;
  email: string;
  displayName: string | null;
  role: string;
  unlimitedGenerations: boolean;
  isSuperAdmin: boolean;
  availableCredits: number;
  reservedCredits: number;
  availableGenerations: number;
  partialCredits: number;
  createdAt: string | null;
  lastLoginAt: string | null;
};

type UsersResponse = {
  creditsPerGeneration: number;
  users: AdminUser[];
  pagination: { page: number; pageSize: number; total: number };
  message?: string;
};

type GrantState = {
  count: string;
  reason: string;
  loading: boolean;
};

const defaultPageSize = 20;

export default function AdminPage() {
  const router = useRouter();
  const [currentUser, setCurrentUser] = useState<CurrentUser | null>(null);
  const [authLoaded, setAuthLoaded] = useState(false);
  const [users, setUsers] = useState<AdminUser[]>([]);
  const [creditsPerGeneration, setCreditsPerGeneration] = useState(20);
  const [query, setQuery] = useState("");
  const [submittedQuery, setSubmittedQuery] = useState("");
  const [page, setPage] = useState(1);
  const [total, setTotal] = useState(0);
  const [loading, setLoading] = useState(false);
  const [message, setMessage] = useState("");
  const [grantStates, setGrantStates] = useState<Record<string, GrantState>>({});

  const totalPages = useMemo(() => Math.max(1, Math.ceil(total / defaultPageSize)), [total]);

  useEffect(() => {
    void boot();
  }, []);

  useEffect(() => {
    if (authLoaded && currentUser?.isSuperAdmin) {
      void loadUsers(submittedQuery, page);
    }
  }, [authLoaded, currentUser?.isSuperAdmin, submittedQuery, page]);

  async function boot() {
    try {
      const response = await fetch("/api/auth/me");
      const data: { user: CurrentUser | null } = await response.json();
      if (!data.user) {
        router.push("/login?next=/upload");
        return;
      }
      setCurrentUser(data.user);
      if (!data.user.isSuperAdmin) {
        setMessage("当前账号没有超级管理员权限。");
      }
    } finally {
      setAuthLoaded(true);
    }
  }

  async function loadUsers(nextQuery = submittedQuery, nextPage = page) {
    setLoading(true);
    setMessage("");
    try {
      const params = new URLSearchParams({ page: String(nextPage), pageSize: String(defaultPageSize) });
      if (nextQuery.trim()) params.set("query", nextQuery.trim());
      const response = await fetch(`/api/admin/users?${params.toString()}`);
      const data: UsersResponse = await response.json();
      if (!response.ok) throw new Error(data.message ?? "读取用户列表失败");
      setUsers(data.users);
      setCreditsPerGeneration(data.creditsPerGeneration);
      setTotal(data.pagination.total);
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "读取用户列表失败");
    } finally {
      setLoading(false);
    }
  }

  function searchUsers(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setPage(1);
    setSubmittedQuery(query.trim());
  }

  function updateGrantState(userId: string, patch: Partial<GrantState>) {
    setGrantStates((current) => {
      const existing = current[userId] ?? { count: "", reason: "", loading: false };
      return { ...current, [userId]: { ...existing, ...patch } };
    });
  }

  async function grantGenerations(userId: string) {
    const state = grantStates[userId] ?? { count: "", reason: "", loading: false };
    const generationCount = Number(state.count);
    if (!Number.isInteger(generationCount) || generationCount <= 0) {
      setMessage("请输入要赠送的正整数次数。");
      return;
    }

    updateGrantState(userId, { loading: true });
    setMessage("");
    try {
      const response = await fetch(`/api/admin/users/${userId}/credits`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          generationCount,
          reason: state.reason,
          requestId: crypto.randomUUID()
        })
      });
      const data: { user?: AdminUser; giftedGenerations?: number; giftedCredits?: number; message?: string } = await response.json();
      if (!response.ok || !data.user) throw new Error(data.message ?? "赠送次数失败");
      setUsers((current) => current.map((user) => (user.id === userId ? data.user! : user)));
      updateGrantState(userId, { count: "", reason: "", loading: false });
      setMessage(`已给 ${data.user.email || "该用户"} 赠送 ${data.giftedGenerations ?? generationCount} 次（${data.giftedCredits ?? generationCount * creditsPerGeneration} 积分）。`);
    } catch (error) {
      updateGrantState(userId, { loading: false });
      setMessage(error instanceof Error ? error.message : "赠送次数失败");
    }
  }

  if (!authLoaded) {
    return (
      <main className="admin-page shell">
        <section className="panel admin-hero">
          <p className="mini-badge">超级管理员后台</p>
          <h1>正在校验权限...</h1>
        </section>
      </main>
    );
  }

  if (!currentUser?.isSuperAdmin) {
    return (
      <main className="admin-page shell">
        <section className="panel admin-hero">
          <p className="mini-badge">无权限</p>
          <h1>只有超级管理员可以访问用户次数管理</h1>
          <p>请切换超级管理员账号后再进入后台。</p>
          <Link className="btn btn-secondary" href="/admin/partners">主播合作后台</Link>
          <Link className="btn btn-secondary" href="/upload">返回生成台</Link>
        </section>
      </main>
    );
  }

  return (
    <main className="admin-page shell">
      <section className="panel admin-hero">
        <div>
          <p className="mini-badge">超级管理员后台</p>
          <h1>用户次数管理</h1>
          <p>查看用户剩余次数，并给指定用户赠送生成次数。当前规则：{creditsPerGeneration} 积分 = 1 次完整生成。</p>
        </div>
        <div className="admin-hero-actions">
          <span>当前账号：{currentUser.email}</span>
          <AdminExportButton />
          <Link className="btn btn-secondary" href="/admin/partners">主播合作后台</Link>
          <Link className="btn btn-secondary" href="/upload">返回生成台</Link>
        </div>
      </section>

      <AdminOperationsPanel />

      <AdminAnnouncementPanel />

      <section className="panel admin-toolbar">
        <form onSubmit={searchUsers}>
          <label htmlFor="admin-user-search">按邮箱搜索用户</label>
          <div className="admin-search-row">
            <input
              id="admin-user-search"
              className="input"
              type="search"
              value={query}
              placeholder="输入用户邮箱关键词"
              onChange={(event) => setQuery(event.target.value)}
            />
            <button className="btn btn-primary" type="submit" disabled={loading}>{loading ? "查询中..." : "搜索"}</button>
            <button
              className="btn btn-secondary"
              type="button"
              disabled={loading && !submittedQuery}
              onClick={() => {
                setQuery("");
                setPage(1);
                setSubmittedQuery("");
              }}
            >
              重置
            </button>
          </div>
        </form>
        <div className="admin-summary">
          <strong>{total}</strong>
          <span>个用户</span>
        </div>
      </section>

      {message ? <p className={`inline-message ${message.includes("失败") || message.includes("没有") || message.includes("请输入") || message.includes("权限") ? "error" : "success"}`}>{message}</p> : null}

      <section className="admin-user-list" aria-label="用户次数列表">
        {users.map((user) => {
          const grantState = grantStates[user.id] ?? { count: "", reason: "", loading: false };
          return (
            <article className="panel admin-user-card" key={user.id}>
              <div className="admin-user-main">
                <div>
                  <span className={`status ${user.isSuperAdmin ? "status-success" : "status-pending"}`}>{user.isSuperAdmin ? "超级管理员" : "普通用户"}</span>
                  {user.unlimitedGenerations ? <span className="status status-success">无限生成</span> : null}
                </div>
                <h2>{user.email || "未绑定邮箱用户"}</h2>
                <p>用户 ID：{user.id}</p>
                <p>注册时间：{formatDate(user.createdAt)} · 最近登录：{formatDate(user.lastLoginAt)}</p>
              </div>

              <div className="admin-credit-stats">
                <div className="credit-stat">
                  <span>剩余次数</span>
                  <strong>{user.unlimitedGenerations ? "无限" : `${user.availableGenerations} 次`}</strong>
                </div>
                <div className="credit-stat">
                  <span>可用积分</span>
                  <strong>{user.availableCredits}</strong>
                </div>
                <div className="credit-stat">
                  <span>预留积分</span>
                  <strong>{user.reservedCredits}</strong>
                </div>
                <div className="credit-stat">
                  <span>零散积分</span>
                  <strong>{user.partialCredits}</strong>
                </div>
              </div>

              <div className="admin-credit-form">
                <label>
                  赠送次数
                  <input
                    className="input"
                    min="1"
                    max="1000"
                    step="1"
                    type="number"
                    value={grantState.count}
                    placeholder="例如 3"
                    onChange={(event) => updateGrantState(user.id, { count: event.target.value })}
                  />
                </label>
                <label>
                  原因
                  <input
                    className="input"
                    maxLength={200}
                    value={grantState.reason}
                    placeholder="客服补偿 / 活动赠送"
                    onChange={(event) => updateGrantState(user.id, { reason: event.target.value })}
                  />
                </label>
                <button className="btn btn-primary" type="button" disabled={grantState.loading} onClick={() => grantGenerations(user.id)}>
                  {grantState.loading ? "赠送中..." : "赠送次数"}
                </button>
              </div>
            </article>
          );
        })}
      </section>

      {!loading && users.length === 0 ? <p className="admin-empty panel">没有找到符合条件的用户。</p> : null}

      <div className="admin-pagination">
        <button className="btn btn-secondary" type="button" disabled={page <= 1 || loading} onClick={() => setPage((current) => Math.max(1, current - 1))}>上一页</button>
        <span>第 {page} / {totalPages} 页</span>
        <button className="btn btn-secondary" type="button" disabled={page >= totalPages || loading} onClick={() => setPage((current) => current + 1)}>下一页</button>
      </div>
    </main>
  );
}

function formatDate(value: string | null) {
  if (!value) return "-";
  return new Date(value).toLocaleString("zh-CN", { hour12: false });
}
