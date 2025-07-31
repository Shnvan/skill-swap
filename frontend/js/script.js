// ========== CONFIGURATION ==========
const API_BASE_URL = "http://127.0.0.1:8000";

// ========== TOAST NOTIFICATION SYSTEM ==========
function showToast(type, title, message) {
  // Create toast container if it doesn't exist
  let toastContainer = document.getElementById('toast-container');
  if (!toastContainer) {
    toastContainer = document.createElement('div');
    toastContainer.id = 'toast-container';
    toastContainer.style.cssText = `
      position: fixed;
      top: 20px;
      right: 20px;
      z-index: 10000;
      display: flex;
      flex-direction: column;
      gap: 10px;
    `;
    document.body.appendChild(toastContainer);
  }

  // Create toast element
  const toast = document.createElement('div');
  const toastId = 'toast-' + Date.now();
  toast.id = toastId;
  
  const bgColor = type === 'success' ? '#10b981' : type === 'error' ? '#ef4444' : '#3b82f6';
  
  toast.style.cssText = `
    background: ${bgColor};
    color: white;
    padding: 16px 20px;
    border-radius: 8px;
    box-shadow: 0 4px 12px rgba(0, 0, 0, 0.15);
    max-width: 400px;
    opacity: 0;
    transform: translateX(100%);
    transition: all 0.3s ease;
  `;
  
  toast.innerHTML = `
    <div style="display: flex; justify-content: space-between; align-items: flex-start; gap: 10px;">
      <div>
        <div style="font-weight: 600; margin-bottom: 4px;">${title}</div>
        <div style="font-size: 14px; opacity: 0.9;">${message}</div>
      </div>
      <button onclick="closeToast('${toastId}')" style="
        background: none;
        border: none;
        color: white;
        font-size: 18px;
        cursor: pointer;
        padding: 0;
        width: 24px;
        height: 24px;
        display: flex;
        align-items: center;
        justify-content: center;
        opacity: 0.7;
        hover: opacity: 1;
      ">&times;</button>
    </div>
  `;

  toastContainer.appendChild(toast);

  // Animate in
  setTimeout(() => {
    toast.style.opacity = '1';
    toast.style.transform = 'translateX(0)';
  }, 100);

  // Auto remove after 5 seconds
  setTimeout(() => {
    closeToast(toastId);
  }, 5000);
}

function closeToast(toastId) {
  const toast = document.getElementById(toastId);
  if (toast) {
    toast.style.opacity = '0';
    toast.style.transform = 'translateX(100%)';
    setTimeout(() => {
      toast.remove();
    }, 300);
  }
}

// ========== PAGE NAVIGATION HELPERS ==========
function goToVerification() {
  window.location.href = "verification.html";
}


function goToDashboard() {
  window.location.href = "dashboard.html";
}


// ========== AUTHENTICATION HELPERS ==========
function getSessionToken() {
  return localStorage.getItem("session_token") || localStorage.getItem("user_id");
}

function getUserId() {
  return localStorage.getItem("user_id");
}

function isLoggedIn() {
  return !!(getSessionToken() && getUserId());
}

function getAuthHeaders() {
  const sessionToken = getSessionToken();
  const userId = getUserId();
  
  const headers = {
    "Content-Type": "application/json"
  };
  
  // Include session token if available
  if (sessionToken) {
    headers["Authorization"] = `Bearer ${sessionToken}`;
    headers["x-session-token"] = sessionToken;
  }
  
  // Fallback to user ID header for backward compatibility
  if (userId) {
    headers["x-user-id"] = userId;
  }
  
  return headers;
}

function logout() {
  // Clear all stored authentication data
  localStorage.removeItem("session_token");
  localStorage.removeItem("user_id");
  localStorage.removeItem("user_email");
  localStorage.removeItem("user_name");
  
  // Redirect to login
  window.location.href = "index.html";
}

// ========== API HELPERS ==========
async function apiRequest(endpoint, options = {}) {
  try {
    const url = `${API_BASE_URL}${endpoint}`;
    const response = await fetch(url, {
      ...options,
      headers: {
        ...getAuthHeaders(),
        ...options.headers
      }
    });

    // Handle authentication errors
    if (response.status === 401) {
      console.warn("Authentication failed, redirecting to login");
      showToast('error', 'Authentication Required', 'Please log in to continue.');
      setTimeout(() => logout(), 1500);
      return;
    }

    if (!response.ok) {
      const errorData = await response.json().catch(() => ({}));
      throw new Error(errorData.detail || `Request failed with status ${response.status}`);
    }

    return await response.json();
  } catch (error) {
    console.error(`API Error for ${endpoint}:`, error);
    throw error;
  }
}

// ========== AUTHENTICATION FUNCTIONS ==========
async function loginWithEmail(email) {
  try {
    console.log(`🔐 Attempting login with email: ${email}`);
    
    const response = await fetch(`${API_BASE_URL}/auth/login`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json"
      },
      body: JSON.stringify({ email })
    });

    if (!response.ok) {
      const errorData = await response.json().catch(() => ({}));
      throw new Error(errorData.detail || `Login failed with status ${response.status}`);
    }

    const loginData = await response.json();
    console.log("✅ Login successful:", loginData);

    // Store authentication data
    localStorage.setItem("session_token", loginData.session_token);
    localStorage.setItem("user_id", loginData.user_id);
    localStorage.setItem("user_email", loginData.user_info.email);
    localStorage.setItem("user_name", loginData.user_info.full_name);

    return loginData;
  } catch (error) {
    console.error("❌ Login failed:", error);
    throw error;
  }
}

async function validateSession() {
  try {
    if (!isLoggedIn()) {
      return false;
    }

    const response = await apiRequest("/auth/validate");
    return response.valid === true;
  } catch (error) {
    console.error("Session validation failed:", error);
    return false;
  }
}


// ========== VALIDATION ==========
function validatePUPEmail(emailInput, errorElement) {
  const emailValue = emailInput.value.trim();
  const isValid = emailValue.endsWith("@iskolarngbayan.pup.edu.ph");


  emailInput.classList.toggle("input-error", !isValid);
  errorElement.classList.toggle("hidden", isValid);


  return isValid;
}


function validateName(inputElement, errorElement) {
  const value = inputElement.value.trim();
  const isValid = /^[a-zA-Z\s]+$/.test(value);


  inputElement.classList.toggle("input-error", !isValid);
  errorElement.classList.toggle("hidden", isValid);


  return isValid;
}


function validateCheckboxes(cb1, cb2, errorElement) {
  const isChecked = cb1.checked && cb2.checked;
  errorElement.classList.toggle("hidden", isChecked);
  return isChecked;
}


// ========== BACKEND HELPERS ==========
async function emailExists(email) {
  try {
    // Try to login with email - if successful, user exists
    await loginWithEmail(email);
    return true;
  } catch (error) {
    // If error contains "not found", user doesn't exist
    if (error.message.includes("not found") || error.message.includes("Account not found")) {
      return false;
    }
    // For other errors, assume user exists but there's another issue
    console.error("Error checking email:", error);
    return true;
  }
}


async function fetchUserIdAndStore(email) {
  try {
    const loginData = await loginWithEmail(email);
    console.log("✅ User authenticated and data stored");
    return loginData;
  } catch (err) {
    console.error("❌ Error during authentication:", err.message);
    throw err;
  }
}

// ========== ENHANCED USER PROFILE FUNCTIONS ==========
async function loadUserProfile() {
  try {
    const API_BASE_URL = "http://127.0.0.1:8000";
    
    // Get authentication headers
    const sessionToken = getSessionToken();
    const userId = getUserId();
    
    const headers = {
      "Content-Type": "application/json"
    };
    
    if (sessionToken) {
      headers["Authorization"] = `Bearer ${sessionToken}`;
      headers["x-session-token"] = sessionToken;
    }
    
    if (userId) {
      headers["x-user-id"] = userId;
    }

    const response = await fetch(`${API_BASE_URL}/users/me`, {
      method: "GET",
      headers: headers
    });

    if (!response.ok) {
      const errorData = await response.json().catch(() => ({}));
      throw new Error(errorData.detail || `Request failed with status ${response.status}`);
    }

    const profile = await response.json();
    
    // Populate profile form if elements exist
    const firstNameEl = document.getElementById("profile-firstName");
    const lastNameEl = document.getElementById("profile-lastName");
    const emailEl = document.getElementById("profile-email");
    const skillEl = document.getElementById("profile-skill");
    const bioEl = document.getElementById("profile-bio");

    if (profile.full_name && firstNameEl && lastNameEl) {
      const nameParts = profile.full_name.split(" ");
      firstNameEl.value = nameParts[0] || "";
      lastNameEl.value = nameParts.slice(1).join(" ") || "";
    }
    
    if (emailEl) emailEl.value = profile.email || "";
    if (skillEl) skillEl.value = profile.skill || "";
    if (bioEl) bioEl.value = profile.bio || "";

    // Load user stats
    try {
      const statsResponse = await fetch(`${API_BASE_URL}/users/me/stats`, {
        method: "GET",
        headers: headers
      });
      
      if (statsResponse.ok) {
        const statsData = await statsResponse.json();
        const stats = statsData.statistics;
        
        const tasksCompleted = document.getElementById("tasks-completed");
        const tasksPosted = document.getElementById("tasks-posted");
        const ratingScore = document.getElementById("rating-score");
        
        if (tasksCompleted) tasksCompleted.textContent = stats.tasks.accepted.completed || "0";
        if (tasksPosted) tasksPosted.textContent = stats.tasks.posted.total || "0";
        if (ratingScore) ratingScore.textContent = stats.ratings.received.average || "N/A";
      }
    } catch (statsError) {
      console.warn("Could not load user stats:", statsError);
      const tasksCompleted = document.getElementById("tasks-completed");
      const tasksPosted = document.getElementById("tasks-posted");
      const ratingScore = document.getElementById("rating-score");
      
      if (tasksCompleted) tasksCompleted.textContent = "0";
      if (tasksPosted) tasksPosted.textContent = "0";
      if (ratingScore) ratingScore.textContent = "N/A";
    }

    return profile;
  } catch (error) {
    console.error("Error loading profile:", error);
    if (typeof showToast === 'function') {
      showToast('error', 'Profile Load Failed', 'Failed to load profile information. Please refresh the page.');
    }
    return null;
  }
}

async function updateUserProfile(formData) {
  try {
    const API_BASE_URL = "http://127.0.0.1:8000";
    
    const updateData = {};
    
    if (formData.firstName && formData.lastName) {
      updateData.full_name = `${formData.firstName.trim()} ${formData.lastName.trim()}`;
    }
    
    if (formData.skill !== undefined && formData.skill !== null) {
      updateData.skill = formData.skill.trim();
    }
    
    if (formData.bio !== undefined && formData.bio !== null) {
      updateData.bio = formData.bio.trim();
    }

    console.log("Updating profile with data:", updateData);

    const sessionToken = getSessionToken();
    const userId = getUserId();
    
    const headers = {
      "Content-Type": "application/json"
    };
    
    if (sessionToken) {
      headers["Authorization"] = `Bearer ${sessionToken}`;
      headers["x-session-token"] = sessionToken;
    }
    
    if (userId) {
      headers["x-user-id"] = userId;
    }

    const response = await fetch(`${API_BASE_URL}/users/me`, {
      method: "PUT",
      headers: headers,
      body: JSON.stringify(updateData)
    });

    if (response.status === 401) {
      throw new Error("Authentication failed - please log in again");
    }

    if (!response.ok) {
      const errorData = await response.json().catch(() => ({}));
      throw new Error(errorData.detail || `Request failed with status ${response.status}`);
    }

    const updatedProfile = await response.json();
    console.log("Profile updated successfully:", updatedProfile);
    
    if (updateData.full_name) {
      localStorage.setItem("user_name", updateData.full_name);
    }
    
    return updatedProfile;
  } catch (error) {
    console.error("Error updating profile:", error);
    throw error;
  }
}

// Helper functions for showing messages (backward compatibility)
function showSuccessMessage(message) {
  showToast('success', 'Success', message);
}

function showErrorMessage(message) {
  showToast('error', 'Error', message);
}

// ========== TASK FUNCTIONS ==========
async function acceptTask(taskId) {
  try {
    console.log(`📨 Accepting task ID: ${taskId}...`);
    
    const result = await apiRequest(`/tasks/apply/${taskId}`, {
      method: "POST"
    });

    showToast('success', 'Task Accepted!', 'You have successfully accepted this task.');
    console.log("✅ Task acceptance successful:", result);
    
    // Close popup and refresh task feed
    const popup = document.getElementById("popup-modal");
    if (popup) {
      popup.classList.add("hidden");
      popup.querySelector(".popup-content").innerHTML = "";
    }
    
    // Reload task feed if we're on that page
    if (document.getElementById("task-feed-list")) {
      loadTaskFeed();
    }
    
    return result;
  } catch (error) {
    console.error("❌ Failed to accept task:", error);
    showToast('error', 'Task Acceptance Failed', error.message || 'Unable to accept this task.');
    throw error;
  }
}

// ========== REPORTS FUNCTIONS ==========
async function createReport(reportData) {
  try {
    const result = await apiRequest("/reports/", {
      method: "POST",
      body: JSON.stringify(reportData)
    });

    showToast('success', 'Report Submitted', 'Your report has been submitted successfully.');
    console.log("✅ Report created:", result);
    return result;
  } catch (error) {
    console.error("❌ Failed to create report:", error);
    showToast('error', 'Report Failed', error.message || 'Failed to submit report.');
    throw error;
  }
}

async function loadMyReports(type = "sent") {
  try {
    const endpoint = type === "sent" ? "/reports/my/sent" : "/reports/my/received";
    const data = await apiRequest(endpoint);
    
    console.log(`✅ Loaded ${type} reports:`, data);
    return data;
  } catch (error) {
    console.error(`❌ Failed to load ${type} reports:`, error);
    throw error;
  }
}

function showReportModal(taskId, toUserId) {
  const modal = document.getElementById("report-modal");
  if (!modal) {
    console.error("Report modal not found");
    return;
  }

  modal.classList.remove("hidden");
  
  const form = modal.querySelector("#report-form");
  if (form) {
    form.onsubmit = async (e) => {
      e.preventDefault();
      
      const reason = form.querySelector("#report-reason").value.trim();
      if (!reason) {
        showToast('error', 'Validation Error', 'Please provide a reason for the report.');
        return;
      }

      try {
        await createReport({
          to_user_id: toUserId,
          task_id: taskId,
          reason: reason
        });
        
        modal.classList.add("hidden");
        form.reset();
      } catch (error) {
        // Error already handled in createReport
      }
    };
  }
}


// ========== DOMContentLoaded ==========
document.addEventListener("DOMContentLoaded", async () => {
  // Check authentication for protected pages
  const currentPage = window.location.pathname;
  const isProtectedPage = currentPage.includes("dashboard") || 
                         currentPage.includes("settings") || 
                         currentPage.includes("task-feed");
  
  if (isProtectedPage) {
    const isValid = await validateSession();
    if (!isValid) {
      console.warn("Invalid session, redirecting to login");
      logout();
      return;
    }
  }

  const emailInput = document.getElementById("email");
  const emailError = document.getElementById("email-error");
  const emailExistsError = document.getElementById("email-exists");


  const loginBtn = document.getElementById("login-btn");
  const signupBtn = document.getElementById("signup-btn");
  const verifyBtn = document.getElementById("verify-btn");


  // === LOGIN ===
  if (loginBtn) {
    loginBtn.addEventListener("click", async () => {
      const email = emailInput.value.trim();
      
      // Validate email format
      if (!validatePUPEmail(emailInput, emailError)) {
        return;
      }

const exists = await emailExists(email);
if (exists) {
  // Show loading state
  const originalText = loginBtn.textContent;
  loginBtn.textContent = "Checking...";
  loginBtn.disabled = true;

  try {
    // Attempt to login directly
    const loginData = await loginWithEmail(email);
    
    // If successful, go directly to dashboard (skip verification for now)
    showToast('success', 'Login Successful!', 'Welcome back! Redirecting to dashboard...');
    setTimeout(() => {
      goToDashboard();
    }, 1000);

  } catch (error) {
    console.error("Login failed:", error);
    
    // Show appropriate error message
    if (error.message.includes("not found") || error.message.includes("Account not found")) {
      emailInput.classList.add("input-error");
      emailExistsError.classList.remove("hidden");
      emailExistsError.textContent = "Account not found! Please sign up first.";
    } else if (error.message.includes("deactivated")) {
      emailInput.classList.add("input-error");
      emailExistsError.classList.remove("hidden");
      emailExistsError.textContent = "Account is deactivated. Please contact support.";
    } else {
      showToast('error', 'Login Failed', error.message || 'An error occurred during login.');
    }
  } finally {
    // Reset button state
    loginBtn.textContent = originalText;
    loginBtn.disabled = false;
  }
} else {
  // If email doesn't exist, show error
  emailInput.classList.add("input-error");
  emailExistsError.classList.remove("hidden");
  emailExistsError.textContent = "Account not found! Please sign up first.";
}



  // === SIGNUP ===
  if (signupBtn) {
    signupBtn.addEventListener("click", async () => {
      const firstName = document.getElementById("firstName");
      const lastName = document.getElementById("lastName");
      const fnameError = document.getElementById("fname-error");
      const lnameError = document.getElementById("lname-error");
      const cb1 = document.getElementById("checkbox1");
      const cb2 = document.getElementById("checkbox2");
      const checkboxError = document.getElementById("checkbox-error");


      const valid =
        validatePUPEmail(emailInput, emailError) &&
        validateName(firstName, fnameError) &&
        validateName(lastName, lnameError) &&
        validateCheckboxes(cb1, cb2, checkboxError);


      if (!valid) return;


      const email = emailInput.value.trim();
      
      // Show loading state
      const originalText = signupBtn.textContent;
      signupBtn.textContent = "Creating Account...";
      signupBtn.disabled = true;

      try {
        // First check if user already exists
        const existingUser = await fetch(`${API_BASE_URL}/users/by-email/${encodeURIComponent(email)}`, {
          headers: getAuthHeaders()
        });
        
        if (existingUser.ok) {
          emailInput.classList.add("input-error");
          emailExistsError.classList.remove("hidden");
          emailExistsError.textContent = "Account already exists! Please login instead.";
          return;
        }



      const fullName = `${firstName.value.trim()} ${lastName.value.trim()}`;
      localStorage.setItem("signup_full_name", fullName);
      localStorage.setItem("signup_email", email);
      goToVerification();
    });
  }


  // === VERIFICATION ===

        // Create new user
        const fullName = `${firstName.value.trim()} ${lastName.value.trim()}`;
        
        const newUser = await apiRequest("/users/", {
          method: "POST",
          body: JSON.stringify({ 
            full_name: fullName, 
            email: email, 
            skill: "Student" 
          })
        });

        console.log("✅ User created successfully:", newUser);
        
        // Now login the user
        const loginData = await loginWithEmail(email);
        
        showToast('success', 'Account Created!', 'Welcome! Your account has been created successfully.');
        setTimeout(() => {
          goToDashboard();
        }, 1000);
        
      } catch (error) {
        console.error("Signup failed:", error);
        showToast('error', 'Signup Failed', error.message || 'Failed to create account.');
      } finally {
        // Reset button state
        signupBtn.textContent = originalText;
        signupBtn.disabled = false;
      }
    });
  }

  // === VERIFICATION (LEGACY SUPPORT) ===

  if (verifyBtn) {
    const errorBox = document.getElementById("signup-error");


    verifyBtn.addEventListener("click", async () => {

      const fullName = localStorage.getItem("signup_full_name");
      const signupEmail = localStorage.getItem("signup_email");
      const loginEmail = localStorage.getItem("login_email");
      const email = signupEmail || loginEmail;



      // For now, just redirect to dashboard since we're skipping OTP
      const email = localStorage.getItem("login_email") || localStorage.getItem("signup_email");
      

      if (!email) {
        if (errorBox) {
          errorBox.textContent = "❌ Session expired. Please start again.";
          errorBox.classList.remove("hidden");
        }
        setTimeout(() => {
          window.location.href = "index.html";
        }, 2000);
        return;
      }



      if (signupEmail && fullName) {
        try {
          const res = await fetch("http://127.0.0.1:8000/users/", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ full_name: fullName, email, skill: "N/A" }),
          });
          if (!res.ok) throw new Error("Signup failed");


          localStorage.removeItem("signup_full_name");
          localStorage.removeItem("signup_email");
        } catch (err) {
          errorBox.textContent = `❌ ${err.message}`;

      // Show loading state
      const originalText = verifyBtn.textContent;
      verifyBtn.textContent = "Verifying...";
      verifyBtn.disabled = true;

      try {
        // Attempt login
        await loginWithEmail(email);
        
        // Clear temporary storage
        localStorage.removeItem("login_email");
        localStorage.removeItem("signup_email");
        localStorage.removeItem("signup_full_name");
        
        showToast('success', 'Verification Successful!', 'Access granted! Redirecting...');
        setTimeout(() => {
          goToDashboard();
        }, 1000);
        
      } catch (error) {
        console.error("Verification failed:", error);
        if (errorBox) {
          errorBox.textContent = `❌ Verification failed: ${error.message}`;

          errorBox.classList.remove("hidden");
        }
      } finally {
        // Reset button state
        verifyBtn.textContent = originalText;
        verifyBtn.disabled = false;
      }



      await fetchUserIdAndStore(email);
      localStorage.removeItem("login_email");
      goToDashboard();
    });
  }


  // === EMAIL LIVE VALIDATION ===
  if (emailInput) {
    emailInput.addEventListener("input", () => {
      validatePUPEmail(emailInput, emailError);
      emailExistsError?.classList.add("hidden");
    });
  }


  // === DASHBOARD AUTOLOAD ===
  const mainContainer = document.getElementById("dashboard-main");
  const sidebarButtons = document.querySelectorAll(".sidebar-btn");


  if (mainContainer) {
    function loadPage(page) {
      console.log(`📄 Loading page: ${page}`);
      
      fetch(`pages/${page}`)
        .then((res) => {
          if (!res.ok) {
            throw new Error(`Failed to load ${page}: ${res.status}`);
          }
          return res.text();
        })
        .then((html) => {
          mainContainer.innerHTML = html;
          
          // Attach event handlers based on loaded page
          if (page === "post-task.html") {
            console.log("🔧 Attaching post-task events");
            setTimeout(() => attachPostTaskEvents(), 100);
          }
          if (page === "task-feed.html") {
            console.log("📋 Loading task feed");
            setTimeout(() => loadTaskFeed(), 100);
          }
          if (page === "settings.html") {
            console.log("⚙️ Attaching profile events");
            setTimeout(() => attachProfileEvents(), 100);
          }
          if (page === "ratings.html") {
            console.log("⭐ Loading ratings page");
            setTimeout(() => loadRatingsPage(), 100);
          }
          
          console.log(`✅ Page ${page} loaded successfully`);
        })
        .catch((err) => {
          console.error(`❌ Error loading ${page}:`, err);
          mainContainer.innerHTML = `
            <div style="padding: 2rem; color: red; text-align: center;">
              <h3>❌ Failed to load page</h3>
              <p>${err.message}</p>
              <button onclick="location.reload()" style="
                background: #667eea; 
                color: white; 
                border: none; 
                padding: 0.5rem 1rem; 
                border-radius: 5px; 
                cursor: pointer;
                margin-top: 1rem;
              ">
                Refresh Page
              </button>
            </div>
          `;
        });
    }


    sidebarButtons.forEach((btn) => {
      btn.addEventListener("click", (e) => {
        e.preventDefault();
        const page = btn.getAttribute("data-page");
        sidebarButtons.forEach((b) => b.classList.remove("active"));
        btn.classList.add("active");
        loadPage(page);
      });
    });


    // Load default page

    loadPage("dashboard-content.html");
  }

  // === ADD LOGOUT FUNCTIONALITY ===
  const logoutBtn = document.querySelector(".logout-btn") || document.getElementById("logout-btn");
  if (logoutBtn) {
    logoutBtn.addEventListener("click", async (e) => {
      e.preventDefault();
      
      try {
        // Call logout endpoint
        await apiRequest("/auth/logout", { method: "POST" });
      } catch (error) {
        console.warn("Logout API call failed:", error);
      }
      
      // Clear local storage and redirect
      logout();
    });
  }

  // === GLOBAL POPUP CLOSE ===
  document.addEventListener("click", (e) => {
    if (e.target.classList.contains("close-popup")) {
      const popup = document.getElementById("popup-modal");
      if (popup) {
        popup.classList.add("hidden");
        popup.querySelector(".popup-content").innerHTML = "";
      }
      
      const reportModal = document.getElementById("report-modal");
      if (reportModal) {
        reportModal.classList.add("hidden");
      }
    }
  });
});


// ========== POST TASK ==========
function attachPostTaskEvents() {
  const postTaskBtn = document.getElementById("post-task-btn");
  if (!postTaskBtn) return;


  postTaskBtn.addEventListener("click", async () => {
    if (!isLoggedIn()) {
      showToast('error', 'Authentication Required', 'Please log in to post a task.');
      setTimeout(() => logout(), 1500);
      return;
    }


    const taskTitle = document.getElementById("task-title").value.trim();
    const taskDescription = document.getElementById("task-desc").value.trim();
    const taskTime = document.getElementById("task-time").value;
    const taskLocation = document.querySelector("input[name='location-type']")?.value.trim();
    const taskTagsinput = document.getElementById("task-tags").value.trim();



    // Input validation (use existing validation functions)

    if (!taskTitle || !taskDescription || !taskTime || !taskLocation) {
      showToast('error', 'Validation Error', 'Please fill in all required fields.');
      return;
    }


    const taskTags = taskTagsinput.split(',').map(tag => tag.trim()).filter(Boolean);
    if (taskTags.length === 0) {
      showToast('error', 'Validation Error', 'You must add at least one tag.');
      return;
    }



    // Construct the task object to send to the backend

    const task = {
      title: taskTitle,
      tags: taskTags,
      description: taskDescription,
      deadline: taskTime,
      location: taskLocation
    };


    console.log("Posting task:", task);


    // Show loading state
    const originalText = postTaskBtn.textContent;
    postTaskBtn.textContent = "Posting...";
    postTaskBtn.disabled = true;


    try {
      const result = await apiRequest("/tasks/", {
        method: "POST",
        body: JSON.stringify(task)
      });



      if (!res.ok) throw new Error("Post failed");
      const result = await res.json();
      alert("🎉 Task posted!");
      console.log(result);

      showToast('success', 'Task Posted!', 'Your task has been posted successfully.');
      console.log("✅ Task posted:", result);
      
      // Clear form
      document.getElementById("task-title").value = "";
      document.getElementById("task-desc").value = "";
      document.getElementById("task-time").value = "";
      document.querySelector("input[name='location-type']").value = "";
      document.getElementById("task-tags").value = "";
      

    } catch (err) {
      console.error("❌ Task posting failed:", err);
      showToast('error', 'Task Post Failed', err.message || 'Failed to post task.');
    } finally {
      // Reset button state
      postTaskBtn.textContent = originalText;
      postTaskBtn.disabled = false;
    }
  });
}

// ========== ENHANCED PROFILE SETTINGS ==========
function attachProfileEvents() {
  console.log("🔧 Attaching profile events...");
  
  // Load current profile data
  loadUserProfile();

  const updateProfileBtn = document.getElementById("update-profile-btn");
  if (!updateProfileBtn) {
    console.error("Update profile button not found");
    return;
  }

  updateProfileBtn.addEventListener("click", async (e) => {
    e.preventDefault();

    if (!isLoggedIn()) {
      showToast('error', 'Authentication Required', 'Please log in to update your profile.');
      setTimeout(() => logout(), 1500);
      return;
    }

    const firstName = document.getElementById("profile-firstName")?.value?.trim();
    const lastName = document.getElementById("profile-lastName")?.value?.trim();
    const skill = document.getElementById("profile-skill")?.value?.trim();
    const bio = document.getElementById("profile-bio")?.value?.trim();

    if (!firstName || !lastName) {
      showToast('error', 'Validation Error', 'First name and last name are required.');
      return;
    }

    const originalText = updateProfileBtn.textContent;
    updateProfileBtn.textContent = "Updating...";
    updateProfileBtn.disabled = true;
    updateProfileBtn.style.opacity = "0.7";

    try {
      const updateData = {
        firstName,
        lastName,
        skill: skill || "",
        bio: bio || ""
      };
      
      const result = await updateUserProfile(updateData);
      
      showToast('success', 'Profile Updated!', 'Your profile information has been successfully updated.');
      
    } catch (error) {
      console.error("Profile update failed:", error);
      
      let errorTitle = 'Update Failed';
      let errorMessage = error.message || 'An unknown error occurred';
      
      if (error.message.includes('network') || error.message.includes('fetch')) {
        errorTitle = 'Network Error';
        errorMessage = 'Please check your internet connection and try again.';
      } else if (error.message.includes('401') || error.message.includes('unauthorized')) {
        errorTitle = 'Authentication Error';
        errorMessage = 'Your session has expired. Please log in again.';
      } else if (error.message.includes('validation') || error.message.includes('invalid')) {
        errorTitle = 'Validation Error';
        errorMessage = 'Please check your input and try again.';
      }
      
      showToast('error', errorTitle, errorMessage);
      
    } finally {
      updateProfileBtn.textContent = originalText;
      updateProfileBtn.disabled = false;
      updateProfileBtn.style.opacity = "1";
    }
  });

  console.log("✅ Profile events attached successfully");
}


// ========== LOAD TASK FEED ==========
async function loadTaskFeed() {
  const list = document.getElementById("task-feed-list") || document.getElementById("task-feed-cards");
  const showing = document.querySelector(".showing-tasks");

  if (!list || !showing) {
    console.error("🚫 Missing required elements for task feed.");
    return;
  }

  if (!isLoggedIn()) {
    list.innerHTML = "<p style='color: red; text-align: center;'>Please log in to view tasks.</p>";
    return;
  }

  console.log("📡 Fetching tasks from backend...");

  try {
    const data = await apiRequest("/tasks/open?limit=100");
    const tasks = data.tasks || [];

    console.log(`✅ Successfully fetched ${tasks.length} tasks.`);
    showing.textContent = `Showing ${tasks.length} of ${tasks.length} tasks`;
    list.innerHTML = "";

    for (const task of tasks) {
      console.log(`👤 Fetching poster info for user: ${task.posted_by}`);
      let fullName = "Anonymous";

      try {
        const user = await apiRequest(`/users/${task.posted_by}`);
        fullName = user.full_name || fullName;
        console.log(`✅ Poster full name: ${fullName}`);
      } catch (userErr) {
        console.error("⚠️ Failed to fetch poster info:", userErr);
      }

      const card = `
        <div class="task-card">
          <div class="task-left">
            <h3>${task.title}</h3>
            <div class="task-tags">${task.description}</div>
            <div class="task-meta">
              <span class="task-due">Due: ${task.deadline || task.time}</span>
            </div>
            <p class="task-desc">${task.tags.map((tag) => `<span>${tag}</span>`).join("")}</p>
            <div class="task-details">
              <span>${task.location}</span>
            </div>
          </div>
          <div class="task-right">
            <div class="task-buttons">
              <button class="btn-blue view-details-btn" data-task='${JSON.stringify(task)}' data-poster='${fullName}'>View Details</button>
              <button class="btn-outline report-btn" data-task-id='${task.id}' data-user-id='${task.posted_by}'>Report</button>
            </div>
          </div>
        </div>
      `;

      list.insertAdjacentHTML("beforeend", card);
    }

    console.log("🎨 Task cards rendered. Setting up event listeners...");

    // View Details listeners
    document.querySelectorAll(".view-details-btn").forEach((btn) => {
      btn.addEventListener("click", () => {
        console.log("👀 View Details clicked.");
        const task = JSON.parse(btn.dataset.task);
        const poster = btn.dataset.poster;

        const popup = document.getElementById("popup-modal");
        const contentBox = popup.querySelector(".popup-content");

        const tagsHTML = task.tags.map(tag => `<span class="tag">${tag}</span>`).join("");

        contentBox.innerHTML = `
          <button class="close-popup" aria-label="Close popup">×</button>
          <h2>${task.title}</h2>
          <div class="tags">${tagsHTML}</div>
          <p><strong>Description:</strong> ${task.description}</p>
          <p><strong>Location:</strong> ${task.location}</p>
          <p><strong>Deadline:</strong> ${task.deadline || task.time}</p>
          <p><strong>Posted By:</strong> ${poster}</p>
          <div class="popup-actions">
            <button class="btn-blue accept-task-btn" data-task-id="${task.id}">Accept Task</button>
            <button class="btn-outline report-task-btn" data-task-id="${task.id}" data-user-id="${task.posted_by}">Report Issue</button>
          </div>
        `;

        // Accept task button
        const acceptBtn = contentBox.querySelector(".accept-task-btn");
        acceptBtn?.addEventListener("click", async () => {
          await acceptTask(task.id);
        });

        // Report button
        const reportBtn = contentBox.querySelector(".report-task-btn");
        reportBtn?.addEventListener("click", () => {
          showReportModal(task.id, task.posted_by);
        });

        popup.classList.remove("hidden");
        console.log("📦 Popup opened with task details.");
      });
    });



if (!list || !showing || !user_id) {
console.error("🚫 Missing one or more required elements or user ID.");
return;
}


console.log("📡 Fetching tasks from backend...");


try {
const res = await fetch("http://localhost:8000/tasks/open?limit=100", {
headers: { "x-user-id": user_id },
});


if (!res.ok) throw new Error(`❌ Task fetch failed with status ${res.status}`);


const data = await res.json();
console.log("📦 Raw response from backend:", data);


if (!Array.isArray(data.tasks)) {
throw new Error("🚫 `tasks` is not an array in the response.");
}


const tasks = data.tasks;
console.log(`✅ Successfully fetched ${tasks.length} tasks.`);
showing.textContent = `Showing ${tasks.length} of ${tasks.length} tasks`;
list.innerHTML = "";


for (const task of tasks) {
console.log(`👤 Fetching poster info for user: ${task.posted_by}`);
let fullName = "Anonymous";
let email = "No email";


try {
const userRes = await fetch(`http://127.0.0.1:8000/users/public/${task.posted_by}`);
if (!userRes.ok) throw new Error(`❌ User fetch failed with status ${userRes.status}`);
const user = await userRes.json();
fullName = user.full_name || fullName;
email = user.email || email;
console.log(`✅ ✅ Poster info: ${fullName} <${email}>`);
} catch (userErr) {
console.error("⚠️ Failed to fetch poster info:", userErr);
}


const card = `
<div class="task-card">
<div class="task-left">
<h3>${task.title}</h3>
<div class="task-tags">${task.description}</div>
<div class="task-meta">
<span class="task-points">${task.points} pts</span>
<span class="task-due">Due in ${task.time}</span>
</div>
<p class="task-desc">${task.tags.map((tag) => `<span>${tag}</span>`).join("")}</p>
<div class="task-details">
<span>${task.location}</span>
</div>
</div>
<div class="task-right">
<div class="task-buttons">
<button class="btn-blue view-details-btn" data-task='${JSON.stringify(task)}' data-poster='${fullName}' data-email='${email}'>View Details</button>
</div>
</div>
</div>
`;


list.insertAdjacentHTML("beforeend", card);
}


console.log("🎨 Task cards rendered. Setting up 'View Details' listeners...");


document.querySelectorAll(".view-details-btn").forEach((btn) => {
btn.addEventListener("click", () => {
console.log("👀 View Details clicked.");
const task = JSON.parse(btn.dataset.task);
console.log("Task object:", task);
const poster = btn.dataset.poster;
const email = btn.dataset.email;


const popup = document.getElementById("popup-modal");
const contentBox = popup.querySelector(".popup-content");


const tagsHTML = task.tags.map(tag => `<span class="tag">${tag}</span>`).join("");
//const applicants = task.applicants?.length || 0;
//const attachments = task.attachments?.length || 0; tanggal tong mga to

console.log("Task ID:", task.task_id);


contentBox.innerHTML = `
<h2>${task.title}</h2>
<div class="tags">${tagsHTML}</div>
<p><strong>Description:</strong> ${task.description}</p>
<p><strong>Location:</strong> ${task.location}</p>
<p><strong>Deadline:</strong> ${task.time}</p>
<p><strong>Posted By:</strong> ${poster}</p>
<p><strong>Email:</strong> <a href="mailto:${email}">${email}</a></p> 
<div class="popup-actions">
<button class="btn-blue">Accept Task</button>
<button class="btn-outline close-popup">x</button>
</div>
`;

const closeBtns = document.querySelectorAll(".close-popup");
if (closeBtns.length > 0) {
  closeBtns.forEach((closeBtn) => {
    closeBtn.addEventListener("click", () => {
      popup.classList.add("hidden");
      contentBox.innerHTML = "";
      console.log("❌ Popup closed.");
    });
  });
}



    // Direct Report listeners
    document.querySelectorAll(".report-btn").forEach((btn) => {
      btn.addEventListener("click", () => {
        const taskId = btn.dataset.taskId;
        const userId = btn.dataset.userId;
        showReportModal(taskId, userId);
      });
    });

  } catch (err) {
    console.error("🔥 Error loading tasks:", err);
    list.innerHTML = `<p style="color:red">⚠️ Failed to load tasks: ${err.message}</p>`;
    showToast('error', 'Task Feed Error', 'Failed to load tasks. Please refresh the page.');
  }
}

// ========== PLACEHOLDER FUNCTIONS FOR MISSING PAGES ==========
function loadRatingsPage() {
  console.log("📊 Loading ratings page...");
  // TODO: Implement ratings functionality
}

// ========== FIXED RATING SYSTEM FUNCTIONALITY ==========
// Replace the existing rating functions in your script.js with these fixed versions

// Global variables for pagination
let receivedRatingsToken = null;
let givenRatingsToken = null;
let receivedRatingsLoading = false;
let givenRatingsLoading = false;
let currentFlagRatingId = null;

// ========== FIXED API FUNCTIONS ==========


async function createRating(ratingData) {
  try {
    console.log(`🌟 Creating rating:`, ratingData);
    
    const result = await apiRequest("/ratings/", {
      method: "POST",
      body: JSON.stringify(ratingData)
    });

    showToast('success', 'Rating Submitted!', 'Your rating has been submitted successfully.');
    console.log("✅ Rating created:", result);
    
    return result;
  } catch (error) {
    console.error("❌ Failed to create rating:", error);
    showToast('error', 'Rating Failed', error.message || 'Unable to submit rating.');
    throw error;
  }
}

console.log("Accepting task with ID:", task.id);


try {
const res = await fetch(`http://127.0.0.1:8000/tasks/${task.task_id}/accept`, {
method: "POST",
headers: {
"Content-Type": "application/json",
"x-user-id": user_id,
},
});


if (!res.ok) throw new Error(`❌ Application failed with status ${res.status}`);
alert("🎉 Successfully applied for the task!");
popup.classList.add("hidden");
console.log("✅ Task application successful.");
} catch (err) {
console.error("❌ Failed to apply for task:", err);
alert("❌ Failed to apply. Try again.");

async function getMyReceivedRatings(pageToken = null, limit = 10) {
  try {
    let endpoint = `/ratings/my/received?limit=${limit}`;
    if (pageToken) {
      endpoint += `&page_token=${pageToken}`;
    }
    
    const result = await apiRequest(endpoint);
    console.log("✅ Received ratings loaded:", result);
    
    return result;
  } catch (error) {
    console.error("❌ Failed to load received ratings:", error);
    throw error;
  }
}

async function getMyGivenRatings(pageToken = null, limit = 10) {
  try {
    let endpoint = `/ratings/my/given?limit=${limit}`;
    if (pageToken) {
      endpoint += `&page_token=${pageToken}`;
    }
    
    const result = await apiRequest(endpoint);
    console.log("✅ Given ratings loaded:", result);
    
    return result;
  } catch (error) {
    console.error("❌ Failed to load given ratings:", error);
    throw error;
  }
}
// COMPLETE REPLACEMENT for getCompletedTasks function in paste.txt
// This version specifically handles task posters being able to rate task doers

async function getCompletedTasks() {
  try {
    console.log("🔍 Loading completed tasks for rating (including posted tasks)...");
    
    const userId = getUserId();
    if (!userId) {
      throw new Error("User not authenticated");
    }
    
    console.log("🔑 Current user ID:", userId);
    
    let allCompletedTasks = [];
    let successfulMethod = null;
    
    // Method 1: Get all tasks (most reliable approach)
    try {
      console.log("📥 Method 1: Fetching all tasks from /tasks/");
      const allTasksResponse = await apiRequest("/tasks/");
      console.log("📊 All tasks response structure:", {
        hasData: !!allTasksResponse,
        type: typeof allTasksResponse,
        keys: allTasksResponse ? Object.keys(allTasksResponse) : [],
        taskCount: allTasksResponse?.tasks?.length || 0
      });
      
      if (allTasksResponse) {
        let tasks = [];
        
        // Handle different response structures
        if (Array.isArray(allTasksResponse)) {
          tasks = allTasksResponse;
        } else if (allTasksResponse.tasks && Array.isArray(allTasksResponse.tasks)) {
          tasks = allTasksResponse.tasks;
        } else if (allTasksResponse.data && Array.isArray(allTasksResponse.data)) {
          tasks = allTasksResponse.data;
        } else if (allTasksResponse.items && Array.isArray(allTasksResponse.items)) {
          tasks = allTasksResponse.items;
        }
        
        console.log(`📋 Found ${tasks.length} total tasks to process`);
        
        // Filter for completed tasks where current user is involved
        const completedTasks = tasks.filter(task => {
          const taskId = task.id || task.task_id;
          const isCompleted = task.status === "completed";
          const isPosted = task.posted_by === userId;
          const isAccepted = task.accepted_by === userId;
          const isCompleted_by = task.completed_by === userId;
          const isInvolved = isPosted || isAccepted || isCompleted_by;
          
          console.log(`🔍 Task ${taskId}:`, {
            title: task.title,
            status: task.status,
            posted_by: task.posted_by,
            accepted_by: task.accepted_by,
            completed_by: task.completed_by,
            isCompleted,
            isPosted,
            isAccepted,
            isCompleted_by,
            isInvolved,
            willInclude: isCompleted && isInvolved
          });
          
          return isCompleted && isInvolved;
        });
        
        allCompletedTasks = completedTasks;
        successfulMethod = "Method 1: /tasks/";
        console.log(`✅ Method 1 successful: Found ${completedTasks.length} completed tasks where user is involved`);
      }
    } catch (error) {
      console.warn("⚠️ Method 1 failed:", error.message);
    }
    
    // Method 2: Try with pagination if Method 1 didn't work
    if (allCompletedTasks.length === 0) {
      try {
        console.log("📥 Method 2: Trying pagination approach");
        
        let hasMore = true;
        let pageToken = null;
        let pageCount = 0;
        const maxPages = 5; // Reasonable limit
        
        while (hasMore && pageCount < maxPages) {
          let endpoint = "/tasks/?limit=50";
          if (pageToken) {
            endpoint += `&page_token=${pageToken}`;
          }
          
          console.log(`📄 Fetching page ${pageCount + 1}: ${endpoint}`);
          const pageResponse = await apiRequest(endpoint);
          
          if (pageResponse && (pageResponse.tasks || Array.isArray(pageResponse))) {
            const tasks = pageResponse.tasks || pageResponse;
            
            const completedInvolved = tasks.filter(task => {
              const isCompleted = task.status === "completed";
              const isInvolved = task.posted_by === userId || 
                               task.accepted_by === userId || 
                               task.completed_by === userId;
              return isCompleted && isInvolved;
            });
            
            allCompletedTasks = allCompletedTasks.concat(completedInvolved);
            console.log(`📄 Page ${pageCount + 1}: Found ${completedInvolved.length} relevant tasks`);
          }
          
          hasMore = pageResponse?.has_more || pageResponse?.next_page_token;
          pageToken = pageResponse?.next_page_token;
          pageCount++;
        }
        
        if (allCompletedTasks.length > 0) {
          successfulMethod = "Method 2: Pagination";
          console.log(`✅ Method 2 successful: Found ${allCompletedTasks.length} completed tasks`);
        }
      } catch (error) {
        console.warn("⚠️ Method 2 failed:", error.message);
      }
    }
    
    // Method 3: Try user-specific endpoints if others failed
    if (allCompletedTasks.length === 0) {
      try {
        console.log("📥 Method 3: Trying user-specific endpoints");
        
        const endpoints = [
          "/tasks/my",
          "/tasks/my?status=completed",
          "/tasks/posted",
          "/tasks/accepted",
          "/tasks/completed"
        ];
        
        for (const endpoint of endpoints) {
          try {
            console.log(`🔗 Trying endpoint: ${endpoint}`);
            const response = await apiRequest(endpoint);
            
            if (response && (response.tasks || Array.isArray(response))) {
              const tasks = response.tasks || response;
              const completedTasks = tasks.filter(task => 
                task.status === "completed" && 
                (task.posted_by === userId || task.accepted_by === userId || task.completed_by === userId)
              );
              
              allCompletedTasks = allCompletedTasks.concat(completedTasks);
              console.log(`✅ ${endpoint}: Found ${completedTasks.length} completed tasks`);
            }
          } catch (endpointError) {
            console.log(`❌ ${endpoint}: ${endpointError.message}`);
          }
        }
        
        if (allCompletedTasks.length > 0) {
          successfulMethod = "Method 3: User-specific endpoints";
        }
      } catch (error) {
        console.warn("⚠️ Method 3 failed:", error.message);
      }
    }
    
    // Remove duplicates and normalize data
    const uniqueTasks = [];
    const seenIds = new Set();
    
    allCompletedTasks.forEach(task => {
      const taskId = task.id || task.task_id;
      if (taskId && !seenIds.has(taskId)) {
        seenIds.add(taskId);
        
        // Normalize task data
        const normalizedTask = {
          id: taskId,
          task_id: taskId,
          title: task.title || `Task ${taskId}`,
          status: task.status,
          posted_by: task.posted_by,
          accepted_by: task.accepted_by,
          completed_by: task.completed_by,
          completed_at: task.completed_at || task.updated_at,
          updated_at: task.updated_at,
          created_at: task.created_at
        };
        
        uniqueTasks.push(normalizedTask);
      }
    });
    
    // Sort by completion date (most recent first)
    uniqueTasks.sort((a, b) => {
      const dateA = new Date(a.completed_at || a.updated_at || 0);
      const dateB = new Date(b.completed_at || b.updated_at || 0);
      return dateB - dateA;
    });
    
    console.log(`✅ FINAL RESULT: ${uniqueTasks.length} unique completed tasks found`);
    console.log(`🔧 Successful method: ${successfulMethod || "None"}`);
    
    // Log detailed breakdown for debugging
    const breakdown = {
      asPosted: uniqueTasks.filter(t => t.posted_by === userId).length,
      asAccepted: uniqueTasks.filter(t => t.accepted_by === userId).length,
      asCompleted: uniqueTasks.filter(t => t.completed_by === userId).length
    };
    
    console.log("📊 Task breakdown:", breakdown);
    
    // Show detailed task info
    uniqueTasks.forEach((task, index) => {
      const role = task.posted_by === userId ? "POSTER" : 
                   task.accepted_by === userId ? "ACCEPTER" : 
                   task.completed_by === userId ? "COMPLETER" : "UNKNOWN";
      
      console.log(`📋 Task ${index + 1}: "${task.title}" - You are the ${role}`);
      console.log(`   └── Posted by: ${task.posted_by}, Accepted by: ${task.accepted_by}, Completed by: ${task.completed_by}`);
    });
    
    if (uniqueTasks.length === 0) {
      console.log("ℹ️ No completed tasks found. This could mean:");
      console.log("   - You haven't posted any tasks that were completed");
      console.log("   - You haven't accepted any tasks that were completed");
      console.log("   - You haven't completed any accepted tasks");
      console.log("   - The API endpoints are returning unexpected data");
    }
    
    return uniqueTasks;
    
  } catch (error) {
    console.error("❌ Complete failure loading completed tasks:", error);
    showToast('error', 'Loading Error', `Failed to load completed tasks: ${error.message}`);
    return [];
  }
}

// ========== FIXED UI HELPER FUNCTIONS ==========

function formatDate(dateString) {
  if (!dateString) return "Unknown date";
  
  try {
    const date = new Date(dateString);
    const now = new Date();
    const diffTime = Math.abs(now - date);
    const diffDays = Math.ceil(diffTime / (1000 * 60 * 60 * 24));
    
    if (diffDays === 1) {
      return "1 day ago";
    } else if (diffDays < 7) {
      return `${diffDays} days ago`;
    } else if (diffDays < 30) {
      const weeks = Math.floor(diffDays / 7);
      return `${weeks} week${weeks > 1 ? 's' : ''} ago`;
    } else {
      return date.toLocaleDateString();
    }
  } catch (error) {
    console.warn("Date formatting error:", error);
    return "Unknown date";
  }
}

function generateStarsHTML(rating, showEmpty = true) {
  let starsHTML = '';
  for (let i = 1; i <= 5; i++) {
    if (i <= rating) {
      starsHTML += '<span class="star filled">★</span>';
    } else if (showEmpty) {
      starsHTML += '<span class="star empty">★</span>';
    }
  }
  return starsHTML;
}

function getUserInitials(fullName) {
  if (!fullName) return "?";
  const names = fullName.trim().split(' ');
  if (names.length === 1) return names[0][0].toUpperCase();
  return (names[0][0] + names[names.length - 1][0]).toUpperCase();
}

function updateRatingStats(statistics) {
  const ratingNumber = document.querySelector('.rating-number');
  const starsDisplay = document.querySelector('.stars-display');
  const totalReviews = document.querySelector('.total-reviews');
  
  if (ratingNumber) {
    ratingNumber.textContent = (statistics.average_rating || 0).toFixed(1);
  }
  
  if (starsDisplay) {
    const stars = starsDisplay.querySelectorAll('.star');
    const avgRating = statistics.average_rating || 0;
    stars.forEach((star, index) => {
      star.classList.toggle('filled', index < Math.round(avgRating));
    });
  }
  
  if (totalReviews) {
    const count = statistics.total_ratings || 0;
    totalReviews.textContent = `${count} review${count !== 1 ? 's' : ''}`;
  }
  
  // Update rating breakdown
  const distribution = statistics.rating_distribution || {};
  const totalRatings = statistics.total_ratings || 0;
  
  for (let i = 1; i <= 5; i++) {
    const count = distribution[i] || 0;
    const percentage = totalRatings > 0 ? (count / totalRatings) * 100 : 0;
    
    const progressBar = document.querySelector(`[data-rating="${i}"]`);
    const countElement = progressBar?.parentElement?.querySelector('.count');
    
    if (progressBar) {
      progressBar.style.width = `${percentage}%`;
    }
    if (countElement) {
      countElement.textContent = count;
    }
  }
}

function createReviewCard(rating, type = 'received') {
  const isGiven = type === 'given';
  const userInfo = isGiven ? 
    { id: rating.to_user_id, name: `User ${rating.to_user_id.substring(0, 8)}` } : 
    { id: rating.from_user_id, name: `User ${rating.from_user_id.substring(0, 8)}` };
  
  const flaggedClass = rating.is_flagged ? 'flagged' : '';
  const givenClass = isGiven ? 'given' : '';
  
  return `
    <div class="review-card ${flaggedClass} ${givenClass}">
      <div class="review-header">
        <div class="review-user-info">
          <div class="user-avatar">${getUserInitials(userInfo.name)}</div>
          <div class="user-details">
            <h4>${userInfo.name}</h4>
            <p class="task-title">${rating.task_title || rating.task_id || 'Task'}</p>
          </div>
        </div>
        <div class="review-meta">
          <div class="review-rating">
            ${generateStarsHTML(rating.rating)}
          </div>
          <div class="review-date">${formatDate(rating.timestamp)}</div>
          ${rating.is_flagged ? '<span class="flagged-indicator">Flagged</span>' : ''}
        </div>
      </div>
      ${rating.comment ? `<p class="review-comment">${rating.comment}</p>` : ''}
      <div class="review-actions">
        ${!isGiven && !rating.is_flagged ? 
          `<button class="btn-flag" onclick="showFlagModal('${rating.rating_id}')">Flag</button>` : 
          ''
        }
      </div>
    </div>
  `;
}

// ========== FIXED MAIN RATINGS PAGE FUNCTIONS ==========

async function loadRatingsPage() {
  console.log("📊 Loading ratings page...");
  
  // Wait for DOM to be ready
  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', loadRatingsPage);
    return;
  }
  
  // Initialize tab functionality
  initializeRatingsTabs();
  
  // Initialize rating form
  initializeRatingForm();
  
  // Load default tab (received ratings)
  await loadReceivedRatings();
  
  // Load completed tasks for rating form
  await loadCompletedTasksForRating();
}

function initializeRatingsTabs() {
  const tabButtons = document.querySelectorAll('.tab-btn');
  const tabContents = document.querySelectorAll('.tab-content');
  
  if (tabButtons.length === 0) {
    console.warn("Tab buttons not found - ratings page may not be loaded");
    return;
  }
  
  tabButtons.forEach(button => {
    button.addEventListener('click', async () => {
      // Update active tab button
      tabButtons.forEach(btn => btn.classList.remove('active'));
      button.classList.add('active');
      
      // Update active tab content
      const targetTab = button.getAttribute('data-tab');
      tabContents.forEach(content => {
        content.classList.remove('active');
      });
      
      const targetContent = document.getElementById(targetTab);
      if (targetContent) {
        targetContent.classList.add('active');
      }
      
      // Load appropriate content
      switch(targetTab) {
        case 'my-received':
          await loadReceivedRatings();
          break;
        case 'my-given':
          await loadGivenRatings();
          break;
        case 'give-rating':
          await loadCompletedTasksForRating();
          break;
      }
    });
  });

}

async function loadReceivedRatings() {
  if (receivedRatingsLoading) return;
  
  const list = document.getElementById('received-reviews-list');
  const loadMoreBtn = document.getElementById('received-load-more');
  
  if (!list) {
    console.warn("Received reviews list element not found");
    return;
  }
  
  try {
    receivedRatingsLoading = true;
    
    if (!receivedRatingsToken) {
      // First load - show loading state
      list.innerHTML = `
        <div class="loading-state">
          <div class="spinner"></div>
          <p>Loading your reviews...</p>
        </div>
      `;
    }
    
    const data = await getMyReceivedRatings(receivedRatingsToken);
    
    // Update statistics
    if (data.statistics) {
      updateRatingStats(data.statistics);
    }
    
    // Clear loading state on first load
    if (!receivedRatingsToken) {
      list.innerHTML = '';
    }
    
    if (data.ratings && data.ratings.length > 0) {
      // Add reviews to list
      data.ratings.forEach(rating => {
        list.insertAdjacentHTML('beforeend', createReviewCard(rating, 'received'));
      });
      
      // Update pagination
      receivedRatingsToken = data.next_page_token;
      if (loadMoreBtn) {
        loadMoreBtn.style.display = data.has_more ? 'block' : 'none';
      }
    } else if (!receivedRatingsToken) {
      // No reviews found
      list.innerHTML = `
        <div class="empty-state">
          <h3>No Reviews Yet</h3>
          <p>You haven't received any reviews yet. Complete some tasks to start getting reviews!</p>
        </div>
      `;
    }
    
  } catch (error) {
    console.error("Error loading received ratings:", error);
    list.innerHTML = `
      <div class="empty-state">
        <h3>Error Loading Reviews</h3>
        <p>Unable to load your reviews: ${error.message}</p>
        <button class="btn-blue" onclick="loadReceivedRatings()">Retry</button>
      </div>
    `;
  } finally {
    receivedRatingsLoading = false;
  }
}

async function loadGivenRatings() {
  if (givenRatingsLoading) return;
  
  const list = document.getElementById('given-reviews-list');
  const loadMoreBtn = document.getElementById('given-load-more');
  
  if (!list) {
    console.warn("Given reviews list element not found");
    return;
  }
  
  try {
    givenRatingsLoading = true;
    
    if (!givenRatingsToken) {
      // First load - show loading state
      list.innerHTML = `
        <div class="loading-state">
          <div class="spinner"></div>
          <p>Loading your given reviews...</p>
        </div>
      `;
    }
    
    const data = await getMyGivenRatings(givenRatingsToken);
    
    // Clear loading state on first load
    if (!givenRatingsToken) {
      list.innerHTML = '';
    }
    
    if (data.ratings && data.ratings.length > 0) {
      // Add reviews to list
      data.ratings.forEach(rating => {
        list.insertAdjacentHTML('beforeend', createReviewCard(rating, 'given'));
      });
      
      // Update pagination
      givenRatingsToken = data.next_page_token;
      if (loadMoreBtn) {
        loadMoreBtn.style.display = data.has_more ? 'block' : 'none';
      }
    } else if (!givenRatingsToken) {
      // No reviews found
      list.innerHTML = `
        <div class="empty-state">
          <h3>No Reviews Given</h3>
          <p>You haven't given any reviews yet. Rate users you've worked with to help build trust in the community!</p>
        </div>
      `;
    }
    
  } catch (error) {
    console.error("Error loading given ratings:", error);
    list.innerHTML = `
      <div class="empty-state">
        <h3>Error Loading Reviews</h3>
        <p>Unable to load your given reviews: ${error.message}</p>
        <button class="btn-blue" onclick="loadGivenRatings()">Retry</button>
      </div>
    `;
  } finally {
    givenRatingsLoading = false;
  }
}

// FIXED: Replace the loadCompletedTasksForRating function in paste.txt with this version
async function loadCompletedTasksForRating() {
  const taskSelect = document.getElementById('task-select');
  const userSelect = document.getElementById('user-select');
  
  if (!taskSelect) {
    console.warn("Task select element not found");
    return;
  }
  
  try {
    taskSelect.innerHTML = '<option value="">Loading tasks...</option>';
    taskSelect.disabled = true;
    
    if (userSelect) {
      userSelect.innerHTML = '<option value="">First select a task...</option>';
      userSelect.disabled = true;
    }
    
    console.log("🔄 Loading completed tasks for rating form...");
    const completedTasks = await getCompletedTasks();
    
    taskSelect.disabled = false;
    
    if (completedTasks.length === 0) {
      taskSelect.innerHTML = '<option value="">No completed tasks available for rating</option>';
      console.log("ℹ️ No completed tasks found for rating");
      showToast('info', 'No Tasks', 'You have no completed tasks available for rating yet. Complete some tasks to start giving ratings!');
      return;
    }
    
    console.log(`✅ Found ${completedTasks.length} completed tasks for rating`);
    
    taskSelect.innerHTML = '<option value="">Choose a completed task...</option>';
    
    completedTasks.forEach(task => {
      const taskId = task.id || task.task_id;
      const option = document.createElement('option');
      
      // Create comprehensive task data object
      const taskData = {
        id: taskId,
        title: task.title || `Task ${taskId}`,
        posted_by: task.posted_by,
        accepted_by: task.accepted_by,
        completed_by: task.completed_by,
        completed_at: task.completed_at || task.updated_at,
        status: task.status
      };
      
      option.value = JSON.stringify(taskData);
      
      // Create display text with date
      const completedDate = task.completed_at || task.updated_at;
      const dateText = completedDate ? ` (completed ${formatDate(completedDate)})` : '';
      option.textContent = `${taskData.title}${dateText}`;
      
      taskSelect.appendChild(option);
      
      console.log(`Added task option: ${taskData.title} (ID: ${taskId})`);
    });
    
    console.log("✅ Task selection dropdown populated successfully");
    
  } catch (error) {
    console.error("❌ Error loading completed tasks:", error);
    taskSelect.disabled = false;
    taskSelect.innerHTML = '<option value="">Error loading tasks - Please refresh and try again</option>';
    showToast('error', 'Loading Error', 'Failed to load completed tasks. Please refresh the page and try again.');
  }
}

function initializeRatingForm() {
  const taskSelect = document.getElementById('task-select');
  const userSelect = document.getElementById('user-select');
  const starInputs = document.querySelectorAll('.star-input');
  const ratingValue = document.getElementById('rating-value');
  const commentTextarea = document.getElementById('rating-comment');
  const commentCount = document.getElementById('comment-count');
  const ratingForm = document.getElementById('rating-form');
  const clearBtn = document.getElementById('clear-rating-form');
  
  if (!taskSelect || !userSelect) {
    console.warn("Rating form elements not found");
    return;
  }
  
// COMPLETE REPLACEMENT for the task selection handler in initializeRatingForm function
// This ensures task posters can rate task doers properly

// Task selection handler - ENHANCED FOR POSTER-TO-DOER RATING
taskSelect.addEventListener('change', function() {
  const selectedValue = this.value;
  userSelect.innerHTML = '<option value="">Select user to rate...</option>';
  userSelect.disabled = true;
  
  if (!selectedValue) {
    userSelect.innerHTML = '<option value="">First select a task...</option>';
    return;
  }
  
  try {
    const taskData = JSON.parse(selectedValue);
    const currentUserId = getUserId();
    
    console.log("🎯 Processing task for user selection:", {
      taskId: taskData.id,
      title: taskData.title,
      posted_by: taskData.posted_by,
      accepted_by: taskData.accepted_by,
      completed_by: taskData.completed_by,
      currentUserId: currentUserId
    });
    
    // Determine current user's role in this task
    const userRole = {
      isPoster: taskData.posted_by === currentUserId,
      isAccepter: taskData.accepted_by === currentUserId,
      isCompleter: taskData.completed_by === currentUserId
    };
    
    console.log("👤 Current user role:", userRole);
    
    // Get all users involved in the task (excluding current user)
    const allInvolvedUsers = [
      { id: taskData.posted_by, role: 'Task Poster', field: 'posted_by' },
      { id: taskData.accepted_by, role: 'Task Accepter', field: 'accepted_by' },
      { id: taskData.completed_by, role: 'Task Completer', field: 'completed_by' }
    ].filter(user => user.id && user.id !== currentUserId);
    
    // Remove duplicates (same user might have multiple roles)
    const uniqueUsers = [];
    const seenUserIds = new Set();
    
    allInvolvedUsers.forEach(user => {
      if (!seenUserIds.has(user.id)) {
        seenUserIds.add(user.id);
        
        // Collect all roles for this user
        const allRoles = allInvolvedUsers
          .filter(u => u.id === user.id)
          .map(u => u.role);
        
        uniqueUsers.push({
          id: user.id,
          roles: allRoles
        });
      }
    });
    
    console.log("👥 Users available for rating:", uniqueUsers);
    
    if (uniqueUsers.length === 0) {
      userSelect.innerHTML = '<option value="">No other users found for this task</option>';
      console.warn("⚠️ No other users found for rating in this task");
      
      // Provide specific feedback based on user role
      let message = 'This task does not have any other users that you can rate.';
      if (userRole.isPoster) {
        message = 'This task was not accepted or completed by another user yet.';
      } else if (userRole.isAccepter || userRole.isCompleter) {
        message = 'No other users are available to rate for this task.';
      }
      
      showToast('info', 'No Users to Rate', message);
      return;
    }
    
    // Add each user as an option with their role(s)
    uniqueUsers.forEach(user => {
      const option = document.createElement('option');
      option.value = user.id;
      
      // Create display name with role(s)
      const userDisplayId = user.id.substring(0, 8);
      const roleText = user.roles.length > 1 ? 
        `(${user.roles.join(' & ')})` : 
        `(${user.roles[0]})`;
      
      const userDisplayName = `User ${userDisplayId}... ${roleText}`;
      option.textContent = userDisplayName;
      
      userSelect.appendChild(option);
      
      console.log(`➕ Added rating option: ${userDisplayName}`);
    });
    
    userSelect.disabled = false;
    
    // Show informative message about the rating context
    const currentUserRoleText = 
      userRole.isPoster ? 'the poster' :
      userRole.isAccepter ? 'the accepter' :
      userRole.isCompleter ? 'the completer' : 
      'a participant';
    
    console.log(`ℹ️ You are ${currentUserRoleText} of task: "${taskData.title}"`);
    console.log(`✅ ${uniqueUsers.length} user(s) available for rating`);
    
    // Special message for task posters
    if (userRole.isPoster) {
      console.log("🏆 As the task poster, you can rate the person(s) who worked on your task");
    }
    
  } catch (error) {
    console.error("❌ Error processing task data for user selection:", error);
    userSelect.innerHTML = '<option value="">Error loading users - Please try selecting a different task</option>';
    showToast('error', 'Selection Error', 'There was an error loading users for this task. Please try selecting a different task.');
  }
});
  
  // Star rating handler
  starInputs.forEach((star, index) => {
    star.addEventListener('click', () => {
      const rating = index + 1;
      ratingValue.value = rating;
      
      // Update visual state
      starInputs.forEach((s, i) => {
        s.classList.toggle('active', i < rating);
      });
    });
    
    star.addEventListener('mouseenter', () => {
      const rating = index + 1;
      starInputs.forEach((s, i) => {
        s.style.color = i < rating ? '#fbbf24' : '#d1d5db';
      });
    });
  });
  
  // Reset stars on mouse leave
  const starRating = document.querySelector('.star-rating');
  if (starRating) {
    starRating.addEventListener('mouseleave', () => {
      const currentRating = parseInt(ratingValue.value) || 0;
      starInputs.forEach((s, i) => {
        s.style.color = i < currentRating ? '#fbbf24' : '#d1d5db';
      });
    });
  }
  
  // Comment character count
  if (commentTextarea && commentCount) {
    commentTextarea.addEventListener('input', function() {
      const length = this.value.length;
      commentCount.textContent = length;
      
      const characterCountEl = document.querySelector('.character-count');
      if (characterCountEl) {
        characterCountEl.classList.remove('warning', 'error');
        
        if (length > 450) {
          characterCountEl.classList.add('error');
        } else if (length > 400) {
          characterCountEl.classList.add('warning');
        }
        
        // Validate minimum length if text exists
        if (length > 0 && length < 3) {
          characterCountEl.classList.add('error');
        }
      }
    });
  }
  
  // Form submission
  if (ratingForm) {
    ratingForm.addEventListener('submit', async (e) => {
      e.preventDefault();
      await submitRating();
    });
  }
  
  // Clear form
  if (clearBtn) {
    clearBtn.addEventListener('click', () => {
      if (ratingForm) ratingForm.reset();
      if (userSelect) {
        userSelect.innerHTML = '<option value="">First select a task...</option>';
        userSelect.disabled = true;
      }
      starInputs.forEach(star => {
        star.classList.remove('active');
        star.style.color = '#d1d5db';
      });
      if (ratingValue) ratingValue.value = '';
      if (commentCount) commentCount.textContent = '0';
    });
  }
}

async function submitRating() {
  const taskSelect = document.getElementById('task-select');
  const userSelect = document.getElementById('user-select');
  const ratingValue = document.getElementById('rating-value');
  const commentTextarea = document.getElementById('rating-comment');
  const submitBtn = document.getElementById('submit-rating-btn');
  
  // Validate form
  if (!taskSelect?.value) {
    showToast('error', 'Validation Error', 'Please select a task.');
    return;
  }
  
  if (!userSelect?.value) {
    showToast('error', 'Validation Error', 'Please select a user to rate.');
    return;
  }
  
  if (!ratingValue?.value) {
    showToast('error', 'Validation Error', 'Please select a star rating.');
    return;
  }
  
  const comment = commentTextarea?.value?.trim() || '';
  if (comment && (comment.length < 3 || comment.length > 500)) {
    showToast('error', 'Validation Error', 'Comment must be between 3-500 characters if provided.');
    return;
  }
  
  try {
    const taskData = JSON.parse(taskSelect.value);
    
    const ratingData = {
      task_id: taskData.id,
      to_user_id: userSelect.value,
      rating: parseInt(ratingValue.value),
      comment: comment || null
    };
    
    console.log("Submitting rating:", ratingData);
    
    // Show loading state
    const originalText = submitBtn?.textContent || 'Submit Rating';
    if (submitBtn) {
      submitBtn.textContent = 'Submitting...';
      submitBtn.disabled = true;
    }
    
    await createRating(ratingData);
    
    // Clear form on success
    const clearBtn = document.getElementById('clear-rating-form');
    if (clearBtn) clearBtn.click();
    
    // Refresh given ratings if that tab is active
    const activeTab = document.querySelector('.tab-content.active');
    if (activeTab && activeTab.id === 'my-given') {
      givenRatingsToken = null;
      await loadGivenRatings();
    }
    
  } catch (error) {
    console.error("Error submitting rating:", error);
    // Error already handled in createRating
  } finally {
    if (submitBtn) {
      submitBtn.textContent = 'Submit Rating';
      submitBtn.disabled = false;
    }
  }
}

// ========== MODAL FUNCTIONS ==========

function showFlagModal(ratingId) {
  currentFlagRatingId = ratingId;
  const modal = document.getElementById('flag-modal');
  if (modal) {
    modal.classList.add('show');
    
    // Initialize flag form
    const flagForm = document.getElementById('flag-form');
    const flagTextarea = document.getElementById('flag-reason');
    const flagCount = document.getElementById('flag-count');
    
    if (flagTextarea) {
      flagTextarea.value = '';
    }
    if (flagCount) {
      flagCount.textContent = '0';
    }
    
    // Character count handler
    if (flagTextarea && flagCount) {
      flagTextarea.oninput = function() {
        const length = this.value.length;
        flagCount.textContent = length;
        
        const characterCountEl = flagCount.parentElement;
        if (characterCountEl) {
          characterCountEl.classList.remove('warning', 'error');
          
          if (length < 10) {
            characterCountEl.classList.add('error');
          } else if (length > 450) {
            characterCountEl.classList.add('warning');
          }
        }
      };
    }
    
    // Form submission
    if (flagForm) {
      flagForm.onsubmit = async (e) => {
        e.preventDefault();
        await submitFlag();
      };
    }
  }
}

async function submitFlag() {
  const flagTextarea = document.getElementById('flag-reason');
  const reason = flagTextarea?.value?.trim() || '';
  
  if (reason.length < 10) {
    showToast('error', 'Validation Error', 'Flag reason must be at least 10 characters long.');
    return;
  }
  
  try {
    await flagRating(currentFlagRatingId, reason);
    
    // Close modal
    const flagModal = document.getElementById('flag-modal');
    if (flagModal) {
      flagModal.classList.remove('show');
    }
    
    // Refresh current ratings view
    const activeTab = document.querySelector('.tab-content.active');
    if (activeTab && activeTab.id === 'my-received') {
      receivedRatingsToken = null;
      await loadReceivedRatings();
    }
    
  } catch (error) {
    console.error("Error submitting flag:", error);
    // Error already handled in flagRating
  }
}



popup.classList.remove("hidden");
console.log("📦 Popup opened with task details.");

async function flagRating(ratingId, reason) {
  try {
    console.log(`🚩 Flagging rating ${ratingId} with reason:`, reason);
    
    const result = await apiRequest(`/ratings/${ratingId}/flag?flag_reason=${encodeURIComponent(reason)}`, {
      method: "POST"
    });

    showToast('success', 'Rating Flagged', 'Rating has been flagged for review.');
    console.log("✅ Rating flagged:", result);
    
    return result;
  } catch (error) {
    console.error("❌ Failed to flag rating:", error);
    showToast('error', 'Flag Failed', error.message || 'Unable to flag rating.');
    throw error;
  }
}

// ========== EVENT LISTENERS ==========

// Close modal handlers
document.addEventListener('click', (e) => {
  if (e.target.classList.contains('close-modal') || e.target.classList.contains('modal-overlay')) {
    document.querySelectorAll('.modal-overlay').forEach(modal => {
      modal.classList.remove('show');
    });
  }

});

// Load more buttons
document.addEventListener('DOMContentLoaded', () => {
  const receivedLoadMore = document.getElementById('received-load-more');
  const givenLoadMore = document.getElementById('given-load-more');
  
  if (receivedLoadMore) {
    receivedLoadMore.addEventListener('click', async () => {
      await loadReceivedRatings();
    });
  }
  
  if (givenLoadMore) {
    givenLoadMore.addEventListener('click', async () => {
      await loadGivenRatings();
    });
  }
});



} catch (err) {
console.error("🔥 Error loading tasks:", err);
list.innerHTML = `<p style="color:red">⚠️ Failed to load tasks.</p>`;
=======
// Export functions for global use
window.loadRatingsPage = loadRatingsPage;
window.showFlagModal = showFlagModal;
window.loadReceivedRatings = loadReceivedRatings;
window.loadGivenRatings = loadGivenRatings;
window.createRating = createRating;
window.getCompletedTasks = getCompletedTasks;


// Function to manually reset ratings page state
function resetRatingsPage() {
  console.log("🔄 Resetting ratings page state...");
  
  // Reset pagination tokens
  receivedRatingsToken = null;
  givenRatingsToken = null;
  receivedRatingsLoading = false;
  givenRatingsLoading = false;
  currentFlagRatingId = null;
  
  // Clear any loading states
  const lists = ['received-reviews-list', 'given-reviews-list'];
  lists.forEach(listId => {
    const list = document.getElementById(listId);
    if (list) {
      list.innerHTML = '';
    }
  });
  
  // Reset form
  const clearBtn = document.getElementById('clear-rating-form');
  if (clearBtn) {
    clearBtn.click();
  }
  
  console.log("✅ Ratings page state reset");

}

// Enhanced error handling for common issues
function handleRatingError(error, context = "rating operation") {
  console.error(`Error in ${context}:`, error);
  
  if (error.message?.includes("401") || error.message?.includes("unauthorized")) {
    showToast('error', 'Authentication Error', 'Please log in again to continue.');
    // Optionally redirect to login
    return;
  }
  
  if (error.message?.includes("404")) {
    showToast('error', 'Not Found', 'The requested item was not found.');
    return;
  }
  
  if (error.message?.includes("403") || error.message?.includes("forbidden")) {
    showToast('error', 'Permission Denied', 'You do not have permission to perform this action.');
    return;
  }
  
  if (error.message?.includes("network") || error.message?.includes("fetch")) {
    showToast('error', 'Connection Error', 'Please check your internet connection and try again.');
    return;
  }
  
  // Generic error
  showToast('error', 'Error', error.message || `An error occurred during ${context}.`);
}



// 👇 Close modal on DOM ready
document.addEventListener("DOMContentLoaded", () => {
const popup = document.getElementById("popup-modal");
document.addEventListener("click", (e) => {
if (e.target.classList.contains("close-popup")) {
popup.classList.add("hidden");
popup.querySelector(".popup-content").innerHTML = "";
console.log("❌ Popup closed (global listener).");

// Function to check if user can access ratings page
function checkRatingsPageAccess() {
  const userId = getUserId();
  const sessionToken = getSessionToken();
  
  if (!userId || !sessionToken) {
    showToast('error', 'Access Denied', 'Please log in to access the ratings page.');
    return false;
  }
  
  return true;
}

// Enhanced page load function with better error handling
async function loadRatingsPageSafe() {
  console.log("📊 Safely loading ratings page...");
  
  // Check access first
  if (!checkRatingsPageAccess()) {
    return;
  }
  
  try {
    // Wait for DOM to be ready
    if (document.readyState === 'loading') {
      await new Promise(resolve => {
        document.addEventListener('DOMContentLoaded', resolve);
      });
    }
    
    // Verify required elements exist
    const requiredElements = [
      'received-reviews-list',
      'given-reviews-list', 
      'task-select',
      'user-select',
      'rating-form'
    ];
    
    const missingElements = requiredElements.filter(id => !document.getElementById(id));
    
    if (missingElements.length > 0) {
      console.error("Missing required elements:", missingElements);
      showToast('error', 'Page Error', 'Ratings page is not properly loaded. Please refresh the page.');
      return;
    }
    
    // Initialize everything
    initializeRatingsTabs();
    initializeRatingForm();
    
    // Load default content
    await Promise.all([
      loadReceivedRatings().catch(error => {
        console.warn("Failed to load received ratings:", error);
        handleRatingError(error, "loading received ratings");
      }),
      loadCompletedTasksForRating().catch(error => {
        console.warn("Failed to load completed tasks:", error);
        handleRatingError(error, "loading completed tasks");
      })
    ]);
    
    console.log("✅ Ratings page loaded successfully");
    
  } catch (error) {
    console.error("Failed to load ratings page:", error);
    handleRatingError(error, "loading ratings page");
  }
}

// Export debug functions
window.testRatingsAPI = testRatingsAPI;
window.resetRatingsPage = resetRatingsPage;
window.loadRatingsPageSafe = loadRatingsPageSafe;
window.handleRatingError = handleRatingError;

// ========== INITIALIZATION ==========

// Auto-initialize if on ratings page
document.addEventListener('DOMContentLoaded', () => {
  // Check if we're on the ratings page
  if (window.location.pathname.includes('ratings') || 
      document.querySelector('.ratings-container') ||
      document.getElementById('received-reviews-list')) {
    
    console.log("🎯 Detected ratings page, auto-initializing...");
    loadRatingsPageSafe();
  }
});

});


// NEW NEW NEW
// ============================
// HANDLER: Accepted Tasks Popup
// ============================


function setupAcceptedTasksPopup() {
  const acceptedCard = document.querySelector("#my-tasks-accepted");


  if (!acceptedCard) {
    console.warn("📌 No 'My Tasks Accepted' card found.");
    return;
  }


  // Avoid multiple event listeners
  if (acceptedCard.dataset.popupBound === "true") return;
  acceptedCard.dataset.popupBound = "true";


  acceptedCard.style.cursor = "pointer";
  acceptedCard.addEventListener("click", () => {
    showAcceptedTasksPopup();
  });
}


function showAcceptedTasksPopup() {
  const modal = document.getElementById("accepted-tasks-modal");
  const closeBtn = document.getElementById("close-modal");


  modal.classList.remove("hidden");
  loadAcceptedTasksPopup(); // loads + updates popup contents


  closeBtn.addEventListener("click", () => {
    modal.classList.add("hidden");
  });
}


// ============================
// FETCH + RENDER: Accepted Tasks
// ============================


async function fetchAcceptedTasks() {
  const user_id = localStorage.getItem("user_id");


  try {
    const response = await fetch(`http://127.0.0.1:8000/tasks/my/accepted`, {
      method: "GET",
      headers: {
        "Content-Type": "application/json",
        "x-user-id": user_id,
      },
    });

    const data = await response.json();
    return data.tasks || [];
  } catch (error) {
    console.error("❌ Error fetching accepted tasks:", error);
    return [];
  }
}

async function loadAcceptedTasksPopup() {
  const tasks = await fetchAcceptedTasks();
  updateAcceptedTaskCount(tasks);

  const popup = document.createElement("div");
  popup.className = "popup-overlay";
  popup.innerHTML = `
    <div class="popup-content animate-fadeIn">
      <h2 class="popup-title">📋 My Tasks Accepted</h2>
      <div id="accepted-tasks-container" class="task-list-container">
        <p class="loading-text">Loading your tasks...</p>
      </div>
      <button class="close-popup-btn" onclick="closePopup()">X</button>
    </div>
  `;
  document.body.appendChild(popup);

  const container = document.getElementById("accepted-tasks-container");
  container.innerHTML = "";


  if (tasks.length > 0) {
    tasks.forEach((task) => {
      const card = document.createElement("div");
      card.className = "accepted-task-card animate-slideUp";


      card.innerHTML = `
        <div class="task-card-left">
          <h3>${task.title}</h3>
          <p class="task-desc">${task.description || "No description"}</p>
          <div class="task-tags">
            ${task.tags.map((tag) => `<span class="tag">${tag}</span>`).join("")}
          </div>
          <p class="task-points">🪙 ${task.points || 0} pts</p>
        </div>
        <div class="task-card-right">
          <button class="complete-task-btn" onclick="markTaskCompleted('${task.task_id}')">TASK COMPLETED</button>
        </div>
      `;
      container.appendChild(card);
    });
  } else {
    container.innerHTML = `<p class="no-tasks-msg">You have not accepted any tasks yet.</p>`;
  }
}

function updateAcceptedTaskCount(tasks) {
  const countElement = document.getElementById("accepted-task-count");
  if (countElement) {
    countElement.textContent = tasks.length;
  }
}

function closePopup() {
  const popup = document.querySelector(".popup-overlay");
  if (popup) popup.remove();
}

function markTaskCompleted(taskId) {
  console.log("✅ Completed task:", taskId);
  // TODO: Call backend to mark task as completed
}

// ============================
// INIT: On Dashboard Load
// ============================

async function initDashboardAcceptedTasks() {
  setupAcceptedTasksPopup();
  
  const tasks = await fetchAcceptedTasks();
  updateAcceptedTaskCount(tasks);
}

const observer = new MutationObserver(() => {
  initDashboardAcceptedTasks();
});

const dashboardMain = document.querySelector("#dashboard-main");
if (dashboardMain) {
  const observerAccepted = new MutationObserver(() => {
    initDashboardAcceptedTasks();
  });

  observerAccepted.observe(dashboardMain, {
    childList: true,
    subtree: true,
  });


  initDashboardAcceptedTasks();
}

initDashboardAcceptedTasks(); // initial run when page loads

// ============================
// HANDLER: Completed Tasks Popup
// ============================

function setupCompletedTasksPopup() {
  const observeDOM = (callback) => {
    const observer = new MutationObserver(callback);
    observer.observe(document.body, {
      childList: true,
      subtree: true,
    });
  };


  const bindPopupClick = () => {
    const completedCard = document.querySelector(".action-card.violet");


    if (!completedCard) return;


    // Avoid duplicate binding
    if (completedCard.dataset.popupBound === "true") return;
    completedCard.dataset.popupBound = "true";


    completedCard.style.cursor = "pointer";
    completedCard.addEventListener("click", () => {
      showCompletedTasksPopup();
    });
  };


  // Initial attempt
  bindPopupClick();


  // Watch DOM for dynamic load
  observeDOM(() => {
    bindPopupClick();
  });
}


function showCompletedTasksPopup() {
  const existing = document.querySelector("#completed-tasks-popup");
  if (existing) existing.remove();


  const popup = document.createElement("div");
  popup.id = "completed-tasks-popup";
  popup.className = "popup-overlay";
  popup.innerHTML = `
    <div class="popup-content animate-fadeIn">
      <h2 class="popup-title">✅ My Completed Tasks</h2>
      <div id="completed-tasks-container" class="task-list-container">
        <p class="loading-text">Loading your tasks...</p>
      </div>
      <button class="close-popup-btn" onclick="closePopup()">✖</button>
    </div>
  `;
  document.body.appendChild(popup);


  loadCompletedTasksPopup();
}


// ============================
// FETCH + RENDER: Completed Tasks (User Involved)
// ============================


async function fetchCompletedByOthersTasks() {
  const user_id = localStorage.getItem("user_id");
  if (!user_id) {
    console.warn("❌ No user ID found in localStorage.");
    return [];
  }


  try {
    const response = await fetch(`http://127.0.0.1:8000/tasks/completed_by_others`, {
      method: "GET",
      headers: {
        "Content-Type": "application/json",
        "x-user-id": user_id,
      },
    });


    if (!response.ok) throw new Error("Failed to fetch tasks");
    const data = await response.json();
    return data.tasks || [];
  } catch (error) {
    console.error("❌ Error fetching completed tasks:", error);
    return [];
  }
}


async function loadCompletedTasksPopup() {
  const container = document.getElementById("completed-tasks-container");
  if (!container) return;


  container.innerHTML = `<p class="loading-text">Loading your tasks...</p>`;


  const user_id = localStorage.getItem("user_id");
  const allTasks = await fetchCompletedByOthersTasks();


  // ✅ Filter based on custom rules
  const tasks = allTasks.filter((task) => {
    return (
      task.status === "completed" &&
      (
        task.completed_by === user_id ||
        task.accepted_by === user_id ||
        task.doer === user_id
      ) &&
      task.posted_by !== user_id
    );
  });


  if (tasks.length === 0) {
    container.innerHTML = `<p class="no-tasks-msg">No completed tasks found.</p>`;
    return;
  }


  container.innerHTML = "";


  tasks.forEach((task) => {
    const card = document.createElement("div");
    card.className = "accepted-task-card animate-slideUp";


    // Determine user role
    let role = "Involved";
    if (task.completed_by === user_id) role = "Completer";
    else if (task.accepted_by === user_id) role = "Accepter";
    else if (task.doer === user_id) role = "Doer";


    card.innerHTML = `
      <div class="task-card-left">
        <h3>${task.title}</h3>
        <p class="task-desc">${task.description || "No description"}</p>
        <div class="task-tags">
          ${(task.tags || []).map((tag) => `<span class="tag">${tag}</span>`).join("")}
        </div>
        <p class="task-points">🪙 ${task.points || 0} pts</p>
        <p class="task-status">✅ Completed · 🧍 Role: ${role}</p>
      </div>
    `;
    container.appendChild(card);
  });
}


// ============================
// REUSE: Close Any Popup
// ============================


function closePopup() {
  const popup = document.querySelector(".popup-overlay");
  if (popup) popup.remove();
}


// ============================
// INIT
// ============================


document.addEventListener("DOMContentLoaded", () => {
  setupCompletedTasksPopup();
});



document.addEventListener("DOMContentLoaded", () => {
  setupAcceptedTasksPopup();
  initDashboardAcceptedTasks();
});

document.addEventListener('DOMContentLoaded', function() {
  setupAcceptedTasksPopup();
});
=======

// Also provide a manual initialization function
window.initializeRatingsPage = loadRatingsPageSafe;
