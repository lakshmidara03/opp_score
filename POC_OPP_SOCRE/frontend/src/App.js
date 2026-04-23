import React, { useEffect, useMemo, useState } from "react";
import Dashboard from "./components/Dashboard";
import DealList from "./components/DealList";
import ForecastBoard from "./components/ForecastBoard";
import "./App.css";

const API_BASE_URL = process.env.REACT_APP_API_URL || "http://127.0.0.1:5000";

const DEMO_USERS = [
  { id: "admin", name: "Admin User", password: "admin123", role: "admin" },
  { id: "1001", name: "Asha Kumar", password: "demo123", role: "employee" },
  { id: "1002", name: "Ravi Shah", password: "demo123", role: "employee" },
  { id: "1003", name: "Neha Patel", password: "demo123", role: "employee" }
];

const REGISTERED_USERS_KEY = "registeredUsers";

const EMPLOYEES = DEMO_USERS.filter((user) => user.role === "employee").map((user) => ({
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

const classifyRisk = (probability, deal = {}) => {
  let rawRisk = (1 - Math.min(Math.max(Number(probability || 0), 0), 1)) * 55;
  const engagementScore = Number(deal.engagement_score ?? 0);
  const numInteractions = Number(deal.num_interactions ?? deal.meetings_followups ?? 0);
  const decisionMakerInvolved = Number(deal.decision_maker_involved ?? 0);
  const daysInPipeline = Number(deal.days_in_pipeline ?? 0);
  const stage = Number(deal.stage ?? 1);

  if (engagementScore < 50) {
    rawRisk += 12;
  }
  if (engagementScore < 20) {
    rawRisk += 10;
  }
  if (numInteractions <= 1) {
    rawRisk += 14;
  }
  if (numInteractions === 0) {
    rawRisk += 8;
  }
  if (decisionMakerInvolved === 0) {
    rawRisk += 20;
  }
  if (daysInPipeline <= 2) {
    rawRisk += 6;
  }
  if (daysInPipeline > 40) {
    rawRisk += 10;
  }
  if (stage <= 2) {
    rawRisk += 4;
  }

  if (rawRisk < 20) {
    return 0;
  }
  if (rawRisk < 45) {
    return 1;
  }
  if (rawRisk < 70) {
    return 2;
  }
  return 3;
};

const calculatePriorityScore = (deal) => {
  const probability = Number(deal.win_probability ?? deal.probability ?? 0);
  const riskScore = Number(deal.risk_score ?? deal.risk ?? classifyRisk(probability, deal));
  const dealValue = Math.max(Number(deal.deal_value ?? 0), 0);
  const stage = Math.max(Number(deal.stage ?? 1), 1);
  const engagementScore = Math.max(Number(deal.engagement_score ?? 0), 0);
  const valueNorm =
    Math.min(Math.log1p(dealValue) / Math.log1p(100000), 1) * 100;
  const stageNorm = Math.min(stage / 5, 1) * 100;
  const engagementNorm = Math.min(engagementScore, 100);

  return Number(
    Math.max(
      0,
      Math.min(
        100,
        probability * 58
          + valueNorm * 0.14
          + stageNorm * 0.1
          + engagementNorm * 0.08
          + (((3 - Math.min(Math.max(riskScore, 0), 3)) / 3) * 20)
      )
    ).toFixed(2)
  );
};

const normalizeDeal = (deal) => {
  const hasProbability =
    deal.win_probability !== undefined || deal.probability !== undefined;
  const normalizedProbability = Number(deal.win_probability ?? deal.probability ?? 0);
  const normalizedRisk =
    deal.risk_score !== undefined || deal.risk !== undefined
      ? Number(deal.risk_score ?? deal.risk ?? 0)
      : hasProbability
        ? classifyRisk(normalizedProbability, deal)
        : 0;
  const normalizedPriority =
    deal.priority_score !== undefined
      ? Number(deal.priority_score ?? 0)
      : hasProbability
        ? calculatePriorityScore({
            ...deal,
            win_probability: normalizedProbability,
            risk_score: normalizedRisk
          })
        : 0;

  return {
    id: deal.id || generateId(),
    ...deal,
    employee_id: String(deal.employee_id ?? ""),
    employee_name: deal.employee_name || "",
    activity_history: normalizeActivityHistory(deal.activity_history || []),
    meetings_followups: Number(deal.meetings_followups ?? deal.num_interactions ?? 0),
    risk: normalizedRisk,
    risk_score: normalizedRisk,
    priority_score: normalizedPriority,
    priority_label: classifyPriority(normalizedPriority)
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

const getSavedRegisteredUsers = () => {
  const savedUsers = localStorage.getItem(REGISTERED_USERS_KEY);

  if (!savedUsers) {
    return [];
  }

  try {
    const parsedUsers = JSON.parse(savedUsers);

    if (!Array.isArray(parsedUsers)) {
      return [];
    }

    return parsedUsers.filter(
      (user) => user && user.id && user.name && user.password && user.role === "employee"
    );
  } catch {
    return [];
  }
};

function App() {
  const [deals, setDeals] = useState(() => {
    const savedDeals = localStorage.getItem("deals");
    return savedDeals ? JSON.parse(savedDeals).map(normalizeDeal) : [];
  });
  const [currentUser, setCurrentUser] = useState(() => getSavedUser());
  const [registeredUsers, setRegisteredUsers] = useState(() => getSavedRegisteredUsers());
  const [currentPage, setCurrentPage] = useState(() => (getSavedUser() ? "dashboard" : "home"));
  const [loginForm, setLoginForm] = useState({
    role: "employee",
    userId: "",
    password: ""
  });
  const [loginError, setLoginError] = useState("");
  const [signupForm, setSignupForm] = useState({
    name: "",
    userId: "",
    password: "",
    confirmPassword: ""
  });
  const [signupError, setSignupError] = useState("");
  const [signupSuccess, setSignupSuccess] = useState("");
  const [uploadingDataset, setUploadingDataset] = useState(false);
  const [datasetUploadMessage, setDatasetUploadMessage] = useState("");
  const [datasetUploadError, setDatasetUploadError] = useState("");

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

  useEffect(() => {
    localStorage.setItem(REGISTERED_USERS_KEY, JSON.stringify(registeredUsers));
  }, [registeredUsers]);

  const allUsers = useMemo(() => [...DEMO_USERS, ...registeredUsers], [registeredUsers]);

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
    const user = allUsers.find(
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

  const handleSignup = (event) => {
    event.preventDefault();

    const name = signupForm.name.trim();
    const userId = signupForm.userId.trim();
    const password = signupForm.password;
    const confirmPassword = signupForm.confirmPassword;

    if (!name || !userId || !password || !confirmPassword) {
      setSignupError("Please complete every field.");
      return;
    }

    if (password.length < 6) {
      setSignupError("Password must be at least 6 characters.");
      return;
    }

    if (password !== confirmPassword) {
      setSignupError("Passwords do not match.");
      return;
    }

    const existingUser = allUsers.find((user) => String(user.id) === String(userId));
    if (existingUser) {
      setSignupError("That user ID is already taken.");
      return;
    }

    const newUser = {
      id: userId,
      name,
      password,
      role: "employee"
    };

    setRegisteredUsers((currentUsers) => [...currentUsers, newUser]);
    setCurrentUser({
      id: newUser.id,
      name: newUser.name,
      role: newUser.role
    });
    setSignupError("");
    setSignupSuccess("Account created successfully. You are now signed in.");
    setSignupForm({
      name: "",
      userId: "",
      password: "",
      confirmPassword: ""
    });
    setCurrentPage("dashboard");
  };

  const handleLogout = () => {
    setCurrentUser(null);
    setCurrentPage("home");
    setLoginError("");
    setSignupError("");
    setSignupSuccess("");
    setDatasetUploadMessage("");
    setDatasetUploadError("");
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

  const goToHome = () => {
    setCurrentPage("home");
  };

  const goToLogin = () => {
    setCurrentPage("login");
    setLoginError("");
    setSignupError("");
    setSignupSuccess("");
    setDatasetUploadMessage("");
    setDatasetUploadError("");
  };

  const goToSignup = () => {
    setCurrentPage("signup");
    setLoginError("");
    setSignupError("");
    setSignupSuccess("");
    setDatasetUploadMessage("");
    setDatasetUploadError("");
  };

  const handleDatasetUpload = async (files) => {
    const selectedFiles = Array.isArray(files) ? files : files ? [files] : [];

    if (!selectedFiles.length) {
      return;
    }

    const formData = new FormData();
    selectedFiles.forEach((file) => {
      formData.append("dataset", file);
    });

    setUploadingDataset(true);
    setDatasetUploadMessage("");
    setDatasetUploadError("");

    try {
      const response = await fetch(`${API_BASE_URL}/train-from-upload`, {
        method: "POST",
        body: formData
      });

      const data = await response.json();
      if (!response.ok) {
        throw new Error(data.error || "Unable to upload and train dataset.");
      }

      setDatasetUploadMessage(
        data.message || "Dataset uploaded and model retrained."
      );
    } catch (error) {
      setDatasetUploadError(error.message || "Unable to upload and train dataset.");
    } finally {
      setUploadingDataset(false);
    }
  };

  const renderHomePage = () => (
    <div className="public-shell">
      <div className="app-glow app-glow-left" />
      <div className="app-glow app-glow-right" />

      <main className="public-container">
        <section className="public-hero dashboard-panel">
          <div className="public-hero-copy">
            <span className="eyebrow">Opportunity Scoring Platform</span>
            <h1>One place to understand your pipeline, your risks, and your next move.</h1>
            <p>
              Track deals, score opportunities, and keep your sales team aligned with a clean
              home page, secure login page, and simple sign up flow.
            </p>

            <div className="home-cta-row">
              <button type="button" className="primary-button" onClick={goToLogin}>
                Login
              </button>
              <button type="button" className="ghost-button" onClick={goToSignup}>
                Sign Up
              </button>
            </div>

            <div className="home-note">
              <span>Demo access</span>
              <p>
                Use admin / admin123 or 1001 / demo123 to explore the dashboard after login.
              </p>
            </div>
          </div>

          <div className="public-hero-side">
            <article className="feature-card">
              <span>Score faster</span>
              <strong>Convert raw deal data into a clear priority view.</strong>
              <p>
                The dashboard ranks deals using model output, risk signals, and deal health.
              </p>
            </article>
            <article className="feature-card">
              <span>Work together</span>
              <strong>Keep employees and admins in the same workspace.</strong>
              <p>
                Employees see their own deals while admins can view the full pipeline.
              </p>
            </article>
            <article className="feature-card">
              <span>Stay organized</span>
              <strong>Login and sign up flows are now built into the app.</strong>
              <p>
                New users can create an employee account and go straight into the workspace.
              </p>
            </article>
          </div>
        </section>
      </main>
    </div>
  );

  const renderLoginPage = () => (
    <div className="public-shell">
      <div className="app-glow app-glow-left" />
      <div className="app-glow app-glow-right" />

      <main className="public-container auth-container">
        <section className="dashboard-panel auth-card">
          <div className="auth-topbar">
            <button type="button" className="nav-chip" onClick={goToHome}>
              Home
            </button>
            <button type="button" className="nav-chip nav-chip-active" onClick={goToLogin}>
              Login
            </button>
            <button type="button" className="nav-chip" onClick={goToSignup}>
              Sign Up
            </button>
          </div>

          <span className="panel-kicker">Authentication</span>
          <h1>Login to your account</h1>
          <p>Use a demo account or log in with an account you created on the sign up page.</p>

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
                placeholder="admin, 1001, or your new ID"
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
                placeholder="Enter password"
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
            <p>Admin: admin / admin123. Employee: 1001 / demo123.</p>
          </div>
        </section>
      </main>
    </div>
  );

  const renderSignupPage = () => (
    <div className="public-shell">
      <div className="app-glow app-glow-left" />
      <div className="app-glow app-glow-right" />

      <main className="public-container auth-container">
        <section className="dashboard-panel auth-card">
          <div className="auth-topbar">
            <button type="button" className="nav-chip" onClick={goToHome}>
              Home
            </button>
            <button type="button" className="nav-chip" onClick={goToLogin}>
              Login
            </button>
            <button type="button" className="nav-chip nav-chip-active" onClick={goToSignup}>
              Sign Up
            </button>
          </div>

          <span className="panel-kicker">Create account</span>
          <h1>Sign up for a new employee account</h1>
          <p>
            Create a local demo account, then log in and start using the dashboard right away.
          </p>

          <form className="login-form" onSubmit={handleSignup}>
            <label className="control-group">
              <span>Full Name</span>
              <input
                type="text"
                placeholder="Enter your name"
                value={signupForm.name}
                onChange={(event) =>
                  setSignupForm((current) => ({ ...current, name: event.target.value }))
                }
              />
            </label>

            <label className="control-group">
              <span>User ID</span>
              <input
                type="text"
                placeholder="Choose a unique ID"
                value={signupForm.userId}
                onChange={(event) =>
                  setSignupForm((current) => ({ ...current, userId: event.target.value }))
                }
              />
            </label>

            <label className="control-group">
              <span>Password</span>
              <input
                type="password"
                placeholder="Create a password"
                value={signupForm.password}
                onChange={(event) =>
                  setSignupForm((current) => ({ ...current, password: event.target.value }))
                }
              />
            </label>

            <label className="control-group">
              <span>Confirm Password</span>
              <input
                type="password"
                placeholder="Confirm password"
                value={signupForm.confirmPassword}
                onChange={(event) =>
                  setSignupForm((current) => ({
                    ...current,
                    confirmPassword: event.target.value
                  }))
                }
              />
            </label>

            {signupError ? <div className="field-error">{signupError}</div> : null}
            {signupSuccess ? <div className="success-message">{signupSuccess}</div> : null}

            <button type="submit" className="primary-button">
              Create Account
            </button>
          </form>

          <div className="login-hint">
            <span>Notes</span>
            <p>New accounts are created as employee users in this demo app.</p>
          </div>
        </section>
      </main>
    </div>
  );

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
    if (!currentUser) {
      if (currentPage === "login") {
        return renderLoginPage();
      }

      if (currentPage === "signup") {
        return renderSignupPage();
      }

      return renderHomePage();
    }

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
            onDatasetUpload={handleDatasetUpload}
            uploadingDataset={uploadingDataset}
            datasetUploadMessage={datasetUploadMessage}
            datasetUploadError={datasetUploadError}
          />
        );
    }
  };

  if (!currentUser) {
    return renderPage();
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
