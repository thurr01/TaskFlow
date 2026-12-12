const express = require("express");
const cors = require("cors");
const bcrypt = require("bcryptjs");
const jwt = require("jsonwebtoken");
require("dotenv").config();
const db = require("./db");

if (!process.env.JWT_SECRET || process.env.JWT_SECRET.length < 32) {
    throw new Error("JWT_SECRET must be set to a random value of at least 32 characters.");
}

const app = express();
const roles = ["Administrator", "Project Manager", "Team Member"];
const statuses = ["To Do", "In Progress", "Done"];
const priorities = ["Low", "Medium", "High"];
const projectStatuses = ["Active", "Completed", "On Hold"];

app.use(cors({
    origin: process.env.CLIENT_ORIGIN || "http://localhost:5173"
}));
app.use(express.json({ limit: "1mb" }));

function fail(status, message) {
    const error = new Error(message);
    error.status = status;
    throw error;
}

function requireAuth(req, res, next) {
    const token = req.headers.authorization?.replace(/^Bearer\s+/i, "");
    if (!token) {
        return res.status(401).json({ message: "Please sign in to continue." });
    }

    try {
        req.user = jwt.verify(token, process.env.JWT_SECRET);
        next();
    } catch {
        return res.status(401).json({ message: "Your session has expired. Please sign in again." });
    }
}

function allowRoles(...allowedRoles) {
    return (req, res, next) => {
        if (!allowedRoles.includes(req.user.role)) {
            return res.status(403).json({ message: "You do not have permission to do that." });
        }
        next();
    };
}

function validId(value) {
    return /^\d+$/.test(String(value)) && Number(value) > 0;
}

function validDate(value) {
    if (value == null || value === "") return true;
    if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
    const date = new Date(`${value}T00:00:00Z`);
    return !Number.isNaN(date.getTime()) && date.toISOString().slice(0, 10) === value;
}

function issueToken(user) {
    return jwt.sign(
        { id: user.user_id, name: user.full_name, email: user.email, role: user.role },
        process.env.JWT_SECRET,
        { expiresIn: "12h" }
    );
}

app.get("/", (req, res) => {
    res.json({ message: "TaskFlow API is running." });
});

app.get("/api/auth/status", async (req, res, next) => {
    try {
        const [rows] = await db.query("SELECT COUNT(*) AS user_count FROM users");
        res.json({ setupRequired: rows[0].user_count === 0 });
    } catch (error) {
        next(error);
    }
});

app.post("/api/auth/register", async (req, res, next) => {
    let connection;
    try {
        const name = String(req.body.name || "").trim();
        const email = String(req.body.email || "").trim().toLowerCase();
        const password = String(req.body.password || "");
        if (!name || name.length > 100 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) ||
            email.length > 100 || password.length < 8) {
            fail(400, "Enter a name, valid email, and password with at least 8 characters.");
        }

        connection = await db.getConnection();
        const [lockRows] = await connection.query("SELECT GET_LOCK('taskflow_initial_admin', 10) AS acquired");
        if (lockRows[0].acquired !== 1) {
            fail(503, "Account setup is busy. Please try again.");
        }

        const [users] = await connection.query("SELECT user_id FROM users LIMIT 1");
        if (users.length) {
            fail(403, "Initial setup is already complete. Ask an administrator to create your account.");
        }

        const passwordHash = await bcrypt.hash(password, 12);
        const [result] = await connection.query(
            "INSERT INTO users (full_name, email, password, role) VALUES (?, ?, ?, 'Administrator')",
            [name, email, passwordHash]
        );
        const user = { user_id: result.insertId, full_name: name, email, role: "Administrator" };
        res.status(201).json({ token: issueToken(user), user: { id: user.user_id, name, email, role: user.role } });
    } catch (error) {
        if (error.code === "ER_DUP_ENTRY") {
            error.status = 409;
            error.message = "An account with that email already exists.";
        }
        next(error);
    } finally {
        if (connection) {
            try {
                await connection.query("SELECT RELEASE_LOCK('taskflow_initial_admin')");
            } finally {
                connection.release();
            }
        }
    }
});

app.post("/api/auth/login", async (req, res, next) => {
    try {
        const email = String(req.body.email || "").trim().toLowerCase();
        const password = String(req.body.password || "");
        const [users] = await db.query(
            "SELECT user_id, full_name, email, password, role, avatar_data FROM users WHERE email = ? LIMIT 1",
            [email]
        );
        if (!users.length || !(await bcrypt.compare(password, users[0].password))) {
            fail(401, "Email or password is incorrect.");
        }
        const user = users[0];
        res.json({
            token: issueToken(user),
            user: { id: user.user_id, name: user.full_name, email: user.email, role: user.role, avatar: user.avatar_data }
        });
    } catch (error) {
        next(error);
    }
});

app.patch("/api/auth/avatar", requireAuth, async (req, res, next) => {
    try {
        const avatar = req.body.avatar;
        if (avatar !== null && (typeof avatar !== "string" || avatar.length > 700000 ||
            !/^data:image\/(?:jpeg|png|webp);base64,[A-Za-z0-9+/]+={0,2}$/.test(avatar))) {
            fail(400, "Choose a valid image under 8 MB.");
        }
        await db.query("UPDATE users SET avatar_data = ? WHERE user_id = ?", [avatar, req.user.id]);
        res.json({ avatar });
    } catch (error) {
        next(error);
    }
});

app.patch("/api/auth/password", requireAuth, async (req, res, next) => {
    try {
        const currentPassword = String(req.body.currentPassword || "");
        const newPassword = String(req.body.newPassword || "");
        if (newPassword.length < 8) fail(400, "The new password must have at least 8 characters.");
        const [users] = await db.query("SELECT password FROM users WHERE user_id = ?", [req.user.id]);
        if (!users.length || !(await bcrypt.compare(currentPassword, users[0].password))) {
            fail(401, "The current password is incorrect.");
        }
        const passwordHash = await bcrypt.hash(newPassword, 12);
        await db.query("UPDATE users SET password = ? WHERE user_id = ?", [passwordHash, req.user.id]);
        res.json({ message: "Password changed successfully." });
    } catch (error) {
        next(error);
    }
});

app.get("/api/users", requireAuth, allowRoles("Administrator", "Project Manager"), async (req, res, next) => {
    try {
        const [users] = await db.query(
            "SELECT user_id AS id, full_name AS name, email, role, avatar_data AS avatar FROM users ORDER BY full_name"
        );
        res.json(users);
    } catch (error) {
        next(error);
    }
});

app.post("/api/users", requireAuth, allowRoles("Administrator"), async (req, res, next) => {
    try {
        const name = String(req.body.name || "").trim();
        const email = String(req.body.email || "").trim().toLowerCase();
        const password = String(req.body.password || "");
        const role = req.body.role;
        if (!name || name.length > 100 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) ||
            email.length > 100 || password.length < 8 || !roles.includes(role)) {
            fail(400, "Provide a name, valid email, password with at least 8 characters, and valid role.");
        }
        const passwordHash = await bcrypt.hash(password, 12);
        const [result] = await db.query(
            "INSERT INTO users (full_name, email, password, role) VALUES (?, ?, ?, ?)",
            [name, email, passwordHash, role]
        );
        res.status(201).json({ id: result.insertId, name, email, role });
    } catch (error) {
        if (error.code === "ER_DUP_ENTRY") {
            error.status = 409;
            error.message = "An account with that email already exists.";
        }
        next(error);
    }
});

app.patch("/api/users/:id/password", requireAuth, allowRoles("Administrator"), async (req, res, next) => {
    try {
        const userId = req.params.id;
        const password = String(req.body.password || "");
        if (!validId(userId) || password.length < 8) {
            fail(400, "Provide a valid account and a password with at least 8 characters.");
        }
        const [users] = await db.query("SELECT user_id FROM users WHERE user_id = ?", [userId]);
        if (!users.length) fail(404, "Account not found.");
        const passwordHash = await bcrypt.hash(password, 12);
        await db.query("UPDATE users SET password = ? WHERE user_id = ?", [passwordHash, userId]);
        res.json({ message: "Password reset successfully." });
    } catch (error) {
        next(error);
    }
});

app.get("/api/projects", requireAuth, async (req, res, next) => {
    try {
        const memberFilter = req.user.role === "Team Member"
            ? "WHERE p.project_id IN (SELECT project_id FROM tasks WHERE assigned_to = ?)"
            : "";
        const params = req.user.role === "Team Member" ? [req.user.id] : [];
        const [projects] = await db.query(
            `SELECT p.project_id AS id, p.project_name AS name, p.description,
                p.manager_id AS managerId, u.full_name AS manager,
                p.status, DATE_FORMAT(p.due_date, '%Y-%m-%d') AS due,
                COUNT(DISTINCT t.task_id) AS taskCount,
                SUM(t.status = 'Done') AS completedCount
             FROM projects p
             LEFT JOIN users u ON u.user_id = p.manager_id
             LEFT JOIN tasks t ON t.project_id = p.project_id
             ${memberFilter}
             GROUP BY p.project_id
             ORDER BY p.created_at DESC`,
            params
        );
        res.json(projects);
    } catch (error) {
        next(error);
    }
});

app.post("/api/projects", requireAuth, allowRoles("Administrator", "Project Manager"), async (req, res, next) => {
    try {
        const name = String(req.body.name || "").trim();
        const description = String(req.body.description || "").trim();
        const due = req.body.due || null;
        if (!name || name.length > 150 || description.length > 5000 || !validDate(due)) {
            fail(400, "Enter a project name (up to 150 characters), a valid due date, and a description under 5000 characters.");
        }
        const [result] = await db.query(
            "INSERT INTO projects (project_name, description, manager_id, due_date) VALUES (?, ?, ?, ?)",
            [name, description || null, req.user.id, due]
        );
        res.status(201).json({
            id: result.insertId,
            name,
            description,
            managerId: req.user.id,
            manager: req.user.name,
            status: "Active",
            due,
            taskCount: 0,
            completedCount: 0
        });
    } catch (error) {
        next(error);
    }
});

app.patch("/api/projects/:id/status", requireAuth, allowRoles("Administrator", "Project Manager"), async (req, res, next) => {
    try {
        const projectId = req.params.id;
        const { status } = req.body;
        if (!validId(projectId) || !projectStatuses.includes(status)) {
            fail(400, "Provide a valid project and status.");
        }
        const [projects] = await db.query("SELECT project_id FROM projects WHERE project_id = ?", [projectId]);
        if (!projects.length) fail(404, "Project not found.");
        await db.query("UPDATE projects SET status = ? WHERE project_id = ?", [status, projectId]);
        res.json({ id: Number(projectId), status });
    } catch (error) {
        next(error);
    }
});

app.get("/api/tasks", requireAuth, async (req, res, next) => {
    try {
        const conditions = [];
        const params = [];
        if (req.user.role === "Team Member") {
            conditions.push("t.assigned_to = ?");
            params.push(req.user.id);
        }
        if (req.query.projectId) {
            if (!validId(req.query.projectId)) fail(400, "Invalid project.");
            conditions.push("t.project_id = ?");
            params.push(Number(req.query.projectId));
        }
        if (req.query.status) {
            if (!statuses.includes(req.query.status)) fail(400, "Invalid task status.");
            conditions.push("t.status = ?");
            params.push(req.query.status);
        }
        if (req.query.search) {
            conditions.push("(t.task_title LIKE ? OR p.project_name LIKE ? OR u.full_name LIKE ?)");
            const search = `%${String(req.query.search).trim()}%`;
            params.push(search, search, search);
        }
        const where = conditions.length ? `WHERE ${conditions.join(" AND ")}` : "";
        const [tasks] = await db.query(
            `SELECT t.task_id AS id, t.task_title AS title, t.description,
                t.project_id AS projectId, p.project_name AS project,
                t.assigned_to AS assigneeId, u.full_name AS assignee,
                t.created_by AS createdBy, t.priority, t.status,
                DATE_FORMAT(t.due_date, '%Y-%m-%d') AS due,
                DATE_FORMAT(t.created_at, '%Y-%m-%d') AS createdAt,
                DATE_FORMAT(completion.changed_at, '%Y-%m-%d %H:%i:%s') AS completedAt,
                completed_user.full_name AS completedBy
             FROM tasks t
             JOIN projects p ON p.project_id = t.project_id
             LEFT JOIN users u ON u.user_id = t.assigned_to
             LEFT JOIN task_history completion ON completion.history_id = (
                SELECT h.history_id FROM task_history h
                WHERE h.task_id = t.task_id AND h.new_status = 'Done'
                ORDER BY h.changed_at DESC, h.history_id DESC LIMIT 1
             )
             LEFT JOIN users completed_user ON completed_user.user_id = completion.changed_by
             ${where}
             ORDER BY (t.due_date IS NULL), t.due_date ASC, t.created_at DESC`,
            params
        );
        res.json(tasks);
    } catch (error) {
        next(error);
    }
});

app.post("/api/tasks", requireAuth, allowRoles("Administrator", "Project Manager"), async (req, res, next) => {
    try {
        const title = String(req.body.title || "").trim();
        const description = String(req.body.description || "").trim();
        const projectId = Number(req.body.projectId);
        const assigneeId = req.body.assigneeId ? Number(req.body.assigneeId) : null;
        const priority = req.body.priority || "Medium";
        const due = req.body.due || null;
        if (!title || title.length > 150 || description.length > 5000 ||
            !validId(projectId) || !priorities.includes(priority) || !validDate(due) ||
            (assigneeId !== null && !validId(assigneeId))) {
            fail(400, "Provide a task title, project, valid priority, and valid due date.");
        }
        const [projects] = await db.query("SELECT project_id FROM projects WHERE project_id = ?", [projectId]);
        if (!projects.length) fail(404, "Project not found.");
        if (assigneeId !== null) {
            const [users] = await db.query(
                "SELECT user_id FROM users WHERE user_id = ? AND role = 'Team Member'",
                [assigneeId]
            );
            if (!users.length) fail(400, "Choose an existing team member to assign this task to.");
        }
        const [result] = await db.query(
            `INSERT INTO tasks
                (project_id, assigned_to, created_by, task_title, description, priority, due_date)
             VALUES (?, ?, ?, ?, ?, ?, ?)`,
            [projectId, assigneeId, req.user.id, title, description || null, priority, due]
        );
        res.status(201).json({
            id: result.insertId,
            title,
            description,
            projectId,
            assigneeId,
            priority,
            status: "To Do",
            due
        });
    } catch (error) {
        next(error);
    }
});

app.patch("/api/tasks/:id/status", requireAuth, async (req, res, next) => {
    let connection;
    try {
        const taskId = req.params.id;
        const { status } = req.body;
        if (!validId(taskId) || !statuses.includes(status)) fail(400, "Provide a valid task and status.");

        connection = await db.getConnection();
        await connection.beginTransaction();
        const [tasks] = await connection.query(
            "SELECT task_id, assigned_to, status FROM tasks WHERE task_id = ? FOR UPDATE",
            [taskId]
        );
        if (!tasks.length) fail(404, "Task not found.");
        const task = tasks[0];
        if (req.user.role === "Team Member" && Number(task.assigned_to) !== Number(req.user.id)) {
            fail(403, "You can only update tasks assigned to you.");
        }

        if (task.status !== status) {
            await connection.query("UPDATE tasks SET status = ? WHERE task_id = ?", [status, taskId]);
            await connection.query(
                `INSERT INTO task_history (task_id, changed_by, old_status, new_status)
                 VALUES (?, ?, ?, ?)`,
                [taskId, req.user.id, task.status, status]
            );
        }
        let completion = { completedAt: null, completedBy: null };
        if (status === "Done") {
            const [completionRows] = await connection.query(
                `SELECT DATE_FORMAT(h.changed_at, '%Y-%m-%d %H:%i:%s') AS completedAt,
                    u.full_name AS completedBy
                 FROM task_history h
                 LEFT JOIN users u ON u.user_id = h.changed_by
                 WHERE h.task_id = ? AND h.new_status = 'Done'
                 ORDER BY h.changed_at DESC, h.history_id DESC LIMIT 1`,
                [taskId]
            );
            completion = completionRows[0] || completion;
        }
        await connection.commit();
        res.json({ id: Number(taskId), status, ...completion });
    } catch (error) {
        if (connection) await connection.rollback();
        next(error);
    } finally {
        if (connection) connection.release();
    }
});

app.get("/api/tasks/:id/history", requireAuth, async (req, res, next) => {
    try {
        if (!validId(req.params.id)) fail(400, "Invalid task.");
        const [tasks] = await db.query(
            "SELECT assigned_to FROM tasks WHERE task_id = ?",
            [req.params.id]
        );
        if (!tasks.length) fail(404, "Task not found.");
        if (req.user.role === "Team Member" && Number(tasks[0].assigned_to) !== Number(req.user.id)) {
            fail(403, "You do not have permission to view this task history.");
        }
        const [history] = await db.query(
            `SELECT h.history_id AS id, h.old_status AS oldStatus, h.new_status AS newStatus,
                h.changed_at AS changedAt, u.full_name AS changedBy
             FROM task_history h
             LEFT JOIN users u ON u.user_id = h.changed_by
             WHERE h.task_id = ?
             ORDER BY h.changed_at DESC`,
            [req.params.id]
        );
        res.json(history);
    } catch (error) {
        next(error);
    }
});

app.use((error, req, res, next) => {
    if (res.headersSent) return next(error);
    const status = error.status || 500;
    if (status >= 500) console.error("TaskFlow API error:", error);
    res.status(status).json({
        message: status >= 500 ? "The request could not be completed. Check the server and database configuration." : error.message
    });
});

const PORT = Number(process.env.PORT || 5000);
db.initialize()
    .then(() => {
        app.listen(PORT, () => {
            console.log(`TaskFlow API running on http://localhost:${PORT}`);
        });
    })
    .catch((error) => {
        console.error("TaskFlow could not initialize its database:", error);
        process.exitCode = 1;
    });
