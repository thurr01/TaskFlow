# TaskFlow

TaskFlow is a web-based project and assignment tracker for small teams. It brings projects, assigned tasks, deadlines, status updates, and progress into one place.

## What it does

- **Administrator:** creates accounts and manages workspace access.
- **Project Manager:** creates projects, assigns tasks, sets priorities and due dates, and monitors progress.
- **Team Member:** sees assigned work and updates its status.
- **Dashboard:** summarizes work, project progress, upcoming deadlines, and overdue tasks.
- **Task history:** records who changed a task's status and when.

Task statuses are **To Do**, **In Progress**, and **Done**. Priorities are **Low**, **Medium**, and **High**. Reminders are shown inside the app; email, calendar integration, mobile apps, chat, billing, and file management are outside the current scope.

## Requirements

- Node.js 20.19+ or 22.12+ and npm (required by the Vite version used here)
- MySQL 8 or newer

## Setup

1. Create the database and tables by running `server/database.sql` in MySQL Workbench, or from the repository root:

   ```powershell
   mysql -u root -p < server/database.sql
   ```

2. Create the backend environment file:

   ```powershell
   Copy-Item server/example.env server/.env
   ```

   Edit `server/.env` with your MySQL host, username, password, and database. Set `DB_NAME=taskflow_db`, and replace `JWT_SECRET` with a private random value of at least 32 characters. For example, from the `server` directory:

   ```powershell
   node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"
   ```

3. Install dependencies if they are not already installed:

   ```powershell
   cd server
   npm install
   cd ..\client
   npm install
   ```

4. Start the backend and frontend in separate terminals:

   ```powershell
   cd server
   npm start
   ```

   ```powershell
   cd client
   npm run dev
   ```

   Open the Vite URL shown in the frontend terminal (normally `http://localhost:5173`). The API runs on `http://localhost:5000` by default. Change `CLIENT_ORIGIN` and `PORT` in `server/.env` if your local URLs differ.

5. On the first visit, create the initial administrator account. Once setup is complete, the administrator can create Project Manager and Team Member accounts from **Team**.

### Account recovery

An Administrator can reset a teammate’s password from **Team → Reset password**. The new password must be at least 8 characters; share it with the account owner through a trusted channel.

Signed-in users can change their password and add or remove their profile photo from the account menu in the top bar. Profile photos are saved with the user account and shown in team and project avatars. Administrators and Project Managers can update project status and filter the Projects page by Active, Completed, or On Hold.

If no Administrator can sign in, run the local recovery command from the `server` directory. It promotes the selected existing account to Administrator and prints a generated temporary password once:

```powershell
node recover-admin.js account@example.com
```

This command requires a working `server/.env` and database access. Only run it on a machine you trust, and change the temporary password after signing in.

To point the frontend at a different API URL, set `VITE_API_URL` in a `client/.env` file, for example `VITE_API_URL=http://localhost:5000/api`.

## API

All endpoints except `/`, `/api/auth/status`, `/api/auth/register`, and `/api/auth/login` require a bearer token. Role permissions are enforced by the API, not only by the interface.

| Method | Route | Description |
| --- | --- | --- |
| `GET` | `/` | API health check |
| `GET` | `/api/auth/status` | Check whether first-account setup is required |
| `POST` | `/api/auth/register` | Create the first Administrator account |
| `POST` | `/api/auth/login` | Sign in |
| `PATCH` | `/api/auth/password` | Change the signed-in user's password |
| `GET` | `/api/users` | List workspace members (Administrator / Project Manager) |
| `POST` | `/api/users` | Create a user (Administrator) |
| `PATCH` | `/api/users/:id/password` | Reset a user password (Administrator) |
| `GET` | `/api/projects` | List visible projects |
| `POST` | `/api/projects` | Create a project (Administrator / Project Manager) |
| `PATCH` | `/api/projects/:id/status` | Set project status to Active, Completed, or On Hold (Administrator / Project Manager) |
| `GET` | `/api/tasks` | List visible tasks; accepts `projectId`, `status`, and `search` filters |
| `POST` | `/api/tasks` | Create and assign a task (Administrator / Project Manager) |
| `PATCH` | `/api/tasks/:id/status` | Update a task status and record its history |
| `GET` | `/api/tasks/:id/history` | View a task's status history |

Team Members only receive their assigned tasks and can only update those tasks. Database setup and connection settings are managed through `server/database.sql` and `server/.env`.

## Project team

BS Information Technology – 2A

- Addi, Zhanica M.
- Alumbullo, Jesse Martine P.
- Guarte, Alaine B.
- Montero, Marlvince Arthur A.
- Taradji, Fhadz Cedrick F.
- Viadnes, Caesar Sean G.

Adviser: John Fredrick N. Lim
