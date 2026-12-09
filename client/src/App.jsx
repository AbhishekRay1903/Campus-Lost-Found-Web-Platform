import { useEffect, useMemo, useState } from "react";

const categories = ["Electronics", "Books", "ID Cards", "Accessories", "Others"];
const roles = ["Student", "Faculty", "Admin"];
const itemStatuses = ["Lost", "Found", "Claimed"];

const initialReport = {
  reportType: "Lost",
  itemName: "",
  category: "Electronics",
  description: "",
  itemDate: "",
  location: "",
  name: "",
  role: "Student",
  department: "",
  email: "",
  contact: ""
};

const initialClaim = {
  itemId: "",
  name: "",
  department: "",
  email: "",
  contact: "",
  notes: ""
};

function App() {
  const [mode, setMode] = useState("landing");
  const [adminToken, setAdminToken] = useState(() => localStorage.getItem("adminToken") || "");
  const [adminInfo, setAdminInfo] = useState(null);

  const [reportForm, setReportForm] = useState(initialReport);
  const [claimForm, setClaimForm] = useState(initialClaim);
  const [claimUpdateForms, setClaimUpdateForms] = useState({});
  const [reportReviewForms, setReportReviewForms] = useState({});

  const [items, setItems] = useState([]);
  const [publicLostItems, setPublicLostItems] = useState([]);
  const [publicFoundItems, setPublicFoundItems] = useState([]);
  const [claims, setClaims] = useState([]);
  const [pendingReports, setPendingReports] = useState([]);

  const [publicFilters, setPublicFilters] = useState({ q: "", category: "" });
  const [searchFilters, setSearchFilters] = useState({ q: "", category: "", status: "" });

  const [loginForm, setLoginForm] = useState({ email: "", password: "" });

  const [loading, setLoading] = useState(false);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");

  function authHeaders() {
    return {
      "Content-Type": "application/json",
      Authorization: `Bearer ${adminToken}`
    };
  }

  async function fetchPublicLostItems() {
    const params = new URLSearchParams();
    params.set("status", "Lost");
    if (publicFilters.q.trim()) params.set("q", publicFilters.q.trim());
    if (publicFilters.category) params.set("category", publicFilters.category);

    const response = await fetch(`/api/items?${params.toString()}`);
    const data = await response.json();

    if (!response.ok) {
      throw new Error(data.message || "Unable to fetch lost items");
    }

    setPublicLostItems(data);
  }

  async function fetchPublicFoundItems() {
    const response = await fetch("/api/items?status=Found");
    const data = await response.json();

    if (!response.ok) {
      throw new Error(data.message || "Unable to fetch found items");
    }

    setPublicFoundItems(data);
  }

  async function fetchAdminItems() {
    const params = new URLSearchParams();
    if (searchFilters.q.trim()) params.set("q", searchFilters.q.trim());
    if (searchFilters.category) params.set("category", searchFilters.category);
    if (searchFilters.status) params.set("status", searchFilters.status);

    const url = params.toString() ? `/api/items?${params.toString()}` : "/api/items";
    const response = await fetch(url);
    const data = await response.json();

    if (!response.ok) {
      throw new Error(data.message || "Unable to fetch items");
    }

    setItems(data);
  }

  async function fetchClaims() {
    const response = await fetch("/api/claims", { headers: authHeaders() });
    const data = await response.json();

    if (!response.ok) {
      throw new Error(data.message || "Unable to fetch claims");
    }

    setClaims(data);

    const draftUpdates = {};
    data.forEach((claim) => {
      draftUpdates[claim.claim_id] = {
        verificationStatus: claim.verification_status,
        approvalStatus: claim.approval_status,
        approvedByAdmin: claim.approved_by_admin || adminInfo?.name || ""
      };
    });
    setClaimUpdateForms(draftUpdates);
  }

  async function fetchPendingReports() {
    const response = await fetch("/api/reports/pending", { headers: authHeaders() });
    const data = await response.json();

    if (!response.ok) {
      throw new Error(data.message || "Unable to fetch pending reports");
    }

    setPendingReports(data);

    const drafts = {};
    data.forEach((report) => {
      drafts[report.report_id] = {
        reviewedByAdmin: adminInfo?.name || "",
        reviewNotes: ""
      };
    });
    setReportReviewForms(drafts);
  }

  async function loadAdminData() {
    setLoading(true);
    setError("");
    try {
      await Promise.all([fetchAdminItems(), fetchClaims(), fetchPendingReports()]);
    } catch (loadError) {
      setError(loadError.message);
    } finally {
      setLoading(false);
    }
  }

  async function loadPublicData() {
    setLoading(true);
    setError("");
    try {
      await Promise.all([fetchPublicLostItems(), fetchPublicFoundItems()]);
    } catch (loadError) {
      setError(loadError.message);
    } finally {
      setLoading(false);
    }
  }

  async function verifyAdminSession(token) {
    const response = await fetch("/api/auth/admin-session", {
      headers: {
        Authorization: `Bearer ${token}`
      }
    });

    if (!response.ok) return null;
    return response.json();
  }

  useEffect(() => {
    async function bootstrap() {
      try {
        if (adminToken) {
          const session = await verifyAdminSession(adminToken);
          if (session?.ok) {
            setAdminInfo(session.admin);
            setMode("admin");
            await loadAdminData();
            return;
          }
          localStorage.removeItem("adminToken");
          setAdminToken("");
        }

        await loadPublicData();
      } catch (_error) {
        // Keep UI usable even if bootstrap fetch fails.
      }
    }

    bootstrap();
  }, []);

  async function handleAdminLogin(event) {
    event.preventDefault();
    setError("");
    setMessage("");

    try {
      const response = await fetch("/api/auth/admin-login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(loginForm)
      });
      const data = await response.json();

      if (!response.ok) {
        throw new Error(data.message || "Admin login failed");
      }

      localStorage.setItem("adminToken", data.token);
      setAdminToken(data.token);
      setAdminInfo(data.admin);
      setMode("admin");
      setLoginForm({ email: "", password: "" });
      setMessage("Admin login successful.");
      await loadAdminData();
    } catch (loginError) {
      setError(loginError.message);
    }
  }

  function handleAdminLogout() {
    localStorage.removeItem("adminToken");
    setAdminToken("");
    setAdminInfo(null);
    setMode("landing");
    setClaims([]);
    setPendingReports([]);
    setMessage("Logged out.");
  }

  async function goPublicView() {
    setMode("public");
    await loadPublicData();
  }

  async function handleReportSubmit(event) {
    event.preventDefault();
    setError("");
    setMessage("");

    try {
      const response = await fetch("/api/reports", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(reportForm)
      });
      const data = await response.json();

      if (!response.ok) {
        throw new Error(data.message || "Unable to submit report");
      }

      setMessage(data.message || "Report submitted.");
      setReportForm(initialReport);

      if (mode === "admin") {
        await loadAdminData();
      } else {
        await loadPublicData();
      }
    } catch (submitError) {
      setError(submitError.message);
    }
  }

  async function handleClaimSubmit(event) {
    event.preventDefault();
    setError("");
    setMessage("");

    try {
      const response = await fetch("/api/claims", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ...claimForm, itemId: Number(claimForm.itemId) })
      });
      const data = await response.json();

      if (!response.ok) {
        throw new Error(data.message || "Unable to submit claim");
      }

      setMessage("Claim submitted. Admin review is pending.");
      setClaimForm(initialClaim);

      if (mode === "admin") {
        await loadAdminData();
      } else {
        await fetchPublicFoundItems();
      }
    } catch (submitError) {
      setError(submitError.message);
    }
  }

  async function handleReportReview(reportId, approvalStatus) {
    const form = reportReviewForms[reportId] || { reviewedByAdmin: adminInfo?.name || "", reviewNotes: "" };

    setError("");
    setMessage("");
    try {
      const response = await fetch(`/api/reports/${reportId}/review`, {
        method: "PATCH",
        headers: authHeaders(),
        body: JSON.stringify({
          approvalStatus,
          reviewedByAdmin: form.reviewedByAdmin,
          reviewNotes: form.reviewNotes
        })
      });
      const data = await response.json();

      if (!response.ok) {
        throw new Error(data.message || "Unable to review report");
      }

      setMessage(data.message);
      await loadAdminData();
    } catch (reviewError) {
      setError(reviewError.message);
    }
  }

  async function handleItemStatusUpdate(itemId, status) {
    setError("");
    setMessage("");

    try {
      const response = await fetch(`/api/items/${itemId}/status`, {
        method: "PATCH",
        headers: authHeaders(),
        body: JSON.stringify({ status })
      });

      const data = await response.json();
      if (!response.ok) {
        throw new Error(data.message || "Unable to update item status");
      }

      setMessage("Item status updated.");
      await fetchAdminItems();
    } catch (updateError) {
      setError(updateError.message);
    }
  }

  async function handleClaimUpdate(claimId) {
    const form = claimUpdateForms[claimId];
    setError("");
    setMessage("");

    try {
      const response = await fetch(`/api/claims/${claimId}`, {
        method: "PATCH",
        headers: authHeaders(),
        body: JSON.stringify(form)
      });
      const data = await response.json();

      if (!response.ok) {
        throw new Error(data.message || "Unable to update claim");
      }

      setMessage("Claim updated.");
      await Promise.all([fetchAdminItems(), fetchClaims()]);
    } catch (updateError) {
      setError(updateError.message);
    }
  }

  const availableForClaim = useMemo(() => {
    const source = mode === "admin" ? items : publicFoundItems;
    return source.filter((item) => item.status === "Found");
  }, [mode, items, publicFoundItems]);

  const reportFormSection = (
    <section className="panel panel-report">
      <h2>Report Lost / Found Item</h2>
      <form onSubmit={handleReportSubmit} className="grid-form">
        <label>
          Report Type
          <select value={reportForm.reportType} onChange={(e) => setReportForm({ ...reportForm, reportType: e.target.value })}>
            <option value="Lost">Lost</option>
            <option value="Found">Found</option>
          </select>
        </label>
        <label>
          Item Name
          <input value={reportForm.itemName} onChange={(e) => setReportForm({ ...reportForm, itemName: e.target.value })} required />
        </label>
        <label>
          Category
          <select value={reportForm.category} onChange={(e) => setReportForm({ ...reportForm, category: e.target.value })}>
            {categories.map((category) => (
              <option key={category} value={category}>{category}</option>
            ))}
          </select>
        </label>
        <label>
          Date Lost/Found
          <input type="date" value={reportForm.itemDate} onChange={(e) => setReportForm({ ...reportForm, itemDate: e.target.value })} required />
        </label>
        <label>
          Location
          <input value={reportForm.location} onChange={(e) => setReportForm({ ...reportForm, location: e.target.value })} required />
        </label>
        <label>
          Description
          <input value={reportForm.description} onChange={(e) => setReportForm({ ...reportForm, description: e.target.value })} />
        </label>
        <label>
          Reporter Name
          <input value={reportForm.name} onChange={(e) => setReportForm({ ...reportForm, name: e.target.value })} required />
        </label>
        <label>
          Role
          <select value={reportForm.role} onChange={(e) => setReportForm({ ...reportForm, role: e.target.value })}>
            {roles.map((role) => (
              <option key={role} value={role}>{role}</option>
            ))}
          </select>
        </label>
        <label>
          Department
          <input value={reportForm.department} onChange={(e) => setReportForm({ ...reportForm, department: e.target.value })} />
        </label>
        <label>
          Email
          <input type="email" value={reportForm.email} onChange={(e) => setReportForm({ ...reportForm, email: e.target.value })} required />
        </label>
        <label>
          Contact
          <input value={reportForm.contact} onChange={(e) => setReportForm({ ...reportForm, contact: e.target.value })} />
        </label>
        <button className="primary-btn" type="submit">Submit Report</button>
      </form>
    </section>
  );

  const claimFormSection = (
    <section className="panel panel-claims">
      <h2>Submit Claim Request</h2>
      <form className="grid-form" onSubmit={handleClaimSubmit}>
        <label>
          Select Found Item
          <select value={claimForm.itemId} onChange={(e) => setClaimForm({ ...claimForm, itemId: e.target.value })} required>
            <option value="">Select item</option>
            {availableForClaim.map((item) => (
              <option key={item.item_id} value={item.item_id}>
                #{item.item_id} - {item.item_name} ({item.location})
              </option>
            ))}
          </select>
        </label>
        <label>
          Claimed By
          <input value={claimForm.name} onChange={(e) => setClaimForm({ ...claimForm, name: e.target.value })} required />
        </label>
        <label>
          Department
          <input value={claimForm.department} onChange={(e) => setClaimForm({ ...claimForm, department: e.target.value })} />
        </label>
        <label>
          Email
          <input type="email" value={claimForm.email} onChange={(e) => setClaimForm({ ...claimForm, email: e.target.value })} required />
        </label>
        <label>
          Contact
          <input value={claimForm.contact} onChange={(e) => setClaimForm({ ...claimForm, contact: e.target.value })} />
        </label>
        <label>
          Verification Notes
          <input value={claimForm.notes} onChange={(e) => setClaimForm({ ...claimForm, notes: e.target.value })} />
        </label>
        <button className="primary-btn" type="submit">Send Claim</button>
      </form>
    </section>
  );

  if (mode === "landing") {
    return (
      <div className="landing-shell">
        <div className="landing-gradient one" />
        <div className="landing-gradient two" />
        <div className="landing-gradient three" />

        <main className="landing-content">
          <p className="eyebrow">Campus Lost & Found</p>
          <h1 className="landing-title">Recover campus belongings faster, with one trusted record.</h1>
          <p className="landing-copy">
            Students and faculty can report items, submit claims, and browse lost records. Admins review reports,
            approve claims, and control status updates.
          </p>

          <div className="landing-actions">
            <button className="primary-btn" type="button" onClick={goPublicView}>Continue as User</button>
            <button className="ghost-btn" type="button" onClick={() => setMode("admin-login")}>Admin Login</button>
          </div>

          <p className="landing-metric">Currently listed lost items: {publicLostItems.length}</p>
        </main>

        <footer className="status-area">
          {loading && <p>Loading data...</p>}
          {message && <p className="msg-success">{message}</p>}
          {error && <p className="msg-error">{error}</p>}
        </footer>
      </div>
    );
  }

  if (mode === "admin-login") {
    return (
      <div className="landing-shell">
        <div className="landing-gradient one" />
        <div className="landing-gradient two" />

        <main className="login-panel panel">
          <h2>Admin Sign In</h2>
          <p className="subtext">Only users with Admin role can access management controls.</p>
          <form className="grid-form" onSubmit={handleAdminLogin}>
            <label>
              Admin Email
              <input
                type="email"
                value={loginForm.email}
                onChange={(e) => setLoginForm({ ...loginForm, email: e.target.value })}
                required
              />
            </label>
            <label>
              Password
              <input
                type="password"
                value={loginForm.password}
                onChange={(e) => setLoginForm({ ...loginForm, password: e.target.value })}
                required
              />
            </label>
            <button className="primary-btn" type="submit">Login as Admin</button>
            <button className="ghost-btn" type="button" onClick={() => setMode("landing")}>Back to Landing</button>
          </form>

          <footer className="status-area compact">
            {message && <p className="msg-success">{message}</p>}
            {error && <p className="msg-error">{error}</p>}
          </footer>
        </main>
      </div>
    );
  }

  if (mode === "public") {
    return (
      <div className="app-shell">
        <header className="hero public-hero">
          <nav className="nav">
            <div className="brand">Campus Lost & Found</div>
            <div className="actions-inline">
              <button className="ghost-btn" type="button" onClick={() => setMode("landing")}>Landing</button>
              <button className="ghost-btn" type="button" onClick={() => setMode("admin-login")}>Admin Login</button>
            </div>
          </nav>
          <div className="hero-content">
            <h1>User Portal: Report, claim, and track lost items.</h1>
            <p className="subtext">All new reports are verified by admin before they appear publicly.</p>
          </div>
        </header>

        <main className="layout">
          {reportFormSection}
          {claimFormSection}

          <section className="panel panel-items">
            <h2>Lost Items Registry</h2>
            <div className="filter-bar public-filter">
              <input
                placeholder="Search by name, description, location"
                value={publicFilters.q}
                onChange={(e) => setPublicFilters({ ...publicFilters, q: e.target.value })}
              />
              <select
                value={publicFilters.category}
                onChange={(e) => setPublicFilters({ ...publicFilters, category: e.target.value })}
              >
                <option value="">All Categories</option>
                {categories.map((category) => (
                  <option key={category} value={category}>{category}</option>
                ))}
              </select>
              <button className="primary-btn" type="button" onClick={loadPublicData}>Apply</button>
            </div>

            <div className="table-wrap">
              <table>
                <thead>
                  <tr>
                    <th>Item</th>
                    <th>Category</th>
                    <th>Date</th>
                    <th>Location</th>
                    <th>Status</th>
                  </tr>
                </thead>
                <tbody>
                  {publicLostItems.map((item) => (
                    <tr key={item.item_id}>
                      <td>
                        <strong>{item.item_name}</strong>
                        <span>{item.description || "No description"}</span>
                      </td>
                      <td>{item.category}</td>
                      <td>{new Date(item.item_date).toLocaleDateString()}</td>
                      <td>{item.location}</td>
                      <td><span className="status-chip lost">{item.status}</span></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>
        </main>

        <footer className="status-area">
          {loading && <p>Loading data...</p>}
          {message && <p className="msg-success">{message}</p>}
          {error && <p className="msg-error">{error}</p>}
        </footer>
      </div>
    );
  }

  return (
    <div className="app-shell">
      <header className="hero">
        <nav className="nav">
          <div className="brand">Campus Lost & Found Admin</div>
          <div className="actions-inline">
            <span className="admin-pill">{adminInfo?.name || "Admin"}</span>
            <button className="ghost-btn" onClick={loadAdminData} type="button">Refresh Data</button>
            <button className="ghost-btn" onClick={handleAdminLogout} type="button">Logout</button>
          </div>
        </nav>

        <div className="hero-content">
          <p className="eyebrow">University Utility Dashboard</p>
          <h1>Approve user reports, process claims, and control final statuses.</h1>
          <p className="subtext">Only approved reports are visible in user search pages.</p>
        </div>
      </header>

      <main className="layout">
        <section className="panel panel-full">
          <h2>Pending Report Approvals</h2>
          <div className="table-wrap">
            <table>
              <thead>
                <tr>
                  <th>Report</th>
                  <th>Item</th>
                  <th>Reporter</th>
                  <th>Notes</th>
                  <th>Admin</th>
                  <th>Action</th>
                </tr>
              </thead>
              <tbody>
                {pendingReports.map((report) => (
                  <tr key={report.report_id}>
                    <td>
                      <strong>#{report.report_id} ({report.report_type})</strong>
                      <span>{new Date(report.report_date).toLocaleString()}</span>
                    </td>
                    <td>
                      <strong>{report.item_name}</strong>
                      <span>{report.category} | {report.location}</span>
                    </td>
                    <td>
                      <strong>{report.reporter_name}</strong>
                      <span>{report.reporter_email}</span>
                    </td>
                    <td>
                      <input
                        value={reportReviewForms[report.report_id]?.reviewNotes || ""}
                        onChange={(e) =>
                          setReportReviewForms({
                            ...reportReviewForms,
                            [report.report_id]: {
                              ...reportReviewForms[report.report_id],
                              reviewNotes: e.target.value
                            }
                          })
                        }
                        placeholder="Optional review note"
                      />
                    </td>
                    <td>
                      <input
                        value={reportReviewForms[report.report_id]?.reviewedByAdmin || ""}
                        onChange={(e) =>
                          setReportReviewForms({
                            ...reportReviewForms,
                            [report.report_id]: {
                              ...reportReviewForms[report.report_id],
                              reviewedByAdmin: e.target.value
                            }
                          })
                        }
                        placeholder="Admin name"
                      />
                    </td>
                    <td>
                      <div className="review-actions">
                        <button className="primary-btn" type="button" onClick={() => handleReportReview(report.report_id, "Approved")}>Approve</button>
                        <button className="ghost-btn" type="button" onClick={() => handleReportReview(report.report_id, "Rejected")}>Reject</button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>

        <section className="panel panel-items">
          <h2>Approved Lost and Found Items</h2>
          <div className="filter-bar">
            <input
              placeholder="Search by name, description, location"
              value={searchFilters.q}
              onChange={(e) => setSearchFilters({ ...searchFilters, q: e.target.value })}
            />
            <select
              value={searchFilters.category}
              onChange={(e) => setSearchFilters({ ...searchFilters, category: e.target.value })}
            >
              <option value="">All Categories</option>
              {categories.map((category) => (
                <option key={category} value={category}>{category}</option>
              ))}
            </select>
            <select
              value={searchFilters.status}
              onChange={(e) => setSearchFilters({ ...searchFilters, status: e.target.value })}
            >
              <option value="">All Status</option>
              {itemStatuses.map((status) => (
                <option key={status} value={status}>{status}</option>
              ))}
            </select>
            <button className="primary-btn" type="button" onClick={loadAdminData}>Apply</button>
          </div>

          <div className="table-wrap">
            <table>
              <thead>
                <tr>
                  <th>Item</th>
                  <th>Category</th>
                  <th>Date</th>
                  <th>Location</th>
                  <th>Status</th>
                  <th>Reporter</th>
                  <th>Admin Update</th>
                </tr>
              </thead>
              <tbody>
                {items.map((item) => (
                  <tr key={item.item_id}>
                    <td>
                      <strong>{item.item_name}</strong>
                      <span>{item.description || "No description"}</span>
                    </td>
                    <td>{item.category}</td>
                    <td>{new Date(item.item_date).toLocaleDateString()}</td>
                    <td>{item.location}</td>
                    <td><span className={`status-chip ${item.status.toLowerCase()}`}>{item.status}</span></td>
                    <td>
                      <strong>{item.reporter_name || "-"}</strong>
                      <span>{item.reporter_email || ""}</span>
                    </td>
                    <td>
                      <select
                        value={item.status}
                        onChange={(e) => handleItemStatusUpdate(item.item_id, e.target.value)}
                      >
                        {itemStatuses.map((status) => (
                          <option key={status} value={status}>{status}</option>
                        ))}
                      </select>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>

        <section className="panel panel-admin">
          <h2>Admin Claim Approval</h2>
          <div className="table-wrap">
            <table>
              <thead>
                <tr>
                  <th>Claim</th>
                  <th>Item</th>
                  <th>Claimant</th>
                  <th>Verification</th>
                  <th>Approval</th>
                  <th>Admin</th>
                  <th>Action</th>
                </tr>
              </thead>
              <tbody>
                {claims.map((claim) => (
                  <tr key={claim.claim_id}>
                    <td>
                      <strong>#{claim.claim_id}</strong>
                      <span>{new Date(claim.claim_date).toLocaleString()}</span>
                    </td>
                    <td>
                      <strong>{claim.item_name}</strong>
                      <span>{claim.category}</span>
                    </td>
                    <td>
                      <strong>{claim.claimant_name}</strong>
                      <span>{claim.claimant_email}</span>
                    </td>
                    <td>
                      <select
                        value={claimUpdateForms[claim.claim_id]?.verificationStatus || "Pending"}
                        onChange={(e) =>
                          setClaimUpdateForms({
                            ...claimUpdateForms,
                            [claim.claim_id]: {
                              ...claimUpdateForms[claim.claim_id],
                              verificationStatus: e.target.value
                            }
                          })
                        }
                      >
                        <option value="Pending">Pending</option>
                        <option value="Verified">Verified</option>
                        <option value="Rejected">Rejected</option>
                      </select>
                    </td>
                    <td>
                      <select
                        value={claimUpdateForms[claim.claim_id]?.approvalStatus || "Pending"}
                        onChange={(e) =>
                          setClaimUpdateForms({
                            ...claimUpdateForms,
                            [claim.claim_id]: {
                              ...claimUpdateForms[claim.claim_id],
                              approvalStatus: e.target.value
                            }
                          })
                        }
                      >
                        <option value="Pending">Pending</option>
                        <option value="Approved">Approved</option>
                        <option value="Rejected">Rejected</option>
                      </select>
                    </td>
                    <td>
                      <input
                        value={claimUpdateForms[claim.claim_id]?.approvedByAdmin || ""}
                        onChange={(e) =>
                          setClaimUpdateForms({
                            ...claimUpdateForms,
                            [claim.claim_id]: {
                              ...claimUpdateForms[claim.claim_id],
                              approvedByAdmin: e.target.value
                            }
                          })
                        }
                        placeholder="Admin name"
                      />
                    </td>
                    <td>
                      <button className="ghost-btn" onClick={() => handleClaimUpdate(claim.claim_id)} type="button">
                        Save
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      </main>

      <footer className="status-area">
        {loading && <p>Loading data...</p>}
        {message && <p className="msg-success">{message}</p>}
        {error && <p className="msg-error">{error}</p>}
      </footer>
    </div>
  );
}

export default App;
