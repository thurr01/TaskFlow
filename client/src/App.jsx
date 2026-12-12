import { useCallback, useEffect, useMemo, useState } from "react";
import "./App.css";

const API_URL = (import.meta.env.VITE_API_URL || "http://localhost:5000/api").replace(/\/$/, "");
const STATUSES = ["To Do", "In Progress", "Done"];
const ROLES = ["Administrator", "Project Manager", "Team Member"];
const PROJECT_STATUSES = ["Active", "Completed", "On Hold"];

function readSavedUser() {
  try {
    return JSON.parse(localStorage.getItem("taskflow-user")) || null;
  } catch {
    return null;
  }
}

async function request(path, options = {}) {
  const token = localStorage.getItem("taskflow-token");
  const response = await fetch(`${API_URL}${path}`, {
    ...options,
    headers: {
      ...(options.body ? { "Content-Type": "application/json" } : {}),
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
      ...options.headers,
    },
  });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) {
    const error = new Error(data.message || "The request could not be completed.");
    error.status = response.status;
    throw error;
  }
  return data;
}

async function fetchWorkspace(role) {
  const [tasks, projects] = await Promise.all([request("/tasks"), request("/projects")]);
  const users = role === "Team Member" ? [] : await request("/users");
  return { tasks, projects, users };
}

function formatDate(date) {
  if (!date) return "No deadline";
  return new Date(`${date}T00:00:00`).toLocaleDateString(undefined, {
    month: "short",
    day: "numeric",
    year: "numeric",
  });
}

function App() {
  const [user, setUser] = useState(readSavedUser);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [setupRequired, setSetupRequired] = useState(false);
  const [checkingSetup, setCheckingSetup] = useState(true);
  const [page, setPage] = useState("Dashboard");
  const [tasks, setTasks] = useState([]);
  const [projects, setProjects] = useState([]);
  const [users, setUsers] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState("All statuses");
  const [priorityFilter, setPriorityFilter] = useState("All priorities");
  const [projectFilter, setProjectFilter] = useState("All projects");
  const [assigneeFilter, setAssigneeFilter] = useState("All assignees");
  const [projectStatusFilter, setProjectStatusFilter] = useState("All project statuses");
  const [showTaskForm, setShowTaskForm] = useState(false);
  const [showProjectForm, setShowProjectForm] = useState(false);
  const [showUserForm, setShowUserForm] = useState(false);
  const [authMode, setAuthMode] = useState("login");
  const [authForm, setAuthForm] = useState({ name: "", email: "", password: "" });
  const [showAuthPassword, setShowAuthPassword] = useState(false);
  const [taskForm, setTaskForm] = useState({
    title: "",
    description: "",
    projectId: "",
    assigneeId: "",
    priority: "Medium",
    due: "",
  });
  const [projectForm, setProjectForm] = useState({ name: "", description: "", due: "" });
  const [userForm, setUserForm] = useState({ name: "", email: "", password: "", role: "Team Member" });
  const [resetMember, setResetMember] = useState(null);
  const [resetPassword, setResetPassword] = useState("");
  const [showPasswordChange, setShowPasswordChange] = useState(false);
  const [showAccountMenu, setShowAccountMenu] = useState(false);
  const [passwordChangeForm, setPasswordChangeForm] = useState({ currentPassword: "", newPassword: "", confirmPassword: "" });
  const [saving, setSaving] = useState(false);
  const [historyTask, setHistoryTask] = useState(null);
  const [history, setHistory] = useState([]);
  const [showNotifications, setShowNotifications] = useState(false);
  const [showDismissedNotifications, setShowDismissedNotifications] = useState(false);
  const [reminderDays, setReminderDays] = useState(() => Number(localStorage.getItem(`taskflow-reminder-days-${user?.id || "guest"}`)) || 3);
  const [dismissedNotifications, setDismissedNotifications] = useState(() => {
    try { return JSON.parse(localStorage.getItem(`taskflow-dismissed-notifications-${user?.id || "guest"}`)) || []; } catch { return []; }
  });
  const [sortBy, setSortBy] = useState("priority");

  const canManage = user?.role === "Administrator" || user?.role === "Project Manager";
  const isAdmin = user?.role === "Administrator";
  const visibleProjects = projects.filter((project) => projectStatusFilter === "All project statuses" || project.status === projectStatusFilter);

  const loadWorkspace = useCallback(async () => {
    if (!user) return;
    setLoading(true);
    setError("");
    try {
      const workspace = await fetchWorkspace(user.role);
      setTasks(workspace.tasks);
      setProjects(workspace.projects);
      setUsers(workspace.users);
    } catch (loadError) {
      setError(loadError.message);
      if (loadError.status === 401) signOut();
    } finally {
      setLoading(false);
    }
  }, [user]);

  useEffect(() => {
    request("/auth/status")
      .then(({ setupRequired: needsSetup }) => {
        setSetupRequired(needsSetup);
        if (needsSetup) setAuthMode("register");
      })
      .catch((setupError) => setError(setupError.message))
      .finally(() => setCheckingSetup(false));
  }, []);

  useEffect(() => {
    if (checkingSetup || !user) return undefined;
    let active = true;
    fetchWorkspace(user.role)
      .then((workspace) => {
        if (!active) return;
        setTasks(workspace.tasks);
        setProjects(workspace.projects);
        setUsers(workspace.users);
      })
      .catch((loadError) => {
        if (!active) return;
        setError(loadError.message);
        if (loadError.status === 401) {
          localStorage.removeItem("taskflow-token");
          localStorage.removeItem("taskflow-user");
          setUser(null);
        }
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => { active = false; };
  }, [checkingSetup, user]);

  useEffect(() => {
    if (!notice) return undefined;
    const timer = window.setTimeout(() => setNotice(""), 3200);
    return () => window.clearTimeout(timer);
  }, [notice]);

  useEffect(() => {
    if (!showAccountMenu) return undefined;
    const closeAccountMenu = (event) => {
      if (event.type === "keydown" && event.key === "Escape") {
        setShowAccountMenu(false);
      } else if (event.type === "mousedown" && !event.target.closest(".account-menu-wrap")) {
        setShowAccountMenu(false);
      }
    };
    document.addEventListener("mousedown", closeAccountMenu);
    document.addEventListener("keydown", closeAccountMenu);
    return () => {
      document.removeEventListener("mousedown", closeAccountMenu);
      document.removeEventListener("keydown", closeAccountMenu);
    };
  }, [showAccountMenu]);

  useEffect(() => {
    const preferenceOwner = user?.id || "guest";
    setReminderDays(Number(localStorage.getItem(`taskflow-reminder-days-${preferenceOwner}`)) || 3);
    try {
      setDismissedNotifications(JSON.parse(localStorage.getItem(`taskflow-dismissed-notifications-${preferenceOwner}`)) || []);
    } catch {
      setDismissedNotifications([]);
    }
  }, [user?.id]);

  const today = new Date();
  const todayString = `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, "0")}-${String(today.getDate()).padStart(2, "0")}`;
  const assignedDeadlineTasks = tasks.filter((task) => task.status !== "Done" && task.due && task.assigneeId);
  const overdueTasks = tasks.filter((task) => task.status !== "Done" && task.due && task.due < todayString);
  const dueSoonTasks = tasks.filter((task) => {
    if (!task.due || task.status === "Done" || task.due < todayString) return false;
    const daysLeft = Math.ceil((new Date(`${task.due}T00:00:00`) - new Date(`${todayString}T00:00:00`)) / 86400000);
    return daysLeft <= reminderDays;
  });
  const notificationCandidates = [...overdueTasks, ...dueSoonTasks].filter((task) => task.assigneeId);
  const dismissedReminderTasks = notificationCandidates.filter((task) => dismissedNotifications.includes(`${task.id}:${task.due}`));
  const notificationTasks = notificationCandidates.filter((task) => !dismissedNotifications.includes(`${task.id}:${task.due}`));
  const displayedNotifications = showDismissedNotifications ? notificationCandidates : notificationTasks;
  const completedTasks = tasks.filter((task) => task.status === "Done").length;
  const inProgressTasks = tasks.filter((task) => task.status === "In Progress").length;
  const todoTasks = tasks.filter((task) => task.status === "To Do").length;
  const completionRate = tasks.length ? Math.round((completedTasks / tasks.length) * 100) : 0;
  const dashboardMembers = users.length
    ? users.slice(0, 4)
    : Array.from(new Map(tasks.filter((task) => task.assigneeId).map((task) => [String(task.assigneeId), { id: task.assigneeId, name: task.assignee, avatar: String(task.assigneeId) === String(user?.id) ? user.avatar : null, role: "Assigned" }])).values()).slice(0, 4);

  const visibleTasks = useMemo(() => tasks.filter((task) => {
    const matchesStatus = statusFilter === "All statuses" || task.status === statusFilter;
    const matchesPriority = priorityFilter === "All priorities" || task.priority === priorityFilter;
    const matchesProject = projectFilter === "All projects" || String(task.projectId) === projectFilter;
    const matchesAssignee = assigneeFilter === "All assignees" || String(task.assigneeId || "Unassigned") === assigneeFilter;
    const query = search.trim().toLowerCase();
    const matchesSearch = !query || [task.title, task.project, task.assignee]
      .some((value) => value?.toLowerCase().includes(query));
    const matchesDeadlines = page !== "Deadlines" || (task.status !== "Done" && task.due);
    return matchesStatus && matchesPriority && matchesProject && matchesAssignee && matchesSearch && matchesDeadlines;
  }).sort((a, b) => {
    const rank = { High: 0, Medium: 1, Low: 2 };
    if (page === "Completed History") return (b.completedAt || "").localeCompare(a.completedAt || "");
    return sortBy === "priority"
      ? rank[a.priority] - rank[b.priority] || (a.due || "9999").localeCompare(b.due || "9999")
      : (a.due || "9999").localeCompare(b.due || "9999") || rank[a.priority] - rank[b.priority];
  }), [tasks, statusFilter, priorityFilter, projectFilter, assigneeFilter, search, page, sortBy]);

  function dismissNotification(task) {
    const nextDismissed = [...dismissedNotifications, `${task.id}:${task.due}`];
    setDismissedNotifications(nextDismissed);
    localStorage.setItem(`taskflow-dismissed-notifications-${user?.id || "guest"}`, JSON.stringify(nextDismissed));
  }

  function restoreNotification(task) {
    const nextDismissed = dismissedNotifications.filter((key) => key !== `${task.id}:${task.due}`);
    setDismissedNotifications(nextDismissed);
    localStorage.setItem(`taskflow-dismissed-notifications-${user?.id || "guest"}`, JSON.stringify(nextDismissed));
  }

  async function saveProfileAvatar(event) {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file) return;
    if (!/^image\/(jpeg|png|webp)$/.test(file.type) || file.size > 8 * 1024 * 1024) {
      setError("Choose a JPG, PNG, or WebP image under 8 MB.");
      return;
    }
    setSaving(true);
    setError("");
    try {
      const image = await createImageBitmap(file);
      const side = 320;
      const scale = Math.min(side / image.width, side / image.height, 1);
      const canvas = document.createElement("canvas");
      canvas.width = Math.max(1, Math.round(image.width * scale));
      canvas.height = Math.max(1, Math.round(image.height * scale));
      const context = canvas.getContext("2d");
      context.fillStyle = "#ffffff";
      context.fillRect(0, 0, canvas.width, canvas.height);
      context.drawImage(image, 0, 0, canvas.width, canvas.height);
      image.close();
      const avatar = canvas.toDataURL("image/jpeg", 0.78);
      if (avatar.length > 700000) throw new Error("This image could not be resized small enough. Please choose another photo.");
      const result = await request("/auth/avatar", { method: "PATCH", body: JSON.stringify({ avatar }) });
      const updatedUser = { ...user, avatar: result.avatar };
      localStorage.setItem("taskflow-user", JSON.stringify(updatedUser));
      setUser(updatedUser);
      setUsers((current) => current.map((member) => String(member.id) === String(user.id) ? { ...member, avatar: result.avatar } : member));
      setNotice("Profile photo updated.");
    } catch (photoError) {
      setError(photoError.message || "The profile photo could not be saved.");
    } finally {
      setSaving(false);
    }
  }

  async function removeProfileAvatar() {
    setSaving(true);
    setError("");
    try {
      await request("/auth/avatar", { method: "PATCH", body: JSON.stringify({ avatar: null }) });
      const updatedUser = { ...user, avatar: null };
      localStorage.setItem("taskflow-user", JSON.stringify(updatedUser));
      setUser(updatedUser);
      setUsers((current) => current.map((member) => String(member.id) === String(user.id) ? { ...member, avatar: null } : member));
      setNotice("Profile photo removed.");
    } catch (photoError) {
      setError(photoError.message);
    } finally {
      setSaving(false);
    }
  }

  function signOut() {
    localStorage.removeItem("taskflow-token");
    localStorage.removeItem("taskflow-user");
    setUser(null);
    setTasks([]);
    setProjects([]);
    setUsers([]);
    setError("");
  }

  async function submitAuth(event) {
    event.preventDefault();
    setSaving(true);
    setError("");
    try {
      const route = authMode === "register" ? "/auth/register" : "/auth/login";
      const result = await request(route, {
        method: "POST",
        body: JSON.stringify(authForm),
      });
      localStorage.setItem("taskflow-token", result.token);
      localStorage.setItem("taskflow-user", JSON.stringify(result.user));
      setLoading(true);
      setUser(result.user);
      setPage("Dashboard");
      setSetupRequired(false);
      setAuthForm({ name: "", email: "", password: "" });
      setShowAuthPassword(false);
    } catch (authError) {
      setError(authError.message);
    } finally {
      setSaving(false);
    }
  }

  async function submitProject(event) {
    event.preventDefault();
    setSaving(true);
    setError("");
    try {
      await request("/projects", { method: "POST", body: JSON.stringify(projectForm) });
      setProjectForm({ name: "", description: "", due: "" });
      setShowProjectForm(false);
      setNotice("Project created.");
      await loadWorkspace();
    } catch (saveError) {
      setError(saveError.message);
    } finally {
      setSaving(false);
    }
  }

  async function changeProjectStatus(project, status) {
    const previousStatus = project.status;
    setProjects((current) => current.map((item) => item.id === project.id ? { ...item, status } : item));
    setError("");
    try {
      const updated = await request(`/projects/${project.id}/status`, {
        method: "PATCH",
        body: JSON.stringify({ status }),
      });
      setProjects((current) => current.map((item) => item.id === project.id ? { ...item, status: updated.status } : item));
      setNotice(`${project.name} marked ${status.toLowerCase()}.`);
    } catch (statusError) {
      setProjects((current) => current.map((item) => item.id === project.id ? { ...item, status: previousStatus } : item));
      setError(statusError.message);
      if (statusError.status === 401) signOut();
    }
  }

  async function submitTask(event) {
    event.preventDefault();
    setSaving(true);
    setError("");
    try {
      await request("/tasks", {
        method: "POST",
        body: JSON.stringify({
          ...taskForm,
          projectId: Number(taskForm.projectId),
          assigneeId: taskForm.assigneeId ? Number(taskForm.assigneeId) : null,
        }),
      });
      setTaskForm({ title: "", description: "", projectId: "", assigneeId: "", priority: "Medium", due: "" });
      setShowTaskForm(false);
      setNotice("Task assigned.");
      await loadWorkspace();
    } catch (saveError) {
      setError(saveError.message);
    } finally {
      setSaving(false);
    }
  }

  async function submitUser(event) {
    event.preventDefault();
    setSaving(true);
    setError("");
    try {
      await request("/users", { method: "POST", body: JSON.stringify(userForm) });
      setUserForm({ name: "", email: "", password: "", role: "Team Member" });
      setShowUserForm(false);
      setNotice("Account created.");
      await loadWorkspace();
    } catch (saveError) {
      setError(saveError.message);
    } finally {
      setSaving(false);
    }
  }

  async function submitPasswordReset(event) {
    event.preventDefault();
    setSaving(true);
    setError("");
    try {
      await request(`/users/${resetMember.id}/password`, {
        method: "PATCH",
        body: JSON.stringify({ password: resetPassword }),
      });
      setResetMember(null);
      setResetPassword("");
      setNotice(`Password reset for ${resetMember.name}.`);
    } catch (resetError) {
      setError(resetError.message);
    } finally {
      setSaving(false);
    }
  }

  async function submitOwnPasswordChange(event) {
    event.preventDefault();
    if (passwordChangeForm.newPassword !== passwordChangeForm.confirmPassword) {
      setError("The new passwords do not match.");
      return;
    }
    setSaving(true);
    setError("");
    try {
      await request("/auth/password", {
        method: "PATCH",
        body: JSON.stringify({ currentPassword: passwordChangeForm.currentPassword, newPassword: passwordChangeForm.newPassword }),
      });
      setPasswordChangeForm({ currentPassword: "", newPassword: "", confirmPassword: "" });
      setShowPasswordChange(false);
      setNotice("Your password has been changed.");
    } catch (passwordError) {
      setError(passwordError.message);
    } finally {
      setSaving(false);
    }
  }

  async function changeStatus(task, status) {
    const previous = task.status;
    setTasks((current) => current.map((item) => item.id === task.id ? { ...item, status } : item));
    try {
      const updated = await request(`/tasks/${task.id}/status`, {
        method: "PATCH",
        body: JSON.stringify({ status }),
      });
      setTasks((current) => current.map((item) => item.id === task.id
        ? { ...item, status: updated.status, completedAt: updated.completedAt, completedBy: updated.completedBy }
        : item));
      setNotice("Task status updated.");
    } catch (updateError) {
      setTasks((current) => current.map((item) => item.id === task.id ? { ...item, status: previous } : item));
      setError(updateError.message);
      if (updateError.status === 401) signOut();
    }
  }

  async function openHistory(task) {
    setHistoryTask(task);
    setHistory([]);
    try {
      setHistory(await request(`/tasks/${task.id}/history`));
    } catch (historyError) {
      setError(historyError.message);
      setHistoryTask(null);
    }
  }

  if (checkingSetup) {
    return <div className="screen-state"><span className="spinner" />Connecting to TaskFlow...</div>;
  }

  if (!user) {
    return (
      <div className="auth-page">
        <div className="auth-aside">
          <div className="brand brand-light"><span className="brand-mark">T</span>TaskFlow</div>
          <div className="auth-message">
            <span className="eyebrow">LESS CHAOS. MORE PROGRESS.</span>
            <h1>Good work happens when everyone knows what’s next.</h1>
            <p>One calm place for your team’s projects, tasks, and deadlines.</p>
            <div className="auth-mini-board">
              <span><i className="dot dot-blue" /> Plan together</span>
              <span><i className="dot dot-yellow" /> Stay on track</span>
              <span><i className="dot dot-green" /> Get it done</span>
            </div>
          </div>
          <span className="auth-footnote">TaskFlow · Simple project and assignment tracking</span>
        </div>
        <main className="auth-content">
          <form className="auth-card" onSubmit={submitAuth}>
            <span className="eyebrow">{setupRequired ? "GET STARTED" : "WELCOME BACK"}</span>
            <h2>{setupRequired ? "Create your workspace" : "Sign in to TaskFlow"}</h2>
            <p className="muted">{setupRequired
              ? "Your first account will be the workspace administrator."
              : "Pick up where your team left off."}</p>
            {error && <p className="alert alert-error" role="alert">{error}</p>}
            {(setupRequired || authMode === "register") && (
              <label>
                Full name
                <input autoComplete="name" value={authForm.name} onChange={(event) => setAuthForm({ ...authForm, name: event.target.value })} required maxLength="100" />
              </label>
            )}
            <label>
              Email address
              <input type="email" autoComplete="email" value={authForm.email} onChange={(event) => setAuthForm({ ...authForm, email: event.target.value })} required />
            </label>
            <label>
              Password
              <div className="password-input-wrap"><input type={showAuthPassword ? "text" : "password"} autoComplete={setupRequired || authMode === "register" ? "new-password" : "current-password"} minLength={setupRequired || authMode === "register" ? 8 : undefined} value={authForm.password} onChange={(event) => setAuthForm({ ...authForm, password: event.target.value })} required /><button className="password-visibility-toggle" type="button" aria-label={showAuthPassword ? "Hide password" : "Show password"} aria-pressed={showAuthPassword} onClick={() => setShowAuthPassword(!showAuthPassword)}>{showAuthPassword ? "Hide" : "Show"}</button></div>
              {(setupRequired || authMode === "register") && <small>Use at least 8 characters.</small>}
            </label>
            <button className="button button-primary button-wide" disabled={saving}>{saving ? "Please wait..." : setupRequired ? "Create administrator" : authMode === "register" ? "Create account" : "Sign in"}</button>
            {!setupRequired && <p className="auth-help">Need access? Ask your TaskFlow administrator to create an account.</p>}
          </form>
        </main>
      </div>
    );
  }

  const navigation = [
    { title: "ACTIVITY", items: [["Completed History", "✓"]] },
    { title: "WORKSPACE", items: [
      ["Dashboard", "▦"],
      ["Projects", "▣"],
      [isAdmin ? "All Tasks" : user.role === "Team Member" ? "My Tasks" : "All Tasks", "✓"],
      ["Deadlines", "◷"],
    ] },
    ...(isAdmin ? [{ title: "ADMINISTRATION", items: [["Team", "♧"]] }] : []),
  ];

  return (
    <div className="app-shell">
      {mobileMenuOpen && <button className="mobile-nav-backdrop" aria-label="Close navigation" onClick={() => setMobileMenuOpen(false)} />}
      <aside className={`sidebar ${mobileMenuOpen ? "mobile-open" : ""}`}>
        <div className="brand"><span className="brand-mark">T</span><span>TaskFlow</span></div>
        {navigation.map((group) => (
          <div className="nav-group" key={group.title}>
            <p className="nav-label">{group.title}</p>
            {group.items.map(([label, icon]) => (
              <button key={label} className={`nav-item ${page === label ? "active" : ""}`} onClick={() => { setPage(label); setError(""); setMobileMenuOpen(false); }}>
                <span className="nav-icon">{icon}</span><span>{label}</span>
                {label === "Deadlines" && assignedDeadlineTasks.length > 0 && <span className="nav-badge">{assignedDeadlineTasks.length}</span>}
              </button>
            ))}
          </div>
        ))}
        <div className="sidebar-bottom">
          <div className="sidebar-note">
            <span className="note-icon">✦</span>
            <strong>Small steps add up.</strong>
            <span>Keep your team moving forward.</span>
          </div>
          <button className="profile-button" onClick={signOut} title="Sign out">
            <AvatarImage className="avatar" name={user.name} avatar={user.avatar} />
            <span className="profile-copy"><strong>{user.name}</strong><small>{user.role}</small></span>
            <span className="signout-icon">Log out</span>
          </button>
        </div>
      </aside>

      <main className="main-content">
        <header className="topbar">
          <button className="mobile-menu-button" aria-label="Open navigation menu" onClick={() => setMobileMenuOpen(true)}><span /><span /><span /></button>
          <div className="breadcrumb">Workspace <span>/</span> <strong>{page}</strong></div>
          <div className="topbar-right">
            <span className="today-label">{new Date().toLocaleDateString(undefined, { weekday: "short", month: "short", day: "numeric" })}</span>
            <div className="notification-wrap">
              <button className={"notification-button " + (notificationTasks.length ? "has-notifications" : "")} aria-label="Show task deadline notifications" aria-expanded={showNotifications} onClick={() => setShowNotifications(!showNotifications)}><span aria-hidden="true">&#128276;</span>{notificationTasks.length > 0 && <i>{notificationTasks.length}</i>}</button>
              {showNotifications && <section className="notification-popover">
                <div className="notification-heading"><strong>Task reminders</strong><small>{notificationTasks.length} active</small></div>
                <label className="reminder-setting">Remind me within<select aria-label="Reminder window" value={reminderDays} onChange={(event) => { const days = Number(event.target.value); setReminderDays(days); localStorage.setItem("taskflow-reminder-days-" + (user?.id || "guest"), String(days)); }}><option value="1">1 day</option><option value="3">3 days</option><option value="7">7 days</option><option value="14">14 days</option></select></label>
                {displayedNotifications.slice(0, 6).map((task) => {
                  const reminderKey = task.id + ":" + task.due;
                  const isDismissed = dismissedNotifications.includes(reminderKey);
                  return <div key={task.id} className="notification-item"><button className="notification-item-main" onClick={() => { setPage("Deadlines"); setShowNotifications(false); }}><span className={"reminder-dot " + (task.due < todayString ? "is-overdue" : "")} /><span><strong>{task.title}</strong><small>{task.due < todayString ? "Overdue" : "Due soon"} / {formatDate(task.due)}</small></span></button><button className={"notification-dismiss " + (isDismissed ? "is-dismissed" : "")} aria-label={(isDismissed ? "Restore reminder for " : "Dismiss reminder for ") + task.title} title={isDismissed ? "Restore reminder" : "Dismiss reminder"} onClick={() => isDismissed ? restoreNotification(task) : dismissNotification(task)}>{isDismissed ? "Restore" : String.fromCharCode(215)}</button></div>;
                })}
                {displayedNotifications.length === 0 && <p className="notification-empty">No active reminders. You are all caught up.</p>}
                {dismissedReminderTasks.length > 0 && <button className="notification-footer notification-toggle" onClick={() => setShowDismissedNotifications(!showDismissedNotifications)}>{showDismissedNotifications ? "Hide dismissed" : "Show dismissed (" + dismissedReminderTasks.length + ")"}</button>}
                <button className="notification-footer" onClick={() => { setPage("Deadlines"); setShowNotifications(false); }}>View deadlines</button>
              </section>}
            </div>
            <div className="account-menu-wrap">
              <button className="top-avatar account-menu-button" aria-label="Open account menu" title="Account menu" aria-expanded={showAccountMenu} onClick={() => setShowAccountMenu(!showAccountMenu)}><AvatarImage className="top-avatar-image" name={user.name} avatar={user.avatar} /></button>
              {showAccountMenu && <div className="account-menu-popover"><div className="account-menu-identity"><AvatarImage className="account-menu-avatar" name={user.name} avatar={user.avatar} /><span><strong>{user.name}</strong><small>{user.email}</small></span></div><label className="account-photo-action">{saving ? "Saving photo…" : user.avatar ? "Change profile photo" : "Add profile photo"}<input type="file" accept="image/png,image/jpeg,image/webp" aria-label="Choose profile photo" disabled={saving} onChange={saveProfileAvatar} /></label>{user.avatar && <button className="account-remove-photo" disabled={saving} onClick={removeProfileAvatar}>Remove photo</button>}<button onClick={() => { setShowAccountMenu(false); setShowPasswordChange(true); setPasswordChangeForm({ currentPassword: "", newPassword: "", confirmPassword: "" }); setError(""); }}>Change password</button><button className="account-logout-button" onClick={() => { setShowAccountMenu(false); signOut(); }}>Log out</button></div>}
            </div>
          </div>
        </header>

        <div className="page-content" key={page}>
          {error && <div className="alert alert-error" role="alert"><span>{error}</span><button aria-label="Dismiss error" onClick={() => setError("")}>×</button></div>}
          {notice && <div className="alert alert-success" role="status">{notice}</div>}

          {page === "Dashboard" && (
            <>
              <div className="page-heading">
                <div><span className="eyebrow">YOUR TEAM AT A GLANCE</span><h1>Good {new Date().getHours() < 12 ? "morning" : new Date().getHours() < 18 ? "afternoon" : "evening"}, <span className="greeting-name">{user.name.split(" ")[0]}</span> <span className="wave">✦</span></h1>
                  <p>Here’s what’s happening across your projects today.</p></div>
                {canManage && <button className="button button-primary" onClick={() => { setShowTaskForm(!showTaskForm); setError(""); }}>＋ New task</button>}
              </div>
              {showTaskForm && <TaskForm form={taskForm} setForm={setTaskForm} projects={projects} users={users} onSubmit={submitTask} onCancel={() => setShowTaskForm(false)} saving={saving} />}
              <section className="stat-grid" aria-label="Task summary">
                <StatCard label="Total tasks" value={tasks.length} hint="Across your workspace" color="blue" icon="▤" kind="bars" chartValues={[todoTasks, inProgressTasks, completedTasks, overdueTasks.length]} />
                <StatCard label="Completed" value={completedTasks} hint={`${completionRate}% of all tasks`} color="green" icon="✓" kind="ring" percentage={completionRate} />
                <StatCard label="In progress" value={inProgressTasks} hint="Work underway" color="orange" icon="↗" badge="In progress" />
                <StatCard label="Overdue" value={overdueTasks.length} hint={overdueTasks.length ? "Needs attention" : "All caught up!"} color="rose" icon="!" badge={overdueTasks.length ? "Needs attention" : "On track"} />
              </section>
              <div className="dashboard-grid">
                <section className="panel project-panel">
                  <div className="panel-heading"><div><h2>Projects</h2><p>A snapshot of your active work</p></div><button className="text-button" onClick={() => setPage("Projects")}>View all <span>→</span></button></div>
                  {projects.length === 0 ? <EmptyState title="No projects yet" detail="Create a project to give your tasks a home." action={canManage ? <button className="text-button" onClick={() => { setPage("Projects"); setShowProjectForm(true); }}>Create a project →</button> : null} /> :
                    <div className="project-list">{projects.slice(0, 4).map((project, index) => {
                      const projectTasks = tasks.filter((task) => String(task.projectId) === String(project.id));
                      const team = [...new Map(projectTasks.filter((task) => task.assigneeId || task.assignee).map((task) => {
                        const member = users.find((person) => String(person.id) === String(task.assigneeId));
                        const name = member?.name || task.assignee;
                        return [String(task.assigneeId || name), { id: task.assigneeId || name, name, avatar: member?.avatar || (String(task.assigneeId) === String(user.id) ? user.avatar : null) }];
                      })).values()];
                      return <ProjectRow key={project.id} project={project} index={index} team={team} tasks={projectTasks} />;
                    })}</div>}
                </section>
                <section className="panel reminders-panel">
                  <div className="panel-heading"><div><h2>Coming up</h2><p>Deadlines to keep in view</p></div><span className="panel-icon calendar-heading-icon" aria-label="Calendar">▦</span></div>
                  {overdueTasks.length + dueSoonTasks.length === 0
                    ? <div className="all-clear"><span>✓</span><strong>All clear</strong><p>No overdue tasks or deadlines in the next {reminderDays} days.</p></div>
                    : <div className="reminder-list">{[...overdueTasks, ...dueSoonTasks].slice(0, 4).map((task) => <button className="reminder-item" key={task.id} onClick={() => { setPage("Deadlines"); }}>
                      <span className={`reminder-dot ${task.due < todayString ? "is-overdue" : ""}`} />
                      <span className="reminder-copy"><strong>{task.title}</strong><small>{task.project} · {task.assignee || "Unassigned"}</small></span>
                      <span className="reminder-date-stack"><time>{formatDate(task.due)}</time><span className="reminder-tags"><i className={`reminder-tag priority-tag priority-${task.priority.toLowerCase()}`}>{task.priority} priority</i><i className={`reminder-tag state-tag status-${task.status.toLowerCase().replaceAll(" ", "-")}`}>{task.status}</i><i className={`reminder-tag timing-tag ${task.due < todayString ? "is-overdue" : ""}`}>{task.due < todayString ? "Overdue" : "Upcoming"}</i></span></span>
                    </button>)}</div>}
                </section>
              </div>
              <div className="insight-grid">
                <section className="panel team-preview-panel">
                  <div className="panel-heading"><div><h2>Team members</h2><p>{users.length || dashboardMembers.length} people in this workspace</p></div>{isAdmin && <button className="text-button" onClick={() => setPage("Team")}>View team <span>→</span></button>}</div>
                  {dashboardMembers.length ? <div className="member-strip">{dashboardMembers.map((member, index) => <div className="member-chip" key={member.id}><AvatarImage className={`member-avatar member-avatar-${index % 4}`} name={member.name} avatar={member.avatar} /><strong>{member.name}</strong><small>{member.role}</small></div>)}{isAdmin && <button className="invite-chip" onClick={() => { setPage("Team"); setShowUserForm(true); }} aria-label="Invite a teammate"><span>+</span><small>Invite</small></button>}</div> : <p className="insight-empty">Assign a task to bring your team into view.</p>}
                </section>
                <section className="panel progress-panel">
                  <div className="panel-heading"><div><h2>Task progress</h2><p>A snapshot of work across the workspace</p></div><span className="progress-period">Overall</span></div>
                  <div className="progress-content"><div className="progress-donut" style={{ "--completion": `${completionRate}%` }}><strong>{completionRate}%</strong></div><div className="progress-breakdown"><div className="status-progress-bar"><span className="segment-done" style={{ width: `${tasks.length ? completedTasks / tasks.length * 100 : 0}%` }} /><span className="segment-progress" style={{ width: `${tasks.length ? inProgressTasks / tasks.length * 100 : 0}%` }} /><span className="segment-todo" style={{ width: `${tasks.length ? todoTasks / tasks.length * 100 : 0}%` }} /></div><div className="progress-legend"><span><i className="legend-done" />{completedTasks} completed</span><span><i className="legend-progress" />{inProgressTasks} in progress</span><span><i className="legend-todo" />{todoTasks} to do</span></div></div></div>
                </section>
              </div>
              <TaskTable tasks={[...tasks].sort((a, b) => ({ High: 0, Medium: 1, Low: 2 }[a.priority] - ({ High: 0, Medium: 1, Low: 2 }[b.priority]))).slice(0, 5)} canManage={canManage} loading={loading} onStatus={changeStatus} onHistory={openHistory} title="Tasks to keep in view" detail="High priority work first" empty="Create or assign a task to get started." />
            </>
          )}

          {page === "Projects" && (
            <>
              <div className="page-heading"><div><span className="eyebrow">PLAN AND ORGANIZE</span><h1>Projects</h1><p>Keep related tasks together and see how work is progressing.</p></div>
                {canManage && <button className="button button-primary" onClick={() => { setShowProjectForm(!showProjectForm); setError(""); }}>＋ New project</button>}</div>
              {showProjectForm && <ProjectForm form={projectForm} setForm={setProjectForm} onSubmit={submitProject} onCancel={() => setShowProjectForm(false)} saving={saving} />}
              {loading ? <Loading /> : projects.length ? <>
                <div className="project-status-toolbar"><span>Show projects</span><select aria-label="Filter projects by status" value={projectStatusFilter} onChange={(event) => setProjectStatusFilter(event.target.value)}><option>All project statuses</option>{PROJECT_STATUSES.map((status) => <option key={status}>{status}</option>)}</select><small>{visibleProjects.length} {visibleProjects.length === 1 ? "project" : "projects"}</small></div>
                {visibleProjects.length ? <div className="project-grid">{visibleProjects.map((project, index) => <ProjectCard key={project.id} project={project} index={index} canManage={canManage} onStatus={changeProjectStatus} onClick={() => { setPage("All Tasks"); setSearch(project.name); }} />)}</div> : <EmptyState title="No projects in this view" detail="Try another project status filter." />}
              </> : <EmptyState title="Your project space is ready" detail={canManage ? "Create your first project, then add tasks and invite your team." : "Your assigned projects will show up here."} action={canManage && <button className="button button-primary" onClick={() => setShowProjectForm(true)}>Create a project</button>} />}
            </>
          )}

          {(page === "All Tasks" || page === "My Tasks" || page === "Deadlines" || page === "Completed History") && (
            <>
              <div className="page-heading"><div><span className="eyebrow">{page === "Deadlines" ? "STAY AHEAD" : page === "Completed History" ? "WORK YOU’VE FINISHED" : "MAKE IT HAPPEN"}</span><h1>{page}</h1><p>{page === "Deadlines" ? "See what’s due soon and what needs attention." : page === "Completed History" ? "A record of completed tasks and their activity." : "Every assignment, in one clear view."}</p></div>
                {canManage && <button className="button button-primary" onClick={() => { setShowTaskForm(!showTaskForm); setError(""); }}>＋ New task</button>}</div>
              {showTaskForm && <TaskForm form={taskForm} setForm={setTaskForm} projects={projects} users={users} onSubmit={submitTask} onCancel={() => setShowTaskForm(false)} saving={saving} />}
              {page === "Deadlines" && <div className="deadline-summary"><span><i className="deadline-dot overdue-dot" />{overdueTasks.length} overdue</span><span><i className="deadline-dot soon-dot" />{dueSoonTasks.length} due in {reminderDays} days</span></div>}
              <div className="task-toolbar">
                <label className="search-field"><span aria-hidden="true">&#128269;</span><input aria-label="Search tasks" placeholder="Search tasks, projects, people..." value={search} onChange={(event) => setSearch(event.target.value)} /></label>
                <select aria-label="Filter by project" value={projectFilter} onChange={(event) => setProjectFilter(event.target.value)}><option>All projects</option>{projects.map((project) => <option key={project.id} value={String(project.id)}>{project.name}</option>)}</select>
                <select aria-label="Filter by assignee" value={assigneeFilter} onChange={(event) => setAssigneeFilter(event.target.value)}><option>All assignees</option><option value="Unassigned">Unassigned</option>{Array.from(new Map(tasks.filter((task) => task.assigneeId).map((task) => [String(task.assigneeId), task.assignee]))).map(([id, name]) => <option key={id} value={id}>{name}</option>)}</select>
                <select aria-label="Filter by priority" value={priorityFilter} onChange={(event) => setPriorityFilter(event.target.value)}><option>All priorities</option>{["High", "Medium", "Low"].map((priority) => <option key={priority}>{priority}</option>)}</select>
                <select aria-label="Filter by status" value={statusFilter} onChange={(event) => setStatusFilter(event.target.value)}><option>All statuses</option>{STATUSES.map((status) => <option key={status}>{status}</option>)}</select>
                <select aria-label="Sort tasks" value={sortBy} onChange={(event) => setSortBy(event.target.value)}><option value="priority">Priority: high to low</option><option value="due">Due date: soonest</option></select>
              </div>
              <TaskTable tasks={page === "Completed History" ? visibleTasks.filter((task) => task.status === "Done") : visibleTasks} canManage={canManage} loading={loading} onStatus={changeStatus} onHistory={openHistory} showCompleted={page === "Completed History"} title={page === "Deadlines" ? "Upcoming and overdue" : page === "Completed History" ? "Completed tasks" : "Tasks"} detail={`${page === "Completed History" ? visibleTasks.filter((task) => task.status === "Done").length : visibleTasks.length} assignments`} empty={page === "Deadlines" ? "No upcoming or overdue deadlines. Nice work!" : page === "Completed History" ? "Completed tasks will appear here." : "No tasks match your search yet."} />
            </>
          )}

          {page === "Team" && isAdmin && (
            <>
              <div className="page-heading"><div><span className="eyebrow">WORKSPACE ACCESS</span><h1>Your team</h1><p>Manage the people and roles in your TaskFlow workspace.</p></div>
                <button className="button button-primary" onClick={() => { setShowUserForm(!showUserForm); setError(""); }}>＋ Add teammate</button></div>
              {showUserForm && <UserForm form={userForm} setForm={setUserForm} onSubmit={submitUser} onCancel={() => setShowUserForm(false)} saving={saving} />}
              <section className="panel team-panel"><div className="panel-heading"><div><h2>Workspace members</h2><p>{users.length} people have access</p></div></div>
                <div className="team-list">{users.map((member) => <div className="team-row" key={member.id}><AvatarImage className="avatar" name={member.name} avatar={member.avatar} /><div className="team-person"><strong>{member.name}</strong><small>{member.email}</small></div><span className={`role-tag ${member.role.toLowerCase().replaceAll(" ", "-")}`}>{member.role}</span><button className="button button-quiet reset-member-button" onClick={() => { setResetMember(member); setResetPassword(""); setError(""); }}>Reset password</button></div>)}</div>
              </section>
            </>
          )}
          <footer className="footer">TaskFlow <span>·</span> Simple project and assignment tracking</footer>
        </div>
      </main>

      {showPasswordChange && <div className="modal-backdrop" onMouseDown={(event) => { if (event.target === event.currentTarget && !saving) setShowPasswordChange(false); }}>
        <form className="history-modal reset-modal" onSubmit={submitOwnPasswordChange}>
          <button className="modal-close" type="button" aria-label="Close password change" onClick={() => setShowPasswordChange(false)}>×</button>
          <span className="eyebrow">ACCOUNT SECURITY</span><h2>Change your password</h2><p className="muted">Choose a new password for your TaskFlow account.</p>
          {error && <p className="alert alert-error" role="alert">{error}</p>}
          <label className="reset-password-label">Current password<input type="password" autoComplete="current-password" required value={passwordChangeForm.currentPassword} onChange={(event) => setPasswordChangeForm({ ...passwordChangeForm, currentPassword: event.target.value })} /></label>
          <label className="reset-password-label">New password<input type="password" autoComplete="new-password" minLength="8" required value={passwordChangeForm.newPassword} onChange={(event) => setPasswordChangeForm({ ...passwordChangeForm, newPassword: event.target.value })} /><small>At least 8 characters</small></label>
          <label className="reset-password-label">Confirm new password<input type="password" autoComplete="new-password" minLength="8" required value={passwordChangeForm.confirmPassword} onChange={(event) => setPasswordChangeForm({ ...passwordChangeForm, confirmPassword: event.target.value })} /></label>
          <div className="form-actions"><button className="button button-quiet" type="button" onClick={() => setShowPasswordChange(false)}>Cancel</button><button className="button button-primary" disabled={saving}>{saving ? "Saving..." : "Update password"}</button></div>
        </form>
      </div>}
      {resetMember && <div className="modal-backdrop" onMouseDown={(event) => { if (event.target === event.currentTarget && !saving) setResetMember(null); }}>
        <form className="history-modal reset-modal" onSubmit={submitPasswordReset}>
          <button className="modal-close" type="button" aria-label="Close password reset" onClick={() => setResetMember(null)}>×</button>
          <span className="eyebrow">ACCOUNT SECURITY</span><h2>Reset password</h2><p className="muted">Set a temporary password for {resetMember.name} ({resetMember.email}).</p>
          {error && <p className="alert alert-error" role="alert">{error}</p>}
          <label className="reset-password-label">New temporary password<input type="password" autoComplete="new-password" minLength="8" required value={resetPassword} onChange={(event) => setResetPassword(event.target.value)} /><small>Use at least 8 characters and share it with the account owner.</small></label>
          <div className="form-actions"><button className="button button-quiet" type="button" onClick={() => setResetMember(null)}>Cancel</button><button className="button button-primary" disabled={saving}>{saving ? "Saving..." : "Reset password"}</button></div>
        </form>
      </div>}
      {historyTask && <div className="modal-backdrop" onMouseDown={(event) => { if (event.target === event.currentTarget) setHistoryTask(null); }}>
        <section className="history-modal" role="dialog" aria-modal="true" aria-labelledby="history-title">
          <button className="modal-close" aria-label="Close task history" onClick={() => setHistoryTask(null)}>×</button>
          <span className="eyebrow">TASK ACTIVITY</span><h2 id="history-title">{historyTask.title}</h2><p className="muted">{historyTask.project}</p>
          <div className="history-list">{history.length ? history.map((entry) => <div className="history-entry" key={entry.id}><span className="history-marker" /><div><strong>{entry.oldStatus} <span>→</span> {entry.newStatus}</strong><small>{entry.changedBy || "A teammate"} · {new Date(entry.changedAt).toLocaleString()}</small></div></div>) : <p className="empty-history">{historyTask.status === "Done" ? "This task was completed before activity tracking; its completion event was not recorded." : "No status changes recorded yet."}</p>}</div>
        </section>
      </div>}
    </div>
  );
}

function AvatarImage({ className, name, avatar, title }) {
  return <span className={className} title={title || name} aria-label={name}>{avatar ? <img src={avatar} alt="" /> : name?.charAt(0).toUpperCase()}</span>;
}

function StatCard({ label, value, hint, color, icon, kind, chartValues = [], percentage = 0, badge }) {
  const chartMax = Math.max(...chartValues, 1);
  return <article className={`stat-card stat-card-${color}`}>
    <div className="stat-top"><span>{label}</span><span className={`stat-icon ${color}`}>{icon}</span></div>
    <div className="stat-value-line"><strong className="stat-value">{value}</strong>
      {kind === "ring" && <span className="stat-ring" style={{ "--stat-progress": `${percentage}%` }} aria-label={`${percentage}% complete`}><i>{percentage}%</i></span>}
      {kind === "bars" && <span className="stat-mini-bars" role="img" aria-label="Task counts by status">{chartValues.map((amount, index) => <i key={index} title={`${amount} tasks`} style={{ "--bar-height": `${Math.max(12, amount / chartMax * 100)}%` }} />)}</span>}
      {badge && <span className={`stat-badge ${color === "rose" && value === 0 ? "badge-positive" : `badge-${color}`}`}><i />{badge}</span>}
    </div>
    <small>{hint}</small>
  </article>;
}

function ProjectRow({ project, index, team = [], tasks = [] }) {
  const total = tasks.length || Number(project.taskCount || 0);
  const completed = tasks.length ? tasks.filter((task) => task.status === "Done").length : Number(project.completedCount || 0);
  const percentage = total ? Math.round((completed / total) * 100) : 0;
  const projectStatus = project.status === "Completed" || (total > 0 && completed === total)
    ? "Completed"
    : project.status === "On Hold" ? "On hold"
      : total === 0 || tasks.every((task) => task.status === "To Do") ? "Not started" : "Active";
  return <div className="project-row">
    <span className={`project-mark mark-${index % 4}`}>{project.name.charAt(0).toUpperCase()}</span>
    <div className="project-row-main"><div className="project-row-title"><strong>{project.name}</strong><span>{percentage}%</span></div><div className="progress-track"><span style={{ width: `${percentage}%` }} /></div><small>{total} {total === 1 ? "task" : "tasks"}{project.due ? ` · Due ${formatDate(project.due)}` : ""}</small></div>
    <div className="project-row-team" aria-label={team.length ? `Assigned team: ${team.map((member) => member.name).join(", ")}` : "No assigned team members"}>
      {team.slice(0, 3).map((member, memberIndex) => <AvatarImage className={`project-team-avatar member-avatar-${memberIndex % 4}`} key={member.id} title={member.name} name={member.name} avatar={member.avatar} />)}
      {team.length > 3 && <span className="project-team-more">+{team.length - 3}</span>}
    </div>
    <span className={`project-row-status status-pill-${projectStatus.toLowerCase().replaceAll(" ", "-")}`}><i />{projectStatus}</span>
  </div>;
}

function ProjectCard({ project, index, onClick, canManage, onStatus }) {
  const total = Number(project.taskCount || 0);
  const done = Number(project.completedCount || 0);
  const percentage = total ? Math.round((done / total) * 100) : 0;
  return <article className={"project-card project-status-" + project.status.toLowerCase().replaceAll(" ", "-")}>
    <div className="project-card-top"><span className={"project-mark mark-" + (index % 4)}>{project.name.charAt(0).toUpperCase()}</span>{canManage ? <select className="project-status-select" aria-label={"Status for " + project.name} value={project.status} onChange={(event) => onStatus(project, event.target.value)}>{PROJECT_STATUSES.map((status) => <option key={status}>{status}</option>)}</select> : <span className="project-status"><i />{project.status}</span>}</div>
    <button className="project-card-open" onClick={onClick}><h2>{project.name}</h2><p>{project.description || "A shared space for this project's tasks and progress."}</p><div className="project-card-meta"><span>{total} {total === 1 ? "task" : "tasks"}</span><span>{project.due ? "Due " + formatDate(project.due) : "No deadline"}</span></div><div className="progress-track"><span style={{ width: percentage + "%" }} /></div><div className="project-card-foot"><span>{done} completed</span><strong>{percentage}%</strong></div></button>
  </article>;
}


function TaskTable({ tasks, canManage, loading, onStatus, onHistory, showCompleted = false, title, detail, empty }) {
  return <section className="panel task-panel"><div className="panel-heading"><div><h2>{title}</h2><p>{detail}</p></div><span className="task-count">{tasks.length} {tasks.length === 1 ? "task" : "tasks"}</span></div>
    <div className="table-wrap"><table><thead><tr><th>TASK</th><th>PROJECT</th><th>ASSIGNEE</th><th>PRIORITY</th><th>DUE DATE</th><th>STATUS</th><th aria-label="Actions" /></tr></thead>
      <tbody>{loading ? <tr><td className="table-message" colSpan="7"><Loading /></td></tr> : tasks.length === 0 ? <tr><td className="table-message" colSpan="7">{empty}</td></tr> : tasks.map((task) => {
        const overdue = task.due && task.due < `${new Date().getFullYear()}-${String(new Date().getMonth() + 1).padStart(2, "0")}-${String(new Date().getDate()).padStart(2, "0")}` && task.status !== "Done";
        return <tr key={task.id}><td><strong className="task-title">{task.title}</strong>{task.description && <small className="task-description">{task.description}</small>}{showCompleted && <small className="task-completed-meta">{task.completedAt ? `Completed ${new Date(task.completedAt.replace(" ", "T")).toLocaleString()} by ${task.completedBy || "a teammate"}` : "Completed before activity tracking; completion details were not recorded."}</small>}</td><td>{task.project}</td><td>{task.assignee || <span className="unassigned">Unassigned</span>}</td><td><span className={`priority priority-${task.priority.toLowerCase()}`}>{task.priority}</span></td><td className={overdue ? "due-overdue" : ""}>{overdue && <span className="overdue-label">OVERDUE · </span>}{formatDate(task.due)}</td><td><select className={`status-select status-${task.status.toLowerCase().replaceAll(" ", "-")}`} aria-label={`Status for ${task.title}`} value={task.status} disabled={!canManage && !task.assigneeId} onChange={(event) => onStatus(task, event.target.value)}>{STATUSES.map((status) => <option key={status}>{status}</option>)}</select></td><td><button className="history-button" title="View task history" aria-label={`View history for ${task.title}`} onClick={() => onHistory(task)}>↗</button></td></tr>;
      })}</tbody></table></div>
  </section>;
}

function TaskForm({ form, setForm, projects, users, onSubmit, onCancel, saving }) {
  return <form className="form-panel task-form-panel" onSubmit={onSubmit}><div className="form-heading"><div><h2>New task</h2><p>Give the task a clear owner and deadline.</p></div><button className="icon-button" type="button" onClick={onCancel} aria-label="Close form">×</button></div>
    <div className="form-grid"><label className="span-two">Task name<input autoFocus maxLength="150" value={form.title} onChange={(event) => setForm({ ...form, title: event.target.value })} placeholder="e.g. Prepare project presentation" required /></label>
      <label>Project<select value={form.projectId} onChange={(event) => setForm({ ...form, projectId: event.target.value })} required><option value="">Choose a project</option>{projects.map((project) => <option key={project.id} value={project.id}>{project.name}</option>)}</select></label>
      <label>Assign to<select value={form.assigneeId} onChange={(event) => setForm({ ...form, assigneeId: event.target.value })}><option value="">Unassigned</option>{users.filter((member) => member.role === "Team Member").map((member) => <option key={member.id} value={member.id}>{member.name}</option>)}</select></label>
      <label>Priority<select value={form.priority} onChange={(event) => setForm({ ...form, priority: event.target.value })}><option>Low</option><option>Medium</option><option>High</option></select></label>
      <label>Due date<input type="date" value={form.due} onChange={(event) => setForm({ ...form, due: event.target.value })} /></label>
      <label className="span-two">Description <span className="optional">Optional</span><textarea rows="3" maxLength="5000" value={form.description} onChange={(event) => setForm({ ...form, description: event.target.value })} placeholder="Add helpful context for the assignee" /></label>
    </div>
    {projects.length === 0 && <p className="form-hint">Create a project first before adding tasks.</p>}
    <div className="form-actions"><button type="button" className="button button-quiet" onClick={onCancel}>Cancel</button><button className="button button-primary" disabled={saving || !projects.length}>{saving ? "Saving..." : "Create task"}</button></div>
  </form>;
}

function ProjectForm({ form, setForm, onSubmit, onCancel, saving }) {
  return <form className="form-panel" onSubmit={onSubmit}><div className="form-heading"><div><h2>New project</h2><p>Start with a name, then organize tasks inside.</p></div><button className="icon-button" type="button" onClick={onCancel} aria-label="Close form">×</button></div>
    <div className="form-grid"><label className="span-two">Project name<input autoFocus maxLength="150" value={form.name} onChange={(event) => setForm({ ...form, name: event.target.value })} placeholder="e.g. Website redesign" required /></label><label>Target date<input type="date" value={form.due} onChange={(event) => setForm({ ...form, due: event.target.value })} /></label><label className="span-two">Description <span className="optional">Optional</span><textarea rows="3" maxLength="5000" value={form.description} onChange={(event) => setForm({ ...form, description: event.target.value })} placeholder="What are you working toward?" /></label></div>
    <div className="form-actions"><button type="button" className="button button-quiet" onClick={onCancel}>Cancel</button><button className="button button-primary" disabled={saving}>{saving ? "Saving..." : "Create project"}</button></div>
  </form>;
}

function UserForm({ form, setForm, onSubmit, onCancel, saving }) {
  return <form className="form-panel" onSubmit={onSubmit}><div className="form-heading"><div><h2>Add a teammate</h2><p>Create a login and choose what they can access.</p></div><button className="icon-button" type="button" onClick={onCancel} aria-label="Close form">×</button></div>
    <div className="form-grid"><label>Name<input autoFocus maxLength="100" value={form.name} onChange={(event) => setForm({ ...form, name: event.target.value })} required /></label><label>Email<input type="email" value={form.email} onChange={(event) => setForm({ ...form, email: event.target.value })} required /></label><label>Temporary password<input type="password" minLength="8" value={form.password} onChange={(event) => setForm({ ...form, password: event.target.value })} required /><small>At least 8 characters</small></label><label>Role<select value={form.role} onChange={(event) => setForm({ ...form, role: event.target.value })}>{ROLES.map((role) => <option key={role}>{role}</option>)}</select></label></div>
    <div className="form-actions"><button type="button" className="button button-quiet" onClick={onCancel}>Cancel</button><button className="button button-primary" disabled={saving}>{saving ? "Creating..." : "Create account"}</button></div>
  </form>;
}

function EmptyState({ title, detail, action }) {
  return <div className="empty-state"><span className="empty-illustration">✳</span><h2>{title}</h2><p>{detail}</p>{action}</div>;
}

function Loading() {
  return <div className="loading-inline"><span className="spinner" />Loading your workspace...</div>;
}

export default App;
