import React, { useEffect, useMemo, useState } from "react";
import Dashboard from "./components/Dashboard";
import DealList from "./components/DealList";
import ForecastBoard from "./components/ForecastBoard";
import "./App.css";

const API_BASE_URL = process.env.REACT_APP_API_URL || "http://127.0.0.1:5000";

const USERS = [
  { id: "admin", name: "Admin User", password: "admin123", role: "admin" },
  { id: "1001", name: "Asha Kumar", password: "demo123", role: "employee" },
  { id: "1002", name: "Ravi Shah", password: "demo123", role: "employee" },
  { id: "1003", name: "Neha Patel", password: "demo123", role: "employee" }
];

const EMPLOYEES = USERS.filter((user) => user.role === "employee").map((user) => ({
  id: user.id,
  name: user.name
}));

const generateId = () => `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;

const normalizeActivityHistory = (activityHistory = []) =>
  activityHistory
    .filter(Boolean)
    .map((item, index) => ({
      id: item.id || `${item.date || "activity"}-${index}`,
      date: item.date || new Date().toISOString(),
      clientTalkMinutes: Number(item.clientTalkMinutes || item.client_minutes || 0),
      salesTalkMinutes: Number(item.salesTalkMinutes || item.sales_minutes || 0),
      topic: item.topic || item.notes || `Interaction ${index + 1}`
    }));

const classifyPriority = (score) => {
  if (score >= 75) {
    return "High";
  }

  if (score >= 50) {
    return "Medium";
  }

  return "Low";
};

const normalizeDeal = (deal) => {
  const normalizedPriority = Number(deal.priority_score ?? 0);
  const normalizedRisk = Number(deal.risk_score ?? deal.risk ?? 0);

  return {
    id: deal.id || generateId(),
    ...deal,
    employee_id: String(deal.employee_id ?? ""),
    employee_name: deal.employee_name || "",
    activity_history: normalizeActivityHistory(deal.activity_history || []),
    meetings_followups: Number(deal.meetings_followups ?? deal.num_interactions ?? 0),
    risk: normalizedRisk,
    risk_score: normalizedRisk,
    priority_score: Number(normalizedPriority.toFixed(2)),
    priority_label: deal.priority_label || classifyPriority(normalizedPriority)
  };
};

const getSavedUser = () => {
  const savedUser = localStorage.getItem("currentUser");

  if (!savedUser) {
    return null;
  }

  try {
    return JSON.parse(savedUser);
  } catch {
    return null;
  }
};

function App() {
  const [deals, setDeals] = useState(() => {
    const savedDeals = localStorage.getItem("deals");
    return savedDeals ? JSON.parse(savedDeals).map(normalizeDeal) : [];
  });
  const [currentUser, setCurrentUser] = useState(() => getSavedUser());
  const [currentPage, setCurrentPage] = useState("dashboard");
  const [loginForm, setLoginForm] = useState({
    role: "employee",
    userId: "",
    password: ""
  });
  const [loginError, setLoginError] = useState("");

  useEffect(() => {
    localStorage.setItem("deals", JSON.stringify(deals));
  }, [deals]);

  useEffect(() => {
    if (currentUser) {
      localStorage.setItem("currentUser", JSON.stringify(currentUser));
    } else {
      localStorage.removeItem("currentUser");
    }
  }, [currentUser]);

  const visibleDeals = useMemo(() => {
    if (!currentUser) {
      return [];
    }

    if (currentUser.role === "admin") {
      return deals;
    }

    return deals.filter((deal) => String(deal.employee_id) === String(currentUser.id));
  }, [currentUser, deals]);

  const handleLogin = (event) => {
    event.preventDefault();

    const userId = loginForm.userId.trim();
    const password = loginForm.password;
    const user = USERS.find(
      (item) => item.id === userId && item.password === password && item.role === loginForm.role
    );

    if (!user) {
      setLoginError("Invalid user ID or password.");
      return;
    }

    if (user.role === "employee") {
      setDeals((currentDeals) =>
        currentDeals.map((deal) =>
          deal.employee_id
            ? deal
            : normalizeDeal({
                ...deal,
                employee_id: user.id,
                employee_name: user.name
              })
        )
      );
    }

    setCurrentUser({
      id: user.id,
      name: user.name,
      role: user.role
    });
    setLoginError("");
    setLoginForm({ role: "employee", userId: "", password: "" });
    setCurrentPage("dashboard");
  };

  const handleLogout = () => {
    setCurrentUser(null);
    setCurrentPage("dashboard");
    setLoginError("");
  };

  const addDeal = (deal) => {
    if (!currentUser) {
      throw new Error("Please log in before adding deals.");
    }

    setDeals((currentDeals) => [
      ...currentDeals,
      normalizeDeal({
        ...deal,
        employee_id: deal.employee_id || currentUser.id,
        employee_name: deal.employee_name || currentUser.name
      })
    ]);
  };

  const deleteDeal = (dealId) => {
    setDeals((currentDeals) => currentDeals.filter((deal) => deal.id !== dealId));
  };

  const updateDeal = async (dealId, updatedFields) => {
    const existingDeal = deals.find((item) => item.id === dealId);
    if (!existingDeal) {
      throw new Error("Deal not found.");
    }

    const predictionPayload = {
      deal_value: Number(updatedFields.deal_value),
      stage: Number(updatedFields.stage),
      engagement_score: Number(updatedFields.engagement_score),
      days_in_pipeline: Number(updatedFields.days_in_pipeline),
      num_interactions: Number(updatedFields.num_interactions),
      decision_maker_involved: Number(updatedFields.decision_maker_involved)
    };

    const response = await fetch(`${API_BASE_URL}/predict`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json"
      },
      body: JSON.stringify(predictionPayload)
    });

    const data = await response.json();
    if (!response.ok) {
      throw new Error(data.error || "Unable to rescore deal.");
    }

    const updatedDeal = normalizeDeal({
      ...existingDeal,
      ...updatedFields,
      ...data,
      id: dealId,
      employee_id: updatedFields.employee_id || existingDeal.employee_id,
      employee_name: updatedFields.employee_name || existingDeal.employee_name
    });

    setDeals((currentDeals) =>
      currentDeals.map((deal) => (deal.id === dealId ? updatedDeal : deal))
    );

    return updatedDeal;
  };

  const clearAllDeals = () => {
    if (!currentUser) {
      return;
    }

    if (currentUser.role === "admin") {
      setDeals([]);
      return;
    }

    setDeals((currentDeals) =>
      currentDeals.filter((deal) => String(deal.employee_id) !== String(currentUser.id))
    );
  };

  const exportDeals = (visibleRows = visibleDeals) => {
    if (!visibleRows.length) {
      return;
    }

    const rows = visibleRows.map((deal) => ({
      employee_id: deal.employee_id || "",
      employee_name: deal.employee_name || "",
      deal_value: deal.deal_value,
      stage: deal.stage,
      win_probability: Number(deal.win_probability || 0).toFixed(4),
      expected_revenue: Number(deal.expected_revenue || 0).toFixed(2),
      risk: deal.risk,
      priority_score: Number(deal.priority_score || 0).toFixed(2),
      priority_label: deal.priority_label || "",
      explanation: Array.isArray(deal.explanation) ? deal.explanation.join(" | ") : ""
    }));

    const headers = Object.keys(rows[0]);
    const csv = [
      headers.join(","),
      ...rows.map((row) =>
        headers
          .map((header) => `"${String(row[header]).replace(/"/g, '""')}"`)
          .join(",")
      )
    ].join("\n");

    const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = "opportunity-deals.csv";
    link.click();
    URL.revokeObjectURL(url);
  };

  const renderPage = () => {
    switch (currentPage) {
      case "deals":
        return (
          <section className="deals-page-shell">
            <div className="dashboard-panel">
              <DealList
                deals={visibleDeals}
                currentUser={currentUser}
                deleteDeal={deleteDeal}
                updateDeal={updateDeal}
                clearAllDeals={clearAllDeals}
                exportDeals={() => exportDeals(visibleDeals)}
              />
            </div>
          </section>
        );
      case "forecast":
        return <ForecastBoard deals={visibleDeals} />;
      default:
        return (
          <Dashboard
            deals={visibleDeals}
            addDeal={addDeal}
            currentUser={currentUser}
            employeeOptions={EMPLOYEES}
          />
        );
    }
  };

  if (!currentUser) {
    return (
      <div className="login-shell">
        <div className="login-card dashboard-panel">
          <span className="panel-kicker">Authentication</span>
          <h1>Sign in to your deal workspace</h1>
          <p>Admins can see every deal. Employees only see the deals assigned to them.</p>

          <form className="login-form" onSubmit={handleLogin}>
            <label className="control-group">
              <span>Role</span>
              <select
                value={loginForm.role}
                onChange={(event) =>
                  setLoginForm((current) => ({ ...current, role: event.target.value }))
                }
              >
                <option value="employee">Employee</option>
                <option value="admin">Admin</option>
              </select>
            </label>

            <label className="control-group">
              <span>User ID</span>
              <input
                type="text"
                placeholder="admin or 1001"
                value={loginForm.userId}
                onChange={(event) =>
                  setLoginForm((current) => ({ ...current, userId: event.target.value }))
                }
              />
            </label>

            <label className="control-group">
              <span>Password</span>
              <input
                type="password"
                placeholder="Password"
                value={loginForm.password}
                onChange={(event) =>
                  setLoginForm((current) => ({ ...current, password: event.target.value }))
                }
              />
            </label>

            {loginError ? <div className="field-error">{loginError}</div> : null}

            <button type="submit" className="primary-button">
              Login
            </button>
          </form>

          <div className="login-hint">
            <span>Demo access</span>
            <p>
              Admin: admin / admin123. Employees: 1001 / demo123, 1002 / demo123, 1003 / demo123.
            </p>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="app-shell">
      <div className="app-glow app-glow-left" />
      <div className="app-glow app-glow-right" />

      <main className="app-container">
        <header className="hero-card">
          <div className="hero-copy">
            <span className="eyebrow">Sales Intelligence Workspace</span>
            <h1>Opportunity Scoring Dashboard</h1>
            <p>
              Track pipeline quality, spot the strongest deals fast, and keep
              your revenue view organized in one place.
            </p>
          </div>

          <div className="hero-metrics">
            <div className="hero-metric-card">
              <span>Signed in as</span>
              <strong>
                {currentUser.name} ({currentUser.id})
              </strong>
            </div>
            <div className="hero-metric-card">
              <span>Role</span>
              <strong>{currentUser.role === "admin" ? "Admin" : "Employee"}</strong>
            </div>
          </div>
        </header>

        <div className="app-layout">
          <div className="app-nav">
            <button
              type="button"
              className={`nav-chip ${currentPage === "dashboard" ? "nav-chip-active" : ""}`}
              onClick={() => setCurrentPage("dashboard")}
            >
              Dashboard
            </button>
            <button
              type="button"
              className={`nav-chip ${currentPage === "deals" ? "nav-chip-active" : ""}`}
              onClick={() => setCurrentPage("deals")}
            >
              {currentUser.role === "admin" ? "All Deals" : "My Deals"}
            </button>
            <button
              type="button"
              className={`nav-chip ${currentPage === "forecast" ? "nav-chip-active" : ""}`}
              onClick={() => setCurrentPage("forecast")}
            >
              Forecast Board
            </button>
            <button type="button" className="nav-chip" onClick={handleLogout}>
              Logout
            </button>
          </div>

          <section className="page-content">{renderPage()}</section>
        </div>
      </main>
    </div>
  );
}

export default App;
