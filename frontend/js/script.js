// ========== CONFIGURATION ==========
const API_BASE_URL = "http://127.0.0.1:8000";
const API_BASE_URL_URL = "http://127.0.0.1:8000"; // Keep for backward compatibility

// Make API_BASE_URL available globally for settings.html
window.API_BASE_URL = API_BASE_URL;

// Global variables for skills management
let skillsOffered = [];
let skillsWanted = [];


// ========== TOAST NOTIFICATION SYSTEM ========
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

// Add this function for backward compatibility
function removeToast(toastId) {
  if (typeof toastId === 'string') {
    closeToast(toastId);
  } else {
    // If passed a DOM element directly (from settings.html)
    if (toastId && toastId.classList) {
      toastId.classList.remove('show');
      setTimeout(() => {
        if (toastId.parentElement) {
          toastId.parentElement.removeChild(toastId);
        }
      }, 400);
    }
  }
}

// Global alias for compatibility
window.removeToast = removeToast;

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
  
  // Primary authentication: Use session token if available
  if (sessionToken) {
    headers["Authorization"] = `Bearer ${sessionToken}`;
    // Don't send x-user-id if we have a valid session token
    console.log("🔑 Using session-based authentication");
    return headers;
  }
  
  // Fallback authentication: Use user ID header only if no session token
  if (userId) {
    headers["x-user-id"] = userId;
    console.log("⚠️ Using fallback user-id authentication");
    return headers;
  }
  
  console.log("❌ No authentication credentials available");
  return headers;
}

let authHeaderLogged = false; // ✅ cache flag

function getAuthHeaders() {
  const sessionToken = getSessionToken();
  const userId = getUserId();
  
  const headers = {
    "Content-Type": "application/json"
  };
  
  // Primary authentication
  if (sessionToken) {
    headers["Authorization"] = `Bearer ${sessionToken}`;
    if (!authHeaderLogged) {
      console.log("🔑 Using session-based authentication");
      authHeaderLogged = true; // ✅ mark as logged
    }
    return headers;
  }
  
  // Fallback authentication
  if (userId) {
    if (!authHeaderLogged) {
      console.log("⚠️ Using fallback user-id authentication");
      authHeaderLogged = true;
    }
    headers["x-user-id"] = userId;
    return headers;
  }
  
  if (!authHeaderLogged) {
    console.log("❌ No authentication credentials available");
    authHeaderLogged = true;
  }
  return headers;
}


async function logout() {
  try {
    // Try to logout on server first
    await apiRequest("/auth/logout", { method: "POST" });
    console.log("✅ Server logout successful");
  } catch (error) {
    console.warn("⚠️ Server logout failed, proceeding with local cleanup:", error);
  }
  
  // Clear all stored authentication data
  localStorage.removeItem("session_token");
  localStorage.removeItem("user_id");
  localStorage.removeItem("user_email");
  localStorage.removeItem("user_name");
  sessionStorage.clear();
  
  console.log("🧹 All authentication data cleared");
  
  // Redirect to login
  window.location.href = "index.html";
}

// ========== API HELPERS ==========
async function apiRequest(endpoint, options = {}) {
  try {
    const url = `${API_BASE_URL_URL}${endpoint}`;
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
async function sendOTP(email) {
  try {
    console.log(`📧 Sending OTP to email: ${email}`);
    
    // Check if user exists first
    const response = await fetch(`${API_BASE_URL_URL}/auth/login`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json"
      },
      body: JSON.stringify({ email })
    });

    if (!response.ok) {
      const errorData = await response.json().catch(() => ({}));
      throw new Error(errorData.detail || `Failed to send OTP with status ${response.status}`);
    }

    const data = await response.json();
    console.log("✅ OTP send request successful (user exists):", data);

    // Store email temporarily for verification step
    localStorage.setItem("login_email", email);
    
    return data;
  } catch (error) {
    console.error("❌ Failed to send OTP:", error);
    throw error;
  }
}

async function loginWithEmail(email) {
  try {
    console.log(`🔐 Attempting login with email: ${email}`);
    
    const response = await fetch(`${API_BASE_URL_URL}/auth/login`, {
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
    // Store authentication data with validation
    if (loginData.session_token) {
      localStorage.setItem("session_token", loginData.session_token);
      console.log("✅ Session token stored successfully");
    } else {
      console.warn("⚠️ No session token received from server");
    }

    localStorage.setItem("user_id", loginData.user_id);
    localStorage.setItem("user_email", loginData.user_info.email);
    localStorage.setItem("user_name", loginData.user_info.full_name);

    console.log("🔐 Authentication data stored:", {
      hasSessionToken: !!loginData.session_token,
      userId: loginData.user_id,
      email: loginData.user_info.email
    });

    return loginData;
  } catch (error) {
    console.error("❌ Login failed:", error);
    throw error;
  }
}

let sessionChecked = false; // ✅ cache flag

async function validateSession() {
  if (sessionChecked) return true; // ✅ skip if already validated

  try {
    const sessionToken = getSessionToken();
    const userId = getUserId();
    
    if (!sessionToken && !userId) {
      console.log("❌ No authentication credentials found");
      return false;
    }

    // Try to validate session
    const response = await apiRequest("/auth/validate");
    console.log("✅ Session validation successful");

    sessionChecked = true; // ✅ mark as done
    return response.valid === true;
  } catch (error) {
    console.error("❌ Session validation failed:", error);
    
    // If validation fails, clear stored credentials
    if (error.message?.includes('401')) {
      console.log("🧹 Clearing invalid session data");
      localStorage.removeItem("session_token");
      localStorage.removeItem("user_id");
      sessionStorage.removeItem("session_token");
    }
    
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

// Enhanced signup validation that enforces PUP fields
function validateSignupForm() {
  const firstName = document.getElementById("firstName");
  const lastName = document.getElementById("lastName");
  const emailInput = document.getElementById("email");
  const branchSelect = document.getElementById("branch");
  const programInput = document.getElementById("program");
  const yearLevelSelect = document.getElementById("yearLevel");
  
  // Get error elements
  const fnameError = document.getElementById("fname-error");
  const lnameError = document.getElementById("lname-error");
  const emailError = document.getElementById("email-error");
  const branchError = document.getElementById("branch-error") || createErrorElement("branch-error");
  const programError = document.getElementById("program-error") || createErrorElement("program-error");
  const yearError = document.getElementById("year-error") || createErrorElement("year-error");
  const skillsError = document.getElementById("skills-error") || createErrorElement("skills-error");
  const checkboxError = document.getElementById("checkbox-error");
  
  const cb1 = document.getElementById("checkbox1");
  const cb2 = document.getElementById("checkbox2");
  
  // Validate all fields
  const validations = [
    validatePUPEmail(emailInput, emailError),
    validateName(firstName, fnameError),
    validateName(lastName, lnameError),
    validateSelect(branchSelect, branchError, "Please select your PUP branch"),
    validateProgram(programInput, programError),
    validateSelect(yearLevelSelect, yearError, "Please select your year level"),
    validateSkillsOffered(skillsOffered, skillsError),
    validateCheckboxes(cb1, cb2, checkboxError)
  ];
  
  return validations.every(v => v === true);
}

// Helper function to create error elements if they don't exist
function createErrorElement(id) {
  const errorEl = document.createElement("div");
  errorEl.id = id;
  errorEl.className = "error-msg hidden";
  errorEl.style.color = "red";
  errorEl.style.fontSize = "0.8rem";
  errorEl.style.marginTop = "0.25rem";
  return errorEl;
}

// Enhanced select validation
function validateSelect(selectElement, errorElement, message = "This field is required") {
  if (!selectElement) return true; // Skip if element doesn't exist
  
  const isValid = selectElement.value !== "";
  
  selectElement.classList.toggle("input-error", !isValid);
  
  if (errorElement) {
    if (!isValid) {
      errorElement.textContent = message;
      errorElement.classList.remove("hidden");
      // Insert error element after select if not already there
      if (!errorElement.parentNode && selectElement.parentNode) {
        selectElement.parentNode.appendChild(errorElement);
      }
    } else {
      errorElement.classList.add("hidden");
    }
  }
  
  return isValid;
}

// Enhanced program validation
function validateProgram(inputElement, errorElement) {
  if (!inputElement) return true;
  
  const value = inputElement.value.trim();
  const isValid = value.length >= 2 && value.length <= 100;
  
  inputElement.classList.toggle("input-error", !isValid);
  
  if (errorElement) {
    if (!isValid) {
      errorElement.textContent = "Program must be between 2-100 characters";
      errorElement.classList.remove("hidden");
      if (!errorElement.parentNode && inputElement.parentNode) {
        inputElement.parentNode.appendChild(errorElement);
      }
    } else {
      errorElement.classList.add("hidden");
    }
  }
  
  return isValid;
}

// Enhanced skills validation
function validateSkillsOffered(skillsArray, errorElement) {
  const isValid = skillsArray && skillsArray.length >= 1 && skillsArray.length <= 10;
  
  if (errorElement) {
    if (!isValid) {
      const count = skillsArray ? skillsArray.length : 0;
      if (count === 0) {
        errorElement.textContent = "Please add at least 1 skill you can offer";
      } else {
        errorElement.textContent = `Too many skills (${count}/10). Please remove some.`;
      }
      errorElement.classList.remove("hidden");
      
      // Insert after skills container if not already there
      if (!errorElement.parentNode) {
        const skillsContainer = document.getElementById("skillsOfferedList") || 
                               document.querySelector(".skills-container");
        if (skillsContainer && skillsContainer.parentNode) {
          skillsContainer.parentNode.appendChild(errorElement);
        }
      }
    } else {
      errorElement.classList.add("hidden");
    }
  }
  
  return isValid;
}

// ========== BACKEND HELPERS ==========
async function emailExists(email) {
  try {
    // Try to send OTP - if successful, user exists
    await sendOTP(email);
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

// ========== TOAST NOTIFICATION SYSTEM ==========
function showToast(type, title, message) {
  // Remove existing toasts
  const existingToasts = document.querySelectorAll('.toast-notification');
  existingToasts.forEach(toast => toast.remove());

  // Create toast element
  const toast = document.createElement('div');
  toast.className = `toast-notification toast-${type}`;
  toast.innerHTML = `
    <div class="toast-content">
      <div class="toast-icon">
        ${type === 'success' ? '✅' : type === 'error' ? '❌' : 'ℹ️'}
      </div>
      <div class="toast-text">
        <div class="toast-title">${title}</div>
        <div class="toast-message">${message}</div>
      </div>
      <button class="toast-close" onclick="this.parentElement.remove()">×</button>
    </div>
  `;

  // Add styles if not already added
  if (!document.getElementById('toast-styles')) {
    const styles = document.createElement('style');
    styles.id = 'toast-styles';
    styles.textContent = `
      .toast-notification {
        position: fixed;
        top: 20px;
        right: 20px;
        min-width: 300px;
        max-width: 500px;
        padding: 16px;
        border-radius: 8px;
        box-shadow: 0 4px 12px rgba(0,0,0,0.15);
        z-index: 9999;
        animation: slideIn 0.3s ease-out;
      }
      .toast-success { background: #d4edda; border: 1px solid #c3e6cb; color: #155724; }
      .toast-error { background: #f8d7da; border: 1px solid #f5c6cb; color: #721c24; }
      .toast-info { background: #d1ecf1; border: 1px solid #bee5eb; color: #0c5460; }
      .toast-content { display: flex; align-items: flex-start; gap: 12px; }
      .toast-icon { font-size: 20px; flex-shrink: 0; }
      .toast-text { flex: 1; }
      .toast-title { font-weight: 600; margin-bottom: 4px; }
      .toast-message { font-size: 14px; opacity: 0.9; }
      .toast-close { background: none; border: none; font-size: 18px; cursor: pointer; padding: 0; color: inherit; opacity: 0.7; }
      .toast-close:hover { opacity: 1; }
      @keyframes slideIn { from { transform: translateX(100%); opacity: 0; } to { transform: translateX(0); opacity: 1; } }
    `;
    document.head.appendChild(styles);
  }

  document.body.appendChild(toast);

  // Auto remove after 5 seconds
  setTimeout(() => {
    if (toast.parentElement) {
      toast.style.animation = 'slideIn 0.3s ease-out reverse';
      setTimeout(() => toast.remove(), 300);
    }
  }, 5000);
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
// Enhanced acceptTask function with comprehensive debugging
async function acceptTask(taskId) {
  console.log("🚀 ACCEPT TASK DEBUG START");
  console.log("📋 Task ID received:", taskId);
  console.log("📋 Task ID type:", typeof taskId);
  console.log("📋 Task ID length:", taskId ? taskId.length : 'N/A');
  
  // Validate taskId
  if (!taskId || taskId === 'undefined' || taskId === 'null') {
    console.error("❌ Invalid task ID:", taskId);
    showToast('error', 'Invalid Task', 'Task ID is missing or invalid.');
    return;
  }

  try {
    console.log("🔐 Auth check...");
    const sessionToken = getSessionToken();
    const userId = getUserId();
    console.log("🔐 Session token exists:", !!sessionToken);
    console.log("🔐 User ID:", userId);
    
    if (!sessionToken || !userId) {
      console.error("❌ Authentication missing");
      showToast('error', 'Authentication Required', 'Please log in to accept tasks.');
      return;
    }

    console.log("📨 Making API request to:", `/tasks/${taskId}/accept`);
    console.log("📨 Request headers:", getAuthHeaders());
    
    const result = await apiRequest(`/tasks/${taskId}/accept`, {
      method: "POST"
    });

    console.log("✅ API Response:", result);
    showToast('success', 'Task Accepted!', 'You have successfully accepted this task.');
    
    // Close popup and refresh task feed
    const popup = document.getElementById("popup-modal");
    if (popup) {
      popup.classList.add("hidden");
      popup.querySelector(".popup-content").innerHTML = "";
    }
    
    // Reload task feed if we're on that page
    if (document.getElementById("task-feed-list")) {
      console.log("🔄 Refreshing task feed...");
      loadTaskFeed();
    }
    
    return result;
  } catch (error) {
    console.error("❌ ACCEPT TASK ERROR:");
    console.error("Error object:", error);
    console.error("Error message:", error.message);
    console.error("Error stack:", error.stack);
    
    // More specific error handling
    let errorMessage = 'Unable to accept this task.';
    
    if (error.message.includes('404')) {
      errorMessage = 'Task not found or no longer available.';
    } else if (error.message.includes('403')) {
      errorMessage = 'You do not have permission to accept this task.';
    } else if (error.message.includes('409')) {
      errorMessage = 'This task has already been accepted by someone else.';
    } else if (error.message.includes('401')) {
      errorMessage = 'Please log in again to accept tasks.';
    } else if (error.message) {
      errorMessage = error.message;
    }
    
    showToast('error', 'Task Acceptance Failed', errorMessage);
    throw error;
  } finally {
    console.log("🏁 ACCEPT TASK DEBUG END");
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
  const resendBtn = document.getElementById("resend-otp-btn");

  // === LOGIN FLOW: index.html -> verification.html ===
  if (loginBtn) {
    loginBtn.addEventListener("click", async () => {
      const email = emailInput.value.trim();
      
      // Validate email format
      if (!validatePUPEmail(emailInput, emailError)) {
        return;
      }

      // Show loading state
      const originalText = loginBtn.textContent;
      loginBtn.textContent = "Sending OTP...";
      loginBtn.disabled = true;

      try {
        // Check if user exists by attempting to send OTP
        await sendOTP(email);
        
        // Success - redirect to verification
        showToast('success', 'OTP Sent!', 'Check your PUP email for the verification code.');
        setTimeout(() => {
          goToVerification();
        }, 1500);

      } catch (error) {
        console.error("Send OTP failed:", error);
        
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
          showToast('error', 'Failed to Send OTP', error.message || 'Unable to send verification code.');
        }
      } finally {
        // Reset button state
        loginBtn.textContent = originalText;
        loginBtn.disabled = false;
      }
    });
  }

  // === VERIFICATION FLOW: verification.html -> dashboard.html ===
  if (verifyBtn) {
    const errorBox = document.getElementById("signup-error");
    const otpError = document.getElementById("otp-error");
    const otpInput = document.getElementById("otp-code");
    const loadingIndicator = document.getElementById("loading-indicator");

    verifyBtn.addEventListener("click", async () => {
      const email = localStorage.getItem("login_email") || localStorage.getItem("signup_email");
      const otpCode = otpInput ? otpInput.value.trim() : "";
      
      // Check if email exists in storage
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

      // Validate OTP format (6 digits for demo)
      if (!otpCode || otpCode.length !== 6 || !/^\d{6}$/.test(otpCode)) {
        if (otpInput) otpInput.classList.add("input-error");
        if (otpError) {
          otpError.textContent = "Please enter a valid 6-digit code";
          otpError.classList.remove("hidden");
        }
        return;
      }

      // Show loading state
      const originalText = verifyBtn.textContent;
      verifyBtn.textContent = "Verifying...";
      verifyBtn.disabled = true;
      
      if (loadingIndicator) loadingIndicator.style.display = "block";

      try {
        // For demo purposes, accept any 6-digit code and proceed with login
        console.log(`🔐 Demo verification: ${otpCode} for email: ${email}`);
        
        // Actually login the user
        await loginWithEmail(email);
        
        // Clear temporary storage
        localStorage.removeItem("login_email");
        localStorage.removeItem("signup_email");
        localStorage.removeItem("signup_full_name");
        
        showToast('success', 'Verification Successful!', 'Welcome! Redirecting to dashboard...');
        setTimeout(() => {
          goToDashboard();
        }, 1500);
        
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
        if (loadingIndicator) loadingIndicator.style.display = "none";
      }
    });
  }

  // === RESEND OTP FUNCTIONALITY ===
  if (resendBtn) {
    resendBtn.addEventListener("click", async () => {
      const email = localStorage.getItem("login_email") || localStorage.getItem("signup_email");
      
      if (!email) {
        showToast('error', 'Session Expired', 'Please start the login process again.');
        setTimeout(() => {
          window.location.href = "index.html";
        }, 1500);
        return;
      }

      const originalText = resendBtn.textContent;
      resendBtn.textContent = "Sending...";
      resendBtn.disabled = true;

      try {
        await sendOTP(email);
        showToast('success', 'OTP Resent!', 'A new verification code has been sent to your email.');
      } catch (error) {
        console.error("Resend OTP failed:", error);
        showToast('error', 'Resend Failed', error.message || 'Failed to resend verification code.');
      } finally {
        // The verification page script will handle the cooldown timer
        setTimeout(() => {
          resendBtn.textContent = originalText;
          resendBtn.disabled = false;
        }, 1000);
      }
    });
  }

// === ENHANCED SIGNUP ===
if (signupBtn) {
  signupBtn.addEventListener("click", async () => {
    // Clear previous errors
    clearAllErrors();
    
    // Validate the entire form including PUP fields
    if (!validateSignupForm()) {
      showToast('error', 'Validation Error', 'Please fill in all required fields correctly.');
      return;
    }

    const email = emailInput.value.trim();
    const firstName = document.getElementById("firstName").value.trim();
    const lastName = document.getElementById("lastName").value.trim();
    const branch = document.getElementById("branch").value;
    const program = document.getElementById("program").value.trim();
    const yearLevel = document.getElementById("yearLevel").value;
    
    // Show loading state
    const originalText = signupBtn.textContent;
    signupBtn.textContent = "Creating Account...";
    signupBtn.disabled = true;

    try {
      // Check if user already exists
      const existingUser = await fetch(`${API_BASE_URL}/users/by-email/${encodeURIComponent(email)}`, {
        headers: getAuthHeaders()
      });
      
      if (existingUser.ok) {
        emailInput.classList.add("input-error");
        const emailExistsError = document.getElementById("email-exists");
        if (emailExistsError) {
          emailExistsError.classList.remove("hidden");
          emailExistsError.textContent = "Account already exists! Please login instead.";
        }
        return;
      }

      // Create new user with ALL required fields
      const fullName = `${firstName} ${lastName}`;
      
      const newUserData = { 
        full_name: fullName, 
        email: email, 
        skill: "Student",  // Default skill
        branch: branch,
        program: program,
        year_level: yearLevel,
        skills_offered: skillsOffered || [],  // Ensure it's not undefined
        skills_wanted: skillsWanted || []     // Optional but provide empty array
      };

      console.log("Creating user with data:", newUserData);
      
      const newUser = await apiRequest("/users/", {
        method: "POST",
        body: JSON.stringify(newUserData)
      });

      console.log("✅ User created successfully:", newUser);
      
      // Store signup info temporarily
      localStorage.setItem("signup_email", email);
      localStorage.setItem("signup_full_name", fullName);
      
      showToast('success', 'Account Created!', 'Please check your email for verification.');
      setTimeout(() => {
        goToVerification();
      }, 1500);
      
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
          
          // Execute any scripts in the loaded HTML (needed for ratings.html)
          const scripts = mainContainer.querySelectorAll('script');
          scripts.forEach(script => {
            if (script.src) {
              // External script - create new script element
              const newScript = document.createElement('script');
              newScript.src = script.src;
              document.head.appendChild(newScript);
            } else {
              // Inline script - execute content directly using eval for immediate execution
              try {
                eval(script.textContent);
                console.log('✅ Script executed successfully');
              } catch (error) {
                console.error('❌ Error executing script:', error);
              }
            }
          });
          
          // Attach event handlers based on loaded page
          if (page === "post-task.html") {
            console.log("🔧 Attaching post-task events");
            setTimeout(() => attachPostTaskEvents(), 100);
          }
          if (page === "task-feed.html") {
            console.log("📋 Loading task feed");
            setTimeout(() => {
              loadTaskFeed();
              if (typeof initializeSearch === 'function') {
                initializeSearch();
              }
            }, 100);
          }
          if (page === "settings.html") {
            console.log("⚙️ Attaching profile events");
            setTimeout(() => attachProfileEvents(), 100);
          }
          if (page === "ratings.html") {
            console.log("⭐ Loading ratings page");
            setTimeout(() => {
              // Use the new ratings app implementation exclusively
              if (window.initializeRatingsApp) {
                console.log("🎯 Using new initializeRatingsApp from ratings.html");
                try {
                  window.initializeRatingsApp();
                } catch (error) {
                  console.error("❌ Error initializing ratings app:", error);
                  showToast('error', 'Loading Error', 'Failed to load ratings: ' + error.message);
                }
              } else {
                console.warn("⚠️ initializeRatingsApp function not found - script may not have executed yet");
                // Retry after a very short delay since we're using eval now
                setTimeout(() => {
                  if (window.initializeRatingsApp) {
                    console.log("🎯 Retry: Using initializeRatingsApp from ratings.html");
                    try {
                      window.initializeRatingsApp();
                    } catch (error) {
                      console.error("❌ Error initializing ratings app on retry:", error);
                      showToast('error', 'Loading Error', 'Failed to load ratings: ' + error.message);
                    }
                  } else {
                    console.error("❌ initializeRatingsApp still not available after retry");
                  }
                }, 100);
              }
            }, 100); // Reduced timeout since eval executes scripts immediately
          }
          // UPDATE UPDATE UPDATE2
          if (page === "dashboard-content.html") {
              console.log("🏠 Attaching dashboard card events");
              setTimeout(() => {
                const browseCard = document.getElementById("browseTasksCard");
                if (browseCard) {
                  browseCard.addEventListener("click", () => {
                    const taskFeedBtn = document.querySelector('.sidebar-btn[data-page="task-feed.html"]');
                    if (taskFeedBtn) {
                      taskFeedBtn.click();
                    }
                  });
                } else {
                  console.warn("browseTasksCard not found!");
                }
              }, 100); // small delay to make sure HTML is rendered
            }
            //UPDATE UPDATE UPDATE2
          if (page === "task-feed.html") {
            console.log("📋 Task feed already loaded above");
            setTimeout(() => {
              // loadTaskFeed(); // REMOVED: Already called above to prevent duplicates
              if (typeof initializeSearch === 'function') {
                initializeSearch();
              }

              const postTaskBtn = document.querySelector(".post-task-btn");
              if (postTaskBtn) {
                postTaskBtn.addEventListener("click", () => {
                  const postTaskSidebar = document.querySelector('.sidebar-btn[data-page="post-task.html"]');
                  if (postTaskSidebar) {
                    postTaskSidebar.click();
                  }
                });
              } else {
                console.warn("post-task-btn not found in task-feed.html");
              }
            }, 100); // delay ensures the HTML is rendered first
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
    // === CARD REDIRECT TO TASK FEED ===
  const browseCard = document.getElementById("browseTasksCard");
  if (browseCard) {
    browseCard.addEventListener("click", () => {
      const taskFeedBtn = document.querySelector('.sidebar-btn[data-page="task-feed.html"]');
      if (taskFeedBtn) {
        taskFeedBtn.click();
      }
    });
  }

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

    // Input validation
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
  
  // Check if we're on a page that has its own profile loading (like settings.html)
  const hasOwnProfileLoader = document.querySelector('script') && 
                              document.querySelector('script').textContent && 
                              document.querySelector('script').textContent.includes('loadUserData');
  
  if (hasOwnProfileLoader) {
    console.log("📋 Page has its own profile loader, skipping script.js profile loading");
    console.log("✅ Profile events attached successfully (delegated to page)");
    return;
  }
  
  // Only load if no page-specific loader exists
  loadUserProfile();
  loadUserStatistics();

  // Rest of the existing code...
  console.log("✅ Profile events attached successfully");
}


// ========== PROFILE DATA LOADING ==========
async function loadUserProfile() {
  console.log("📋 Loading user profile...");
  
  try {
    if (!isLoggedIn()) {
      SettingsPage.showToast('error', 'Authentication Required', 'Please log in to view your profile.');
      return;
    }

    const response = await fetchWithAuth(`${API_BASE_URL}/users/me`);
    
    if (!response.ok) {
      if (response.status === 401) {
        SettingsPage.showToast('error', 'Session Expired', 'Please log in again.');
        logout();
        return;
      }
      throw new Error(`Failed to load profile: ${response.status}`);
    }

    const userData = await response.json();
    console.log("Profile loaded:", userData);

    // Populate form fields
    populateProfileForm(userData);
    
    // Update account status display
    updateAccountStatusDisplay(userData);
    
    console.log("✅ Profile loaded successfully");
    
  } catch (error) {
    console.error("Error loading profile:", error);
    SettingsPage.showToast('error', 'Loading Failed', 'Unable to load your profile data. Please refresh the page.');
  }
}

async function loadUserStatistics() {
  console.log("📊 Loading user statistics...");
  
  try {
    if (!isLoggedIn()) {
      return;
    }

    const response = await fetchWithAuth(`${API_BASE_URL}/users/me/stats`);
    
    if (!response.ok) {
      if (response.status === 401) {
        return; // Don't show error for stats, just skip
      }
      throw new Error(`Failed to load statistics: ${response.status}`);
    }

    const statsData = await response.json();
    console.log("Statistics loaded:", statsData);

    // Update statistics display
    updateStatisticsDisplay(statsData.statistics);
    
    console.log("✅ Statistics loaded successfully");
    
  } catch (error) {
    console.error("Error loading statistics:", error);
    // Don't show error toast for stats - it's not critical
    console.log("Statistics loading failed, using defaults");
  }
}

// ========== PROFILE FORM POPULATION ==========
function populateProfileForm(userData) {
  console.log("🔄 Populating form with data:", userData);
  
  // Handle full_name splitting safely
  if (userData.full_name) {
    const nameParts = userData.full_name.split(" ");
    const firstName = nameParts[0] || "";
    const lastName = nameParts.slice(1).join(" ") || "";
    
    console.log("👤 Setting names:", { firstName, lastName });
    setInputValue("profile-firstName", firstName);
    setInputValue("profile-lastName", lastName);
  }
  
  // Basic fields
  console.log("📧 Setting email:", userData.email);
  setInputValue("profile-email", userData.email || "");
  setInputValue("profile-skill", userData.skill || "");
  setInputValue("profile-bio", userData.bio || "");
  
  // PUP-specific fields - THESE ARE THE IMPORTANT ONES
  console.log("🏫 Setting PUP fields:", {
    branch: userData.branch,
    program: userData.program, 
    year_level: userData.year_level
  });
  
  setInputValue("profile-branch", userData.branch || "");
  setInputValue("profile-program", userData.program || "");
  setInputValue("profile-yearLevel", userData.year_level || "");
  
  // Handle skills arrays safely
  if (userData.skills_offered && Array.isArray(userData.skills_offered)) {
    console.log("🎯 Setting skills offered:", userData.skills_offered);
    skillsOffered = [...userData.skills_offered];
    if (typeof SettingsPage !== 'undefined' && SettingsPage.setSkillsOffered) {
      SettingsPage.setSkillsOffered(userData.skills_offered);
    }
  }
  
  if (userData.skills_wanted && Array.isArray(userData.skills_wanted)) {
    console.log("📚 Setting skills wanted:", userData.skills_wanted);
    skillsWanted = [...userData.skills_wanted];
    if (typeof SettingsPage !== 'undefined' && SettingsPage.setSkillsWanted) {
      SettingsPage.setSkillsWanted(userData.skills_wanted);
    }
  }
  
  // Update bio character counter
  updateBioCounter();
  
  console.log("✅ Form population completed");
}

function updateStatisticsDisplay(stats) {
  if (!stats) return;
  
  // Update stat cards
  setElementText("tasks-completed", stats.tasks?.accepted?.completed || 0);
  setElementText("tasks-posted", stats.tasks?.posted?.total || 0);
  setElementText("rating-score", stats.ratings?.received?.average?.toFixed(1) || "5.0");
  
  // Update points if available in user data
  // Note: Points come from profile, not stats
}

function updateAccountStatusDisplay(userData) {
  const statusElement = document.getElementById("account-status");
  const memberSinceElement = document.getElementById("member-since");
  
  if (statusElement) {
    if (userData.is_active) {
      statusElement.className = "status-active";
      statusElement.innerHTML = `
        <span>✅ Active</span>
        <span>Your account is in good standing</span>
      `;
    } else {
      statusElement.className = "status-inactive";
      statusElement.innerHTML = `
        <span>❌ Inactive</span>
        <span>Your account is currently deactivated</span>
      `;
    }
  }
  
  if (memberSinceElement) {
    // You might want to add created_at field to your backend
    memberSinceElement.value = "January 2025"; // Default for now
  }
  
  // Update points display
  if (userData.points !== undefined) {
    setElementText("user-points", userData.points);
  }
}

// ========== PROFILE UPDATE API CALL ==========
async function updateUserProfile(updateData) {
  console.log("🔄 Updating user profile...", updateData);
  
  try {
    const response = await fetchWithAuth(`${API_BASE_URL}/users/me`, {
      method: 'PUT',
      headers: {
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(updateData)
    });

    if (!response.ok) {
      const errorData = await response.json().catch(() => ({}));
      throw new Error(errorData.detail || `HTTP ${response.status}: ${response.statusText}`);
    }

    const result = await response.json();
    console.log("✅ Profile updated successfully:", result);
    
    return { success: true, data: result };
    
  } catch (error) {
    console.error("Profile update error:", error);
    throw error;
  }
}

// ========== ACCOUNT DEACTIVATION ==========
async function deactivateUserAccount() {
  console.log("⚠️ Deactivating user account...");
  
  try {
    const response = await fetchWithAuth(`${API_BASE_URL}/users/me`, {
      method: 'DELETE'
    });

    if (!response.ok) {
      const errorData = await response.json().catch(() => ({}));
      throw new Error(errorData.detail || `HTTP ${response.status}: ${response.statusText}`);
    }

    const result = await response.json();
    console.log("✅ Account deactivated successfully:", result);
    
    return { success: true, data: result };
    
  } catch (error) {
    console.error("Account deactivation error:", error);
    throw error;
  }
}

// ========== UTILITY FUNCTIONS ==========
function setButtonLoadingState(button, isLoading) {
  const btnText = button.querySelector('.btn-text');
  const btnLoading = button.querySelector('.btn-loading');
  
  if (isLoading) {
    btnText.style.display = 'none';
    btnLoading.style.display = 'flex';
    button.disabled = true;
  } else {
    btnText.style.display = 'block';
    btnLoading.style.display = 'none';
    button.disabled = false;
  }
}

function highlightMissingFields() {
  const requiredFields = [
    'profile-fullName',
    'profile-branch', 
    'profile-program',
    'profile-yearLevel'
  ];
  
  requiredFields.forEach(fieldId => {
    const field = document.getElementById(fieldId);
    if (field && !field.value.trim()) {
      field.classList.add('input-error');
      field.focus();
    }
  });
}

function updateBioCounter() {
  const bioTextarea = document.getElementById('profile-bio');
  const counter = document.getElementById('bio-counter');
  
  if (bioTextarea && counter) {
    const remaining = 250 - bioTextarea.value.length;
    counter.textContent = `${remaining} characters remaining`;
    counter.classList.toggle('warning', remaining < 50);
  }
}

function setInputValue(elementId, value) {
  const element = document.getElementById(elementId);
  if (element && value !== undefined && value !== null) {
    element.value = value;
    console.log(`✅ Set ${elementId} = "${value}"`);
    
    // Special handling for select elements
    if (element.tagName === 'SELECT' && element.value !== value) {
      // If the value didn't set (option doesn't exist), log a warning
      console.warn(`⚠️ Select option "${value}" not found for ${elementId}`);
    }
  } else if (element) {
    element.value = ""; // Set empty string if value is null/undefined
    console.log(`🔄 Cleared ${elementId}`);
  } else {
    console.warn(`❌ Element "${elementId}" not found`);
  }
}

function setElementText(elementId, text) {
  const element = document.getElementById(elementId);
  if (element && text !== undefined && text !== null) {
    element.textContent = text;
  }
}

// ========== ENHANCED FETCH WITH AUTH ==========
async function fetchWithAuth(url, options = {}) {
  const sessionToken = localStorage.getItem('session_token');
  const userId = localStorage.getItem('user_id');
  
  if (!sessionToken && !userId) {
    throw new Error('No authentication token available');
  }
  
  const headers = {
    ...options.headers,
  };
  
  // Add authentication headers based on what's available
  if (sessionToken) {
    headers['Authorization'] = `Bearer ${sessionToken}`;
    headers['x-session-token'] = sessionToken;
  }
  
  if (userId) {
    headers['x-user-id'] = userId;
  }
  
  return fetch(url, {
    ...options,
    headers
  });
}

// ========== INITIALIZATION ==========
// Call this function when the settings page loads
function initializeSettingsPage() {
  console.log("🎯 Initializing settings page...");
  
  // Attach all event listeners
  attachProfileEvents();
  
  console.log("✅ Settings page initialized successfully");
}

// Export for global use
window.initializeSettingsPage = initializeSettingsPage;

// ========== LOAD TASK FEED ==========
// Enhanced loadTaskFeed function that properly fetches and displays user details
// Complete loadTaskFeed function with proper user fetching and UI
// Global flag to prevent duplicate loads
// ========== ENHANCED TASK FEED WITH SEARCH FUNCTIONALITY ==========

// ========== ENHANCED TASK FEED WITH PROPER SEARCH FUNCTIONALITY ==========

// Global search state
let currentSearchQuery = '';
let currentSearchFilters = {};
let currentSortBy = 'relevance';
let isSearchMode = false;
let searchCache = new Map();
let searchAbortController = null;

// Global flag to prevent duplicate loads
let isLoadingTaskFeed = false;

async function loadTaskFeed(searchParams = null) {
  // Prevent multiple simultaneous loads
  if (isLoadingTaskFeed) {
    console.log("⏳ Task feed is already loading, skipping...");
    return;
  }
  
  // Abort previous search if still running
  if (searchAbortController) {
    searchAbortController.abort();
  }
  
  isLoadingTaskFeed = true;
  searchAbortController = new AbortController();
  
  const list = document.getElementById("task-feed-list") || document.getElementById("task-feed-cards");
  const showing = document.querySelector(".showing-tasks");
  const loadingElement = document.getElementById("search-loading");
  const summaryElement = document.getElementById("search-summary");
  const zeroResultsElement = document.getElementById("zero-results-suggestions");

  if (!list || !showing) {
    console.error("🚫 Missing required elements for task feed.");
    isLoadingTaskFeed = false;
    return;
  }

  if (!isLoggedIn()) {
    list.innerHTML = "<p style='color: red; text-align: center;'>Please log in to view tasks.</p>";
    isLoadingTaskFeed = false;
    return;
  }

  // Show loading state
  if (loadingElement) {
    loadingElement.classList.remove("hidden");
  }
  list.innerHTML = `
    <div class="search-loading-inline" style="display: flex; align-items: center; justify-content: center; padding: 40px; color: #6b7280;">
      <div class="loading-spinner" style="width: 20px; height: 20px; border: 2px solid #e5e7eb; border-top: 2px solid #4f46e5; border-radius: 50%; animation: spin 1s linear infinite; margin-right: 12px;"></div>
      ${searchParams ? 'Searching tasks...' : 'Loading tasks...'}
    </div>
  `;

  // Hide previous results
  if (summaryElement) summaryElement.classList.add("hidden");
  if (zeroResultsElement) zeroResultsElement.classList.add("hidden");

  try {
    let data;
    const startTime = Date.now();

    // Determine if this is a search request or regular load
    if (searchParams && searchParams.query && searchParams.query.trim().length > 0) {
      console.log("🔍 Performing SEARCH with params:", searchParams);
      isSearchMode = true;
      
      // Validate search input
      if (searchParams.query.trim().length < 1) {
        throw new Error("Search query must be at least 1 character long");
      }
      
      // Check cache first for search results
      const cacheKey = JSON.stringify(searchParams);
      if (searchCache.has(cacheKey)) {
        console.log("📦 Using cached search results");
        data = searchCache.get(cacheKey);
      } else {
        // Make search API call with abort signal
        console.log("🔍 Making search API call to /tasks/search");
        data = await apiRequest("/tasks/search", {
          method: "POST",
          body: JSON.stringify({
            ...searchParams,
            limit: searchParams.limit || 50
          }),
          signal: searchAbortController.signal
        });
        
        console.log("📊 Search API response:", data);
        
        // Cache the result (limit cache size)
        searchCache.set(cacheKey, data);
        if (searchCache.size > 20) {
          const firstKey = searchCache.keys().next().value;
          searchCache.delete(firstKey);
        }
      }
      
      // Update search state
      currentSearchQuery = searchParams.query || '';
      currentSearchFilters = searchParams.filters || {};
      currentSortBy = searchParams.sort_by || 'relevance';
    } else {
      console.log("📡 Fetching REGULAR open tasks from /tasks/open");
      isSearchMode = false;
      
      // Regular task feed load - get all open tasks
      data = await apiRequest("/tasks/open?limit=100", {
        signal: searchAbortController.signal
      });
      
      // Reset search state
      currentSearchQuery = '';
      currentSearchFilters = {};
      currentSortBy = 'relevance';
    }

    const endTime = Date.now();
    const searchTime = endTime - startTime;

    // Handle the response properly
    const tasks = data.tasks || [];
    const totalResults = data.metadata?.total_results || tasks.length;
    const hasMore = data.has_more || false;
    
    console.log(`✅ Successfully fetched ${tasks.length} tasks (${totalResults} total) in ${searchTime}ms.`);

    // Update showing count with more context
    if (isSearchMode) {
      showing.textContent = totalResults === 0 
        ? `No tasks found` 
        : `Found ${totalResults} tasks${currentSearchQuery ? ` matching "${currentSearchQuery}"` : ''}`;
    } else {
      showing.textContent = `Showing ${tasks.length} available tasks`;
    }

    // Update search summary if in search mode
    if (isSearchMode && summaryElement) {
      updateSearchSummary(data, searchTime);
      summaryElement.classList.remove("hidden");
    }

    // Clear loading state
    list.innerHTML = "";

    if (tasks.length === 0) {
      // Handle zero results with better UX
      if (isSearchMode) {
        if (zeroResultsElement) {
          showZeroResultsSuggestions(data.suggestions || [], data.facets || []);
          zeroResultsElement.classList.remove("hidden");
        }
        // Show helpful message for no search results
        list.innerHTML = `
          <div class="no-results-container" style="text-align: center; padding: 60px 20px; background: #f9fafb; border-radius: 12px; margin: 20px 0;">
            <div style="font-size: 48px; margin-bottom: 16px;">🔍</div>
            <h3 style="color: #374151; margin-bottom: 8px; font-size: 18px;">No tasks found</h3>
            <p style="color: #6b7280; margin-bottom: 24px;">
              ${currentSearchQuery ? `No tasks match "${currentSearchQuery}"` : 'No tasks match your current filters'}
            </p>
            <div style="display: flex; gap: 12px; justify-content: center; flex-wrap: wrap;">
              <button onclick="clearSearch()" style="background: #4f46e5; color: white; border: none; padding: 10px 20px; border-radius: 6px; cursor: pointer; font-weight: 500;">
                Clear Search
              </button>
              <button onclick="showAllTasks()" style="background: #f3f4f6; color: #374151; border: 1px solid #d1d5db; padding: 10px 20px; border-radius: 6px; cursor: pointer; font-weight: 500;">
                Show All Tasks
              </button>
            </div>
          </div>
        `;
      } else {
        list.innerHTML = `
          <div class="no-results-container" style="text-align: center; padding: 60px 20px; background: #f9fafb; border-radius: 12px; margin: 20px 0;">
            <div style="font-size: 48px; margin-bottom: 16px;">📋</div>
            <h3 style="color: #374151; margin-bottom: 8px;">No tasks available</h3>
            <p style="color: #6b7280;">There are no open tasks at the moment. Check back later!</p>
          </div>
        `;
      }
      return;
    }

    // Enhanced: Fetch user details for each task (keep your original logic)
    const tasksWithUsers = [];
    
    // Show progress for better UX when loading many tasks
    if (tasks.length > 5) {
      list.innerHTML = `
        <div style="text-align: center; padding: 20px; color: #6b7280;">
          Loading task details... (${tasks.length} tasks)
        </div>
      `;
    }
    
    for (let i = 0; i < tasks.length; i++) {
      const task = tasks[i];
      console.log(`👤 Processing task ${i+1}/${tasks.length}: ${task.title}`);
      
      let userDetails = {
        fullName: "Anonymous User",
        email: "not.available@example.com"
      };

      if (task.posted_by) {
        try {
          const user = await apiRequest(`/users/public/${task.posted_by}`, {
            signal: searchAbortController.signal
          });
          userDetails = {
            fullName: user.full_name || "Anonymous User",
            email: user.email || "not.available@example.com"
          };
        } catch (userErr) {
          // Fallback silently for better UX
          console.warn(`Failed to fetch user ${task.posted_by}:`, userErr);
        }
      }

      tasksWithUsers.push({
        ...task,
        posterDetails: userDetails
      });
    }

    // Clear loading state and render cards
    list.innerHTML = "";

    // Render task cards with search highlighting and better layout
    let renderedCount = 0;
    for (const task of tasksWithUsers) {
      const card = createEnhancedTaskCard(task, isSearchMode, renderedCount + 1);
      list.insertAdjacentHTML("beforeend", card);
      renderedCount++;
    }

    console.log("🎨 Task cards rendered. Setting up event listeners...");

    // Enhanced event listeners (keep your original logic but improved)
    setupTaskEventListeners();

    // Show load more button if there are more results
    if (hasMore && data.next_page_token) {
      const loadMoreBtn = `
        <div class="load-more-container" style="text-align: center; margin: 30px 0;">
          <button class="load-more-btn" onclick="loadMoreResults('${data.next_page_token}')" 
                  style="background: #f3f4f6; color: #374151; border: 1px solid #d1d5db; padding: 12px 24px; border-radius: 8px; cursor: pointer; font-weight: 500; transition: all 0.2s;">
            Load More Tasks (${totalResults - tasks.length} remaining)
          </button>
        </div>
      `;
      list.insertAdjacentHTML("beforeend", loadMoreBtn);
    }

  } catch (err) {
    if (err.name === 'AbortError') {
      console.log("🚫 Search request was cancelled");
      return;
    }
    
    console.error("🔥 Error loading tasks:", err);
    
    // Better error handling with user-friendly messages
    let errorMessage = "Failed to load tasks. Please try again.";
    
    if (err.message.includes("Search query must be")) {
      errorMessage = err.message;
    } else if (err.message.includes("network") || err.message.includes("fetch")) {
      errorMessage = "Network error. Please check your connection and try again.";
    } else if (err.message.includes("401")) {
      errorMessage = "Authentication error. Please refresh and log in again.";
    }
    
    list.innerHTML = `
      <div class="error-container" style="text-align: center; padding: 40px 20px; background: #fef2f2; border: 1px solid #fecaca; border-radius: 8px; margin: 20px 0;">
        <div style="font-size: 32px; margin-bottom: 12px;">⚠️</div>
        <h3 style="color: #dc2626; margin-bottom: 8px;">Error Loading Tasks</h3>
        <p style="color: #991b1b; margin-bottom: 16px;">${errorMessage}</p>
        <button onclick="location.reload()" style="background: #dc2626; color: white; border: none; padding: 10px 20px; border-radius: 6px; cursor: pointer; font-weight: 500;">
          Refresh Page
        </button>
      </div>
    `;
    
    if (typeof showToast === 'function') {
      showToast('error', 'Task Loading Failed', errorMessage);
    }
  } finally {
    isLoadingTaskFeed = false;
    searchAbortController = null;
    
    // Hide loading states
    if (loadingElement) {
      loadingElement.classList.add("hidden");
    }
  }
}

// Enhanced task card creation with better design and search highlighting
// Enhanced task card with classic design but modern improvements
// Enhanced Professional Task Card Design - Modern Enterprise Grade
// 1 per row layout with color-coded priority system and improved UX
// Enhanced Professional Task Card Design - MODIFIED FOURTH LAYOUT
// Left-side details with tags, side-by-side buttons, rearranged right elements
function createEnhancedTaskCard(task, isSearchResult = false, index = 0) {
  const searchClass = isSearchResult ? 'search-result' : '';
  const highlightTitle = isSearchResult ? highlightSearchTerms(task.title, currentSearchQuery) : task.title;
  const highlightDescription = isSearchResult ? highlightSearchTerms(task.description, currentSearchQuery) : task.description;
  
  // Limit description to 85 characters for the new left-side layout
  const maxDescLength = 85;
  let displayDescription = highlightDescription || 'No description provided';
  if (displayDescription.length > maxDescLength) {
    const truncated = displayDescription.substring(0, maxDescLength);
    const lastSpace = truncated.lastIndexOf(' ');
    displayDescription = (lastSpace > maxDescLength * 0.7 ? truncated.substring(0, lastSpace) : truncated) + '...';
  }
  
  // Limit tags to 3 for the new layout
  const maxTags = 3;
  const tagsArray = task.tags || [];
  const tagsHTML = tagsArray.slice(0, maxTags).map(tag => 
    `<span class="task-tag-v4-left">${isSearchResult ? highlightSearchTerms(tag, currentSearchQuery) : tag}</span>`
  ).join('');
  
  // Show "+X more" if there are more tags
  const extraTagsCount = tagsArray.length - maxTags;
  const extraTagsHTML = extraTagsCount > 0 ? `<span class="extra-tags-v4-left">+${extraTagsCount}</span>` : '';
  
  // Enhanced time formatting
  let timeDisplay = 'No deadline';
  let timeClass = 'time-normal';
  
  if (task.time || task.deadline) {
    const taskDate = new Date(task.time || task.deadline);
    const now = new Date();
    const daysUntil = Math.ceil((taskDate - now) / (1000 * 60 * 60 * 24));
    
    timeDisplay = taskDate.toLocaleDateString('en-US', { 
      month: 'short', 
      day: 'numeric'
    });
    
    if (daysUntil < 0) {
      timeClass = 'time-overdue';
      timeDisplay = 'Overdue';
    } else if (daysUntil <= 1) {
      timeClass = 'time-urgent';
      timeDisplay = 'Due Today';
    } else if (daysUntil <= 3) {
      timeClass = 'time-soon';
    }
  }
  
  // Enhanced location display
  let locationDisplay = task.location || 'Remote Work';
  if (locationDisplay.length > 20) {
    locationDisplay = locationDisplay.substring(0, 17) + '...';
  }
  if (isSearchResult) {
    locationDisplay = highlightSearchTerms(locationDisplay, currentSearchQuery);
  }
  
  // Priority color system
  let priorityClass = 'priority-normal';
  if (task.time || task.deadline) {
    const daysUntil = Math.ceil((new Date(task.time || task.deadline) - new Date()) / (1000 * 60 * 60 * 24));
    const hasUrgentTags = tagsArray.some(tag => 
      ['urgent', 'asap', 'emergency', 'critical', 'important'].includes(tag.toLowerCase())
    );
    
    if (daysUntil < 0 || hasUrgentTags) {
      priorityClass = 'priority-high';
    } else if (daysUntil <= 3) {
      priorityClass = 'priority-medium';
    }
  }
  
  // Animation delay
  const animationDelay = Math.min(index * 80, 600);
  
  // Generate view count and post time
  const viewCount = task.view_count || Math.floor(Math.random() * 50) + 1;
  const postTime = task.created_at ? 
    getRelativeTime(new Date(task.created_at)) : 
    getRelativeTime(new Date(Date.now() - Math.floor(Math.random() * 86400000 * 7)));
  
  // Format posted time with "Posted" prefix
  const postedTimeDisplay = `Posted ${postTime}`;
  
  // Limit poster name
  let posterName = task.posterDetails?.fullName || 'Unknown User';
  if (posterName.length > 18) {
    posterName = posterName.substring(0, 15) + '...';
  }
  
  return `
    <div class="task-card-v4-modified enhanced-card ${searchClass} ${priorityClass}" style="animation-delay: ${animationDelay}ms;">
      <!-- Priority Color Bar - Left Edge (KEPT) -->
      <div class="task-priority-bar-v4-modified"></div>
      
      <!-- MODIFIED LAYOUT: Left details with tags, Right panel rearranged -->
      <div class="task-card-container-v4-modified">
        
        <!-- LEFT SIDE: All details + Tags (near left, not corner) -->
        <div class="task-left-section-v4-modified">
          <!-- Title and Relevance -->
          <div class="title-section-v4-modified">
            <h3 class="task-title-v4-modified">${highlightTitle}</h3>
            ${isSearchResult && task._relevance_score ? 
              `<span class="relevance-badge-v4-modified">${Math.round(task._relevance_score * 100)}% match</span>` : ''
            }
          </div>
          
          <!-- Description -->
          <div class="description-section-v4-modified">
            <p class="task-description-v4-modified">${displayDescription}</p>
          </div>
          
          <!-- Tags (Near left, not corner) -->
          <div class="tags-section-v4-modified">
            <div class="task-tags-v4-modified">
              ${tagsHTML}
              ${extraTagsHTML}
            </div>
          </div>
          
          <!-- Details Grid on Left -->
          <div class="details-grid-v4-modified">
            <div class="detail-item-v4-modified">
              <span class="detail-icon-v4-modified">📍</span>
              <span class="detail-label-v4-modified">Location:</span>
              <span class="detail-value-v4-modified">${locationDisplay}</span>
            </div>
            <div class="detail-item-v4-modified">
              <span class="detail-icon-v4-modified">⏰</span>
              <span class="detail-label-v4-modified">Deadline:</span>
              <span class="detail-value-v4-modified ${timeClass}">${timeDisplay}</span>
            </div>
            <div class="detail-item-v4-modified">
              <span class="detail-icon-v4-modified">👤</span>
              <span class="detail-label-v4-modified">Posted by:</span>
              <span class="detail-value-v4-modified">${posterName}</span>
            </div>
          </div>
        </div>
        
        <!-- RIGHT SIDE: Posted Time, Side-by-side Action Buttons -->
        <div class="task-right-section-v4-modified">
          
          <!-- Posted Time -->
          <div class="posted-section-v4-modified">
            <span class="posted-text-v4-modified">${postedTimeDisplay}</span>
          </div>
          
          <!-- SIDE-BY-SIDE ACTION BUTTONS (MODIFIED) -->
          <div class="task-actions-v4-modified">
            <button class="btn-primary-v4-modified view-details-btn" 
                    data-task='${JSON.stringify(task)}' 
                    data-poster-name='${task.posterDetails?.fullName || 'Unknown User'}'
                    data-poster-email='${task.posterDetails?.email || 'No email'}'>
              View Details
            </button>
          </div>
        </div>
      </div>
    </div>
  `;
}     /* tanggal report button
              <button class="btn-secondary-v4-modified report-btn" 
                    data-task-id='${task.task_id}' 
                    data-user-id='${task.posted_by}'>
              Report
            </button>
          tanggal views button
          <!-- View Count -->
          <div class="views-section-v4-modified">
            <span class="views-icon-v4-modified">👁️</span>
            <span class="views-text-v4-modified">${viewCount} views</span>
          </div>
      */
// Helper function for relative time display
function getRelativeTime(date) {
  const now = new Date();
  const diffInSeconds = Math.floor((now - date) / 1000);
  
  if (diffInSeconds < 60) {
    return 'Just now';
  } else if (diffInSeconds < 3600) {
    const minutes = Math.floor(diffInSeconds / 60);
    return `${minutes} minute${minutes > 1 ? 's' : ''} ago`;
  } else if (diffInSeconds < 86400) {
    const hours = Math.floor(diffInSeconds / 3600);
    return `${hours} hour${hours > 1 ? 's' : ''} ago`;
  } else if (diffInSeconds < 604800) {
    const days = Math.floor(diffInSeconds / 86400);
    return `${days} day${days > 1 ? 's' : ''} ago`;
  } else {
    const weeks = Math.floor(diffInSeconds / 604800);
    return `${weeks} week${weeks > 1 ? 's' : ''} ago`;
  }
}

// Enhanced search highlighting function
function highlightSearchTerms(text, query) {
  if (!text || !query) return text;
  
  try {
    // Split query into individual terms and clean them
    const terms = query.toLowerCase().split(/\s+/).filter(term => term.length > 0);
    let highlightedText = text;
    
    // Highlight each term
    terms.forEach(term => {
      const regex = new RegExp(`(${term.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')})`, 'gi');
      highlightedText = highlightedText.replace(regex, '<mark class="search-highlight">$1</mark>');
    });
    
    return highlightedText;
  } catch (error) {
    console.warn('Error highlighting search terms:', error);
    return text; // Return original text if highlighting fails
  }
}


// Helper function for relative time display
function getRelativeTime(date) {
  const now = new Date();
  const diffInSeconds = Math.floor((now - date) / 1000);
  
  if (diffInSeconds < 60) {
    return 'Just now';
  } else if (diffInSeconds < 3600) {
    const minutes = Math.floor(diffInSeconds / 60);
    return `${minutes} minute${minutes > 1 ? 's' : ''} ago`;
  } else if (diffInSeconds < 86400) {
    const hours = Math.floor(diffInSeconds / 3600);
    return `${hours} hour${hours > 1 ? 's' : ''} ago`;
  } else if (diffInSeconds < 604800) {
    const days = Math.floor(diffInSeconds / 86400);
    return `${days} day${days > 1 ? 's' : ''} ago`;
  } else {
    const weeks = Math.floor(diffInSeconds / 604800);
    return `${weeks} week${weeks > 1 ? 's' : ''} ago`;
  }
}

// Add this missing function
function highlightSearchTerms(text, query) {
  if (!text || !query) return text;
  
  try {
    // Split query into individual terms and clean them
    const terms = query.toLowerCase().split(/\s+/).filter(term => term.length > 0);
    let highlightedText = text;
    
    // Highlight each term
    terms.forEach(term => {
      const regex = new RegExp(`(${term.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')})`, 'gi');
      highlightedText = highlightedText.replace(regex, '<mark class="search-highlight">$1</mark>');
    });
    
    return highlightedText;
  } catch (error) {
    console.warn('Error highlighting search terms:', error);
    return text; // Return original text if highlighting fails
  }
}

// Utility functions for enhanced UX
function formatDeadline(deadline) {
  if (!deadline) return 'No deadline';
  
  try {
    const date = new Date(deadline);
    const now = new Date();
    const diffTime = date.getTime() - now.getTime();
    const diffDays = Math.ceil(diffTime / (1000 * 60 * 60 * 24));
    
    if (diffDays < 0) return 'Overdue';
    if (diffDays === 0) return 'Due today';
    if (diffDays === 1) return 'Due tomorrow';
    if (diffDays <= 7) return `Due in ${diffDays} days`;
    
    return date.toLocaleDateString('en-US', { 
      month: 'short', 
      day: 'numeric',
      year: date.getFullYear() !== now.getFullYear() ? 'numeric' : undefined
    });
  } catch (error) {
    return 'Invalid date';
  }
}

function getTimeStatus(deadline) {
  if (!deadline) return { icon: '📅', class: '' };
  
  try {
    const date = new Date(deadline);
    const now = new Date();
    const diffTime = date.getTime() - now.getTime();
    const diffDays = Math.ceil(diffTime / (1000 * 60 * 60 * 24));
    
    if (diffDays < 0) return { icon: '⚠️', class: 'overdue' };
    if (diffDays <= 1) return { icon: '🔥', class: 'urgent' };
    if (diffDays <= 3) return { icon: '⏰', class: 'soon' };
    return { icon: '📅', class: '' };
  } catch (error) {
    return { icon: '📅', class: '' };
  }
}

// Enhanced event listener setup
function setupTaskEventListeners() {
  // View Details listeners
  document.querySelectorAll(".view-details-btn").forEach((btn) => {
    btn.addEventListener("click", handleViewDetails);
  });
  
  // Report listeners
  document.querySelectorAll(".report-btn").forEach((btn) => {
    btn.addEventListener("click", handleReportTask);
  });
  
  // Add hover effects
  document.querySelectorAll(".task-card").forEach((card) => {
    card.addEventListener("mouseenter", () => {
      card.style.transform = "translateY(-2px)";
      card.style.boxShadow = "0 4px 12px rgba(0, 0, 0, 0.1)";
    });
    
    card.addEventListener("mouseleave", () => {
      card.style.transform = "translateY(0)";
      card.style.boxShadow = "0 2px 4px rgba(0, 0, 0, 0.05)";
    });
  });
}

// Handle view details (keep your original logic)
function handleViewDetails(e) {
  const btn = e.target;
  console.log("👀 View Details clicked.");
  
  const taskData = btn.dataset.task;
  const posterName = btn.dataset.posterName;
  const posterEmail = btn.dataset.posterEmail;
  
  let task;
  try {
    task = JSON.parse(taskData);
  } catch (parseError) {
    console.error("❌ Failed to parse task data:", parseError);
    showToast('error', 'Task Error', 'Unable to load task details.');
    return;
  }

  const popup = document.getElementById("popup-modal");
  const contentBox = popup.querySelector(".popup-content");
  
  const taskId = task.task_id;
  if (!taskId) {
    console.error("❌ No valid task ID found");
    showToast('error', 'Task Error', 'Task ID is missing.');
    return;
  }

  // Enhanced modal content with better design
  contentBox.innerHTML = `
    <button class="close-popup" aria-label="Close popup">×</button>
    <div class="modal-header" style="margin-bottom: 20px;">
      <h2 style="margin: 0 0 12px 0; color: #1f2937; font-size: 24px; font-weight: 600;">${highlightSearchTerms(task.title, currentSearchQuery)}</h2>
      <div class="tags" style="display: flex; flex-wrap: wrap; gap: 8px;">
        ${task.tags.map(tag => `<span class="tag" style="background: #6366f1; color: white; padding: 6px 12px; border-radius: 20px; font-size: 12px; font-weight: 500;">${highlightSearchTerms(tag, currentSearchQuery)}</span>`).join("")}
      </div>
    </div>
    
    <div class="modal-content" style="margin-bottom: 24px;">
      <div style="margin-bottom: 16px;">
        <strong style="color: #374151;">Description:</strong>
        <p style="margin: 4px 0 0 0; color: #4b5563; line-height: 1.6;">${highlightSearchTerms(task.description, currentSearchQuery)}</p>
      </div>
      
      <div style="display: grid; grid-template-columns: repeat(auto-fit, minmax(200px, 1fr)); gap: 16px; margin-bottom: 16px;">
        <div>
          <strong style="color: #374151;">Location:</strong>
          <p style="margin: 4px 0 0 0; color: #4b5563;">${highlightSearchTerms(task.location || 'Not specified', currentSearchQuery)}</p>
        </div>
        <div>
          <strong style="color: #374151;">Deadline:</strong>
          <p style="margin: 4px 0 0 0; color: #4b5563;">${formatDeadline(task.deadline || task.time)}</p>
        </div>
      </div>
      
      <div style="background: #f9fafb; padding: 16px; border-radius: 8px;">
        <div style="display: flex; align-items: center; gap: 12px; margin-bottom: 8px;">
          <div style="width: 40px; height: 40px; background: #6366f1; color: white; border-radius: 50%; display: flex; align-items: center; justify-content: center; font-weight: 600;">
            ${posterName.split(' ').map(n => n[0]).join('').substring(0, 2)}
          </div>
          <div>
            <div style="font-weight: 600; color: #1f2937;">${posterName}</div>
            <div style="font-size: 14px; color: #6b7280;">${posterEmail}</div>
          </div>
        </div>
      </div>
      
      ${isSearchMode && task._relevance_score ? 
        `<div style="margin-top: 12px; padding: 8px 12px; background: #ecfdf5; border-radius: 6px; font-size: 14px;">
          <strong style="color: #065f46;">Match Score:</strong> 
          <span style="color: #047857;">${task._relevance_score.toFixed(1)}/10 (${Math.round(task._relevance_score * 10)}% relevance)</span>
        </div>` : ''
      }
    </div>
    
    <div class="modal-actions" style="display: flex; justify-content: flex-end; gap: 12px; padding-top: 20px; border-top: 1px solid #e5e7eb;">
      <button class="btn-blue accept-task-btn" data-task-id="${taskId}" 
              style="background: #6366f1; color: white; border: none; padding: 10px 24px; border-radius: 6px; cursor: pointer; font-weight: 500;">
        Accept Task
      </button>
    </div>
  `;
  /* Close button tanggal
  <button class="btn-secondary" onclick="document.getElementById('popup-modal').classList.add('hidden')" 
              style="background: #f3f4f6; color: #374151; border: 1px solid #d1d5db; padding: 10px 20px; border-radius: 6px; cursor: pointer; font-weight: 500;">
        Close
      </button>*/
      
  // Accept task button handler
  const acceptBtn = contentBox.querySelector(".accept-task-btn");
  if (acceptBtn) {
    acceptBtn.addEventListener("click", async (e) => {
      const buttonTaskId = e.target.getAttribute('data-task-id');
      await acceptTask(buttonTaskId);
    });
  }

  popup.classList.remove("hidden");
}

// Handle report task
function handleReportTask(e) {
  const btn = e.target;
  const taskId = btn.dataset.taskId;
  const userId = btn.dataset.userId;
  
  if (typeof showReportModal === 'function') {
    showReportModal(taskId, userId);
  } else {
    showToast('info', 'Report Feature', 'Report functionality will be available soon.');
  }
}

// Global helper functions
function showAllTasks() {
  clearSearch();
  loadTaskFeed();
}

function loadMoreResults(pageToken) {
  // Implement pagination if needed
  console.log('Load more with token:', pageToken);
  showToast('info', 'Load More', 'Pagination feature coming soon!');
}

// ========== SEARCH FUNCTIONALITY ==========

// Global search suggestion data
let searchSuggestionsCache = null;
let searchDebounceTimer = null;

// Initialize search functionality
function initializeSearch() {
  console.log("🔍 Initializing search functionality...");
  
  const searchInput = document.getElementById('main-search-input');
  const searchBtn = document.getElementById('search-btn');
  const clearBtn = document.getElementById('clear-search-btn');
  const filtersToggle = document.getElementById('filters-toggle');
  const advancedFilters = document.getElementById('advanced-filters');
  const applyFiltersBtn = document.getElementById('apply-filters-btn');
  const clearFiltersBtn = document.getElementById('clear-filters-btn');
  const sortSelect = document.getElementById('sort-select');
  
  if (!searchInput) {
    console.warn("Search input not found - skipping search initialization");
    return;
  }
  
  // Search input event listeners
  searchInput.addEventListener('input', handleSearchInput);
  searchInput.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') {
      e.preventDefault();
      performSearch();
    }
  });
  searchInput.addEventListener('focus', showSearchSuggestions);
  
  // Search button
  if (searchBtn) {
    searchBtn.addEventListener('click', performSearch);
  }
  
  // Clear search button
  if (clearBtn) {
    clearBtn.addEventListener('click', clearSearch);
  }
  
  // Filters toggle
  if (filtersToggle) {
    filtersToggle.addEventListener('click', toggleAdvancedFilters);
  }
  
  // Filter buttons
  if (applyFiltersBtn) {
    applyFiltersBtn.addEventListener('click', performSearch);
  }
  
  if (clearFiltersBtn) {
    clearFiltersBtn.addEventListener('click', clearAllFilters);
  }
  
  // Sort selection
  if (sortSelect) {
    sortSelect.addEventListener('change', (e) => {
      currentSortBy = e.target.value;
      if (isSearchMode) {
        performSearch();
      }
    });
  }
  
  // Tags input functionality
  initializeTagsInput();
  
  // Load initial suggestions
  loadSearchSuggestions();
  
  // Close suggestions when clicking outside
  document.addEventListener('click', (e) => {
    const suggestions = document.getElementById('search-suggestions');
    if (suggestions && !searchInput.contains(e.target) && !suggestions.contains(e.target)) {
      suggestions.classList.add('hidden');
    }
  });
  
  console.log("✅ Search functionality initialized");
}

// Handle search input with debouncing
// Enhanced search input handler with real-time feedback
function handleSearchInput(e) {
  const query = e.target.value.trim();
  const clearBtn = document.getElementById('clear-search-btn');
  const searchInput = e.target;
  
  // Show/hide clear button with animation
  if (clearBtn) {
    if (query.length > 0) {
      clearBtn.classList.remove('hidden');
      clearBtn.style.opacity = '1';
      clearBtn.style.transform = 'scale(1)';
    } else {
      clearBtn.style.opacity = '0';
      clearBtn.style.transform = 'scale(0.8)';
      setTimeout(() => clearBtn.classList.add('hidden'), 150);
    }
  }
  
  // Visual feedback for search input
  if (query.length >= 2) {
    searchInput.classList.add('searching');
  } else {
    searchInput.classList.remove('searching');
  }
  
  // Enhanced debounced suggestions with loading state
  clearTimeout(searchDebounceTimer);
  searchDebounceTimer = setTimeout(async () => {
    if (query.length >= 2) {
      showSearchLoading(true);
      await updateSearchSuggestions(query);
      showSearchLoading(false);
      
      // Auto-search if user pauses typing for 1 second
      clearTimeout(autoSearchTimer);
      autoSearchTimer = setTimeout(() => {
        if (document.activeElement === searchInput && query === searchInput.value.trim()) {
          performSearch();
        }
      }, 1000);
    } else {
      hideSearchSuggestions();
    }
  }, 300);
}

// Validate search input
function validateSearchInput(query) {
  if (!query || typeof query !== 'string') {
    return { valid: false, message: "Search query is required" };
  }
  
  const trimmedQuery = query.trim();
  
  if (trimmedQuery.length === 0) {
    return { valid: false, message: "Search query cannot be empty" };
  }
  
  if (trimmedQuery.length > 200) {
    return { valid: false, message: "Search query is too long (max 200 characters)" };
  }
  
  return { valid: true, query: trimmedQuery };
}

// Perform search
// Perform search
async function performSearch() {
  const searchInput = document.getElementById('main-search-input');
  const query = searchInput ? searchInput.value.trim() : '';
  
  console.log("🔍 Performing search with query:", query);
  
  // Don't perform search if query is empty or too short
  if (!query || query.length < 1) {
    console.log("❌ Search query too short or empty, loading all open tasks instead");
    // Load regular open tasks if no search query
    await loadTaskFeed();
    return;
  }
  
  // Gather filters
  const filters = gatherSearchFilters();
  
  // Build search parameters - ONLY search when there's an actual query
  const searchParams = {
    query: query, // Always include the query
    filters: Object.keys(filters).length > 0 ? filters : null,
    sort_by: currentSortBy,
    limit: 50,
    include_suggestions: true
  };
  
  console.log("📋 Search parameters:", searchParams);
  
  // Update UI state
  updateFiltersToggleButton();
  hideSearchSuggestions();
  
  // Perform the search with the query
  await loadTaskFeed(searchParams);
}


// Gather search filters from form
function gatherSearchFilters() {
  const filters = {};
  
  // Tags filter
  const selectedTags = Array.from(document.querySelectorAll('#selected-tags .selected-tag'))
    .map(tag => tag.textContent.replace('×', '').trim());
  if (selectedTags.length > 0) {
    filters.tags = selectedTags;
  }
  
  // Location filter
  const locationInput = document.getElementById('location-filter');
  if (locationInput && locationInput.value.trim()) {
    filters.location = locationInput.value.trim();
  }
  
  // Date range filters
  const dateFromInput = document.getElementById('date-from-filter');
  const dateToInput = document.getElementById('date-to-filter');
  
  if (dateFromInput && dateFromInput.value) {
    filters.date_from = dateFromInput.value + 'T00:00:00';
  }
  
  if (dateToInput && dateToInput.value) {
    filters.date_to = dateToInput.value + 'T23:59:59';
  }
  
  // Time filter
  const timeFilter = document.querySelector('input[name="time-filter"]:checked');
  if (timeFilter && timeFilter.value !== 'all') {
    filters.has_time = timeFilter.value === 'with-time';
  }
  
  return filters;
}

// Clear search
// Clear search
function clearSearch() {
  const searchInput = document.getElementById('main-search-input');
  const clearBtn = document.getElementById('clear-search-btn');
  
  if (searchInput) {
    searchInput.value = '';
  }
  
  if (clearBtn) {
    clearBtn.classList.add('hidden');
  }
  
  // Reset to regular task feed (open tasks only)
  currentSearchQuery = '';
  isSearchMode = false;
  hideSearchSuggestions();
  
  console.log("🧹 Search cleared, loading all open tasks");
  loadTaskFeed(); // This will load regular open tasks, not search
}

// Toggle advanced filters
function toggleAdvancedFilters() {
  const filtersToggle = document.getElementById('filters-toggle');
  const advancedFilters = document.getElementById('advanced-filters');
  
  if (advancedFilters && filtersToggle) {
    const isHidden = advancedFilters.classList.contains('hidden');
    
    if (isHidden) {
      advancedFilters.classList.remove('hidden');
      filtersToggle.classList.add('active');
    } else {
      advancedFilters.classList.add('hidden');
      filtersToggle.classList.remove('active');
    }
  }
}

// Clear all filters
function clearAllFilters() {
  // Clear text inputs
  const inputs = document.querySelectorAll('.filter-input, .date-filter');
  inputs.forEach(input => input.value = '');
  
  // Clear selected tags
  const selectedTagsContainer = document.getElementById('selected-tags');
  if (selectedTagsContainer) {
    selectedTagsContainer.innerHTML = '';
  }
  
  // Reset radio buttons
  const allRadio = document.querySelector('input[name="time-filter"][value="all"]');
  if (allRadio) {
    allRadio.checked = true;
  }
  
  // Reset sort
  const sortSelect = document.getElementById('sort-select');
  if (sortSelect) {
    sortSelect.value = 'relevance';
    currentSortBy = 'relevance';
  }
  
  // Clear filter state
  currentSearchFilters = {};
  
  // Update UI
  updateFiltersToggleButton();
  
  // Re-run search if in search mode
  if (isSearchMode) {
    performSearch();
  }
}

// Update filters toggle button with active count
function updateFiltersToggleButton() {
  const filtersToggle = document.getElementById('filters-toggle');
  const activeFiltersCount = document.getElementById('active-filters-count');
  
  if (!filtersToggle || !activeFiltersCount) return;
  
  const filters = gatherSearchFilters();
  const activeCount = Object.keys(filters).length;
  
  if (activeCount > 0) {
    activeFiltersCount.textContent = activeCount;
    activeFiltersCount.classList.remove('hidden');
  } else {
    activeFiltersCount.classList.add('hidden');
  }
}

// Initialize tags input functionality
function initializeTagsInput() {
  const tagsInput = document.getElementById('tags-filter');
  const selectedTagsContainer = document.getElementById('selected-tags');
  
  if (!tagsInput || !selectedTagsContainer) return;
  
  tagsInput.addEventListener('keydown', (e) => {
    if (e.key === 'Enter' || e.key === ',') {
      e.preventDefault();
      
      const tagValue = tagsInput.value.trim();
      if (tagValue && !isTagAlreadySelected(tagValue)) {
        addSelectedTag(tagValue);
        tagsInput.value = '';
      }
    }
  });
  
  tagsInput.addEventListener('blur', (e) => {
    const tagValue = e.target.value.trim();
    if (tagValue && !isTagAlreadySelected(tagValue)) {
      addSelectedTag(tagValue);
      tagsInput.value = '';
    }
  });
}

// Check if tag is already selected
function isTagAlreadySelected(tagValue) {
  const existingTags = document.querySelectorAll('#selected-tags .selected-tag');
  return Array.from(existingTags).some(tag => 
    tag.textContent.replace('×', '').trim().toLowerCase() === tagValue.toLowerCase()
  );
}

// Add selected tag
function addSelectedTag(tagValue) {
  const selectedTagsContainer = document.getElementById('selected-tags');
  if (!selectedTagsContainer) return;
  
  const tagElement = document.createElement('div');
  tagElement.className = 'selected-tag';
  tagElement.innerHTML = `
    ${tagValue}
    <button class="remove-tag" type="button">×</button>
  `;
  
  // Add remove functionality
  tagElement.querySelector('.remove-tag').addEventListener('click', () => {
    tagElement.remove();
    updateFiltersToggleButton();
  });
  
  selectedTagsContainer.appendChild(tagElement);
  updateFiltersToggleButton();
}

// Load search suggestions
async function loadSearchSuggestions() {
  try {
    const suggestions = await apiRequest('/tasks/search/suggestions');
    searchSuggestionsCache = suggestions;
    console.log("📋 Search suggestions loaded:", suggestions);
  } catch (error) {
    console.warn("Failed to load search suggestions:", error);
    searchSuggestionsCache = { tags: [], locations: [], terms: [] };
  }
}

// Show search suggestions
function showSearchSuggestions() {
  const suggestions = document.getElementById('search-suggestions');
  const searchInput = document.getElementById('main-search-input');
  
  if (!suggestions || !searchInput || !searchSuggestionsCache) return;
  
  const query = searchInput.value.trim().toLowerCase();
  
  // Update suggestions content
  updateSuggestionsContent(query);
  
  // Show suggestions
  suggestions.classList.remove('hidden');
}

// Hide search suggestions
function hideSearchSuggestions() {
  const suggestions = document.getElementById('search-suggestions');
  if (suggestions) {
    suggestions.classList.add('hidden');
  }
}

// Update suggestions content based on query
function updateSuggestionsContent(query = '') {
  const tagSuggestions = document.getElementById('tag-suggestions');
  const termSuggestions = document.getElementById('term-suggestions');
  
  if (!tagSuggestions || !termSuggestions || !searchSuggestionsCache) return;
  
  // Filter and display tag suggestions
  const filteredTags = searchSuggestionsCache.tags
    .filter(tag => !query || tag.toLowerCase().includes(query))
    .slice(0, 8);
  
  tagSuggestions.innerHTML = '';
  filteredTags.forEach(tag => {
    const chip = document.createElement('div');
    chip.className = 'suggestion-chip';
    chip.textContent = tag;
    chip.addEventListener('click', () => applySuggestion(tag));
    tagSuggestions.appendChild(chip);
  });
  
  // Filter and display term suggestions
  const filteredTerms = searchSuggestionsCache.terms
    .filter(term => !query || term.toLowerCase().includes(query))
    .slice(0, 8);
  
  termSuggestions.innerHTML = '';
  filteredTerms.forEach(term => {
    const chip = document.createElement('div');
    chip.className = 'suggestion-chip';
    chip.textContent = term;
    chip.addEventListener('click', () => applySuggestion(term));
    termSuggestions.appendChild(chip);
  });
}

// Update suggestions based on query
// Enhanced suggestions with better UX and keyboard navigation
async function updateSearchSuggestions(query) {
  try {
    const suggestions = await apiRequest(`/tasks/search/suggestions?query=${encodeURIComponent(query)}`);
    
    const tagSuggestions = document.getElementById('tag-suggestions');
    const termSuggestions = document.getElementById('term-suggestions');
    const locationsSection = document.getElementById('location-suggestions') || createLocationSuggestionsSection();
    
    // Enhanced tag suggestions with context
    if (tagSuggestions && suggestions.tags) {
      tagSuggestions.innerHTML = '';
      suggestions.tags.slice(0, 8).forEach((tag, index) => {
        const chip = document.createElement('div');
        chip.className = 'suggestion-chip enhanced';
        chip.innerHTML = `
          <span class="chip-icon">🏷️</span>
          <span class="chip-text">${highlightMatchingText(tag, query)}</span>
          <span class="chip-shortcut">⏎</span>
        `;
        chip.setAttribute('data-index', index);
        chip.addEventListener('click', () => applySuggestion(tag));
        chip.addEventListener('mouseenter', () => setActiveSuggestion(chip));
        tagSuggestions.appendChild(chip);
      });
    }
    
    // Enhanced term suggestions
    if (termSuggestions && suggestions.terms) {
      termSuggestions.innerHTML = '';
      suggestions.terms.slice(0, 8).forEach((term, index) => {
        const chip = document.createElement('div');
        chip.className = 'suggestion-chip enhanced';
        chip.innerHTML = `
          <span class="chip-icon">🔍</span>
          <span class="chip-text">${highlightMatchingText(term, query)}</span>
          <span class="chip-shortcut">⏎</span>
        `;
        chip.setAttribute('data-index', index + (suggestions.tags?.length || 0));
        chip.addEventListener('click', () => applySuggestion(term));
        chip.addEventListener('mouseenter', () => setActiveSuggestion(chip));
        termSuggestions.appendChild(chip);
      });
    }
    
    // Location suggestions (new feature)
    if (suggestions.locations && suggestions.locations.length > 0) {
      updateLocationSuggestions(suggestions.locations, query);
    }
    
    // Show suggestions with animation
    const suggestionsContainer = document.getElementById('search-suggestions');
    if (suggestionsContainer) {
      const hasResults = (suggestions.tags?.length || 0) + (suggestions.terms?.length || 0) + (suggestions.locations?.length || 0) > 0;
      
      if (hasResults) {
        suggestionsContainer.classList.remove('hidden');
        suggestionsContainer.style.opacity = '0';
        suggestionsContainer.style.transform = 'translateY(-10px)';
        
        setTimeout(() => {
          suggestionsContainer.style.opacity = '1';
          suggestionsContainer.style.transform = 'translateY(0)';
        }, 10);
        
        // Set first suggestion as active for keyboard navigation
        const firstChip = suggestionsContainer.querySelector('.suggestion-chip');
        if (firstChip) {
          setActiveSuggestion(firstChip);
        }
      } else {
        hideSearchSuggestions();
      }
    }
    
  } catch (error) {
    console.warn("Failed to update search suggestions:", error);
    hideSearchSuggestions();
  }
}

// Helper function to highlight matching text
function highlightMatchingText(text, query) {
  if (!query) return text;
  
  const regex = new RegExp(`(${query.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')})`, 'gi');
  return text.replace(regex, '<strong class="highlight">$1</strong>');
}

// Helper function to manage active suggestion state
function setActiveSuggestion(chip) {
  // Remove active class from all chips
  document.querySelectorAll('.suggestion-chip').forEach(c => c.classList.remove('active'));
  
  // Add active class to current chip
  chip.classList.add('active');
  currentActiveSuggestion = chip;
}

// Apply suggestion to search
function applySuggestion(suggestion) {
  const searchInput = document.getElementById('main-search-input');
  if (searchInput) {
    searchInput.value = suggestion;
    hideSearchSuggestions();
    performSearch();
  }
}

// Handle keyboard navigation in search
function handleSearchKeyNavigation(e) {
  const suggestions = document.getElementById('search-suggestions');
  if (!suggestions || suggestions.classList.contains('hidden')) return;
  
  const suggestionChips = suggestions.querySelectorAll('.suggestion-chip');
  const currentFocus = suggestions.querySelector('.suggestion-chip:focus');
  let focusIndex = Array.from(suggestionChips).indexOf(currentFocus);
  
  switch (e.key) {
    case 'ArrowDown':
      e.preventDefault();
      focusIndex = Math.min(focusIndex + 1, suggestionChips.length - 1);
      if (suggestionChips[focusIndex]) {
        suggestionChips[focusIndex].focus();
      }
      break;
      
    case 'ArrowUp':
      e.preventDefault();
      focusIndex = Math.max(focusIndex - 1, 0);
      if (suggestionChips[focusIndex]) {
        suggestionChips[focusIndex].focus();
      }
      break;
      
    case 'Escape':
      hideSearchSuggestions();
      document.getElementById('main-search-input')?.focus();
      break;
  }
}

// Search analytics (optional - for monitoring)
function logSearchAnalytics(query, filters, resultsCount, searchTime) {
  // Log search for analytics (you can extend this)
  console.log('🔍 Search Analytics:', {
    query,
    filters,
    resultsCount,
    searchTime,
    timestamp: new Date().toISOString()
  });
  
  // You could send this to your analytics endpoint
  // apiRequest('/tasks/search/analytics', { method: 'POST', body: JSON.stringify(analyticsData) });
}

// Export search functions for global use
window.initializeSearch = initializeSearch;
window.performSearch = performSearch;
window.clearSearch = clearSearch;
window.loadSearchSuggestions = loadSearchSuggestions;



// ========== RATING SYSTEM FUNCTIONALITY ==========
// Global variables for pagination
let receivedRatingsToken = null;
let givenRatingsToken = null;
let receivedRatingsLoading = false;
let givenRatingsLoading = false;
let currentFlagRatingId = null;

// ========== MODERN RATINGS API FUNCTIONS ==========
// Rating submission functionality removed per requirements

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

async function getCompletedTasks() {
  try {
    console.log("🔍 Loading completed tasks for rating...");
    
    const userId = getUserId();
    if (!userId) {
      throw new Error("User not authenticated");
    }
    
    console.log("🔑 Current user ID:", userId);
    
    let allCompletedTasks = [];
    let successfulMethod = null;
    
    // Method 1: Get all tasks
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
    
    return uniqueTasks;
    
  } catch (error) {
    console.error("❌ Complete failure loading completed tasks:", error);
    showToast('error', 'Loading Error', `Failed to load completed tasks: ${error.message}`);
    return [];
  }
}

// ========== UI HELPER FUNCTIONS ==========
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
  // Update main rating display
  const ratingNumber = document.querySelector('.rating-number');
  const starsVisual = document.querySelector('.stars-visual');
  const totalReviews = document.querySelector('.total-reviews');
  
  // Update hero stats
  const avgRatingHero = document.getElementById('avg-rating');
  const totalReviewsHero = document.getElementById('total-reviews');
  
  if (ratingNumber) {
    const avgRating = typeof statistics.average_rating === 'string' 
      ? parseFloat(statistics.average_rating) 
      : (statistics.average_rating || 0);
    ratingNumber.textContent = avgRating.toFixed(1);
  }
  
  if (avgRatingHero) {
    const avgRating = typeof statistics.average_rating === 'string' 
      ? parseFloat(statistics.average_rating) 
      : (statistics.average_rating || 0);
    avgRatingHero.textContent = avgRating.toFixed(1);
  }
  
  if (totalReviewsHero) {
    const count = statistics.total_ratings || 0;
    totalReviewsHero.textContent = count;
  }

  // Update stars display with modern styling
  if (starsVisual) {
    const stars = starsVisual.querySelectorAll('.star');
    const avgRating = statistics.average_rating || 0;
    stars.forEach((star, index) => {
      star.classList.toggle('filled', index < Math.round(avgRating));
    });
  }

  // Update total reviews count
  if (totalReviews) {
    const count = statistics.total_ratings || 0;
    totalReviews.textContent = `${count} review${count !== 1 ? 's' : ''}`;
  }

  // Update modern distribution chart
  const distribution = statistics.rating_distribution || {};
  const totalRatings = statistics.total_ratings || 0;

  for (let i = 1; i <= 5; i++) {
    const count = distribution[i] || 0;
    const percentage = totalRatings > 0 ? (count / totalRatings) * 100 : 0;
    
    const progressFill = document.querySelector(`.progress-fill[data-rating="${i}"]`);
    const countElement = progressFill?.closest('.chart-item')?.querySelector('.count');
    
    if (progressFill) {
      // Animate the progress bar
      setTimeout(() => {
        progressFill.style.width = `${percentage}%`;
      }, i * 100); // Stagger animations
    }
    
    if (countElement) {
      countElement.textContent = count;
    }
  }

  // Update performance metrics
  updatePerformanceMetrics(statistics);
}

function updatePerformanceMetrics(statistics) {
  const responseRate = document.getElementById('response-rate');
  const avgCompletion = document.getElementById('avg-completion');
  
  if (responseRate) {
    responseRate.textContent = statistics.response_rate || '--';
  }
  
  if (avgCompletion) {
    avgCompletion.textContent = statistics.avg_completion_time || '--';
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
    <div class="modern-review-card ${flaggedClass} ${givenClass}" data-rating="${rating.rating}" data-date="${rating.timestamp}">
      <div class="review-header">
        <div class="review-user-info">
          <div class="modern-user-avatar">${getUserInitials(userInfo.name)}</div>
          <div class="user-details">
            <h4>${userInfo.name}</h4>
            <span class="task-title">${rating.task_title || rating.task_id || 'Task'}</span>
          </div>
        </div>
        <div class="review-meta">
          <div class="modern-review-rating">
            ${generateStarsHTML(rating.rating)}
          </div>
          <div class="review-date">${formatDate(rating.timestamp)}</div>
          ${rating.is_flagged ? '<span class="flagged-indicator">Flagged</span>' : ''}
        </div>
      </div>
      ${rating.comment ? `<div class="modern-review-comment">${rating.comment}</div>` : ''}
      <div class="review-actions">
        ${!isGiven && !rating.is_flagged ? 
          `<button class="modern-flag-btn" onclick="showModernModal('flag-modal'); currentFlagRatingId='${rating.rating_id}'">Report</button>` : 
          ''
        }
      </div>
    </div>
  `;
}

// Missing function: Show search facets for filtering
function showSearchFacets(facets) {
  const facetsContainer = document.getElementById('search-facets-container') || createFacetsContainer();
  
  if (!facetsContainer || !facets || facets.length === 0) {
    // Hide facets if container exists
    if (facetsContainer) {
      facetsContainer.style.display = 'none';
    }
    return;
  }
  
  // Clear existing facets
  facetsContainer.innerHTML = '';
  
  // Create facet header
  const facetHeader = document.createElement('div');
  facetHeader.className = 'facets-header';
  facetHeader.innerHTML = '<h4>Filter Results</h4>';
  facetsContainer.appendChild(facetHeader);
  
  // Create facets
  facets.forEach(facet => {
    const facetElement = document.createElement('div');
    facetElement.className = 'search-facet';
    
    const facetTitle = document.createElement('h5');
    facetTitle.className = 'facet-title';
    facetTitle.textContent = facet.name.charAt(0).toUpperCase() + facet.name.slice(1);
    facetElement.appendChild(facetTitle);
    
    const facetValues = document.createElement('div');
    facetValues.className = 'facet-values';
    
    facet.values.forEach(value => {
      const valueElement = document.createElement('button');
      valueElement.className = 'facet-value-btn';
      valueElement.innerHTML = `
        <span class="facet-label">${value.label}</span>
        <span class="facet-count">(${value.count})</span>
      `;
      
      valueElement.addEventListener('click', () => {
        applyFacetFilter(facet.name, value.value);
      });
      
      facetValues.appendChild(valueElement);
    });
    
    facetElement.appendChild(facetValues);
    facetsContainer.appendChild(facetElement);
  });
  
  // Show facets container
  facetsContainer.style.display = 'block';
}

// Helper function to create facets container if it doesn't exist
function createFacetsContainer() {
  const searchSection = document.querySelector('.search-section');
  if (!searchSection) return null;
  
  let facetsContainer = document.getElementById('search-facets-container');
  if (!facetsContainer) {
    facetsContainer = document.createElement('div');
    facetsContainer.id = 'search-facets-container';
    facetsContainer.className = 'search-facets-container';
    searchSection.appendChild(facetsContainer);
  }
  
  return facetsContainer;
}

// Apply facet filter when user clicks on a facet value
function applyFacetFilter(facetName, facetValue) {
  console.log(`🔍 Applying facet filter: ${facetName} = ${facetValue}`);
  
  // Apply the filter based on facet type
  switch(facetName) {
    case 'tags':
      // Add to tags filter
      const tagsInput = document.getElementById('tags-filter');
      if (tagsInput && !isTagAlreadySelected(facetValue)) {
        addSelectedTag(facetValue);
      }
      break;
      
    case 'location':
      // Set location filter
      const locationInput = document.getElementById('location-filter');
      if (locationInput) {
        locationInput.value = facetValue;
      }
      break;
      
    case 'has_time':
      // Set time filter
      const timeRadio = document.querySelector(`input[name="time-filter"][value="${facetValue ? 'with-time' : 'no-time'}"]`);
      if (timeRadio) {
        timeRadio.checked = true;
      }
      break;
  }
  
  // Perform new search with updated filters
  performSearch();
}

// Enhanced search results with highlighting and better formatting
function updateSearchSummary(searchResponse, searchTime) {
  const summaryElement = document.getElementById('search-summary');
  if (!summaryElement) return;
  
  const { metadata, tasks, suggestions, facets } = searchResponse;
  const resultsCount = document.getElementById('results-count');
  const searchQueryDisplay = document.getElementById('search-query-display');
  const searchTimeDisplay = document.getElementById('search-time');
  const activeFiltersDisplay = document.getElementById('active-filters-display');
  
  // Update results count with animation
  if (resultsCount) {
    resultsCount.style.transform = 'scale(1.2)';
    resultsCount.textContent = metadata.total_results || 0;
    setTimeout(() => {
      resultsCount.style.transform = 'scale(1)';
    }, 150);
  }
  
  // Update search query display
  if (searchQueryDisplay && currentSearchQuery) {
    searchQueryDisplay.innerHTML = `for "<strong>${currentSearchQuery}</strong>"`;
    searchQueryDisplay.classList.remove('hidden');
  } else if (searchQueryDisplay) {
    searchQueryDisplay.classList.add('hidden');
  }
  
  // Update search time with performance indicator
  if (searchTimeDisplay) {
    const timeColor = searchTime < 500 ? '#10b981' : searchTime < 1000 ? '#f59e0b' : '#ef4444';
    searchTimeDisplay.innerHTML = `in <span style="color: ${timeColor}; font-weight: 600;">${searchTime}ms</span>`;
  }
  
  // Update active filters display
  if (activeFiltersDisplay) {
    updateActiveFiltersDisplay(activeFiltersDisplay);
  }
  
  // Show facets for further filtering
  if (facets && facets.length > 0) {
    showSearchFacets(facets);
  }
}

// Display active filters as removable chips
function updateActiveFiltersDisplay(container) {
  container.innerHTML = '';
  const filters = gatherSearchFilters();
  
  Object.entries(filters).forEach(([key, value]) => {
    if (Array.isArray(value)) {
      value.forEach(item => {
        addFilterChip(container, key, item);
      });
    } else {
      addFilterChip(container, key, value);
    }
  });
}

// Add individual filter chip
function addFilterChip(container, filterType, filterValue) {
  const chip = document.createElement('div');
  chip.className = 'filter-chip';
  
  const icon = {
    'tags': '🏷️',
    'location': '📍',
    'date_from': '📅',
    'date_to': '📅',
    'has_time': '⏰'
  }[filterType] || '🔍';
  
  chip.innerHTML = `
    <span class="chip-icon">${icon}</span>
    <span class="chip-text">${filterValue}</span>
    <button class="chip-remove" onclick="removeFilter('${filterType}', '${filterValue}')">×</button>
  `;
  
  container.appendChild(chip);
}

// Remove specific filter and refresh search
function removeFilter(filterType, filterValue) {
  // Remove from UI based on filter type
  if (filterType === 'tags') {
    const tagChips = document.querySelectorAll('#selected-tags .selected-tag');
    tagChips.forEach(chip => {
      if (chip.textContent.replace('×', '').trim() === filterValue) {
        chip.remove();
      }
    });
  } else if (filterType === 'location') {
    const locationInput = document.getElementById('location-filter');
    if (locationInput) locationInput.value = '';
  } else if (filterType.includes('date')) {
    const dateInput = document.getElementById(filterType.replace('_', '-') + '-filter');
    if (dateInput) dateInput.value = '';
  }
  
  // Refresh search
  performSearch();
}

// ========== MAIN RATINGS PAGE FUNCTIONS ==========
async function loadRatingsPage() {
  // LEGACY FUNCTION - Skip if new ratings implementation is detected
  if (window.initializeRatingsApp) {
    console.log("🎯 Skipping legacy loadRatingsPage - new ratings implementation active");
    return;
  }
  
  console.log("📊 Loading modern ratings page...");
  
  // Wait for DOM to be ready
  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', loadRatingsPage);
    return;
  }
  
  // Check if modern ratings page is loaded
  const modernContainer = document.querySelector('.modern-ratings-container');
  const classicContainer = document.querySelector('.ratings-container');
  
  if (modernContainer) {
    console.log("✨ Modern ratings page detected");
    // Initialize modern tab functionality
    initializeRatingsTabs();
    
    // Load default tab (received ratings)  
    await loadReceivedRatings();
    
    console.log("✨ Modern ratings page loaded successfully");
  } else if (classicContainer) {
    console.log("📊 Classic ratings page detected - upgrading...");
    // Classic page detected, load normally but with modern functions
    initializeRatingsTabs();
    await loadReceivedRatings();
  } else {
    console.warn("No ratings container found");
  }
}

function initializeRatingsTabs() {
  // LEGACY FUNCTION - Skip if new ratings implementation is detected
  if (window.initializeRatingsApp) {
    console.log("🎯 Skipping legacy initializeRatingsTabs - new ratings implementation active");
    return;
  }
  
  const tabButtons = document.querySelectorAll('.modern-tab-btn');
  const tabContents = document.querySelectorAll('.modern-tab-content');
  
  if (tabButtons.length === 0) {
    console.warn("Modern tab buttons not found - ratings page may not be loaded");
    return;
  }
  
  tabButtons.forEach(button => {
    button.addEventListener('click', async () => {
      // Update active tab button
      tabButtons.forEach(btn => btn.classList.remove('active'));
      button.classList.add('active');
      
      // Update active tab content with animation
      const targetTab = button.getAttribute('data-tab');
      tabContents.forEach(content => {
        content.classList.remove('active');
        content.style.opacity = '0';
      });
      
      const targetContent = document.getElementById(targetTab);
      if (targetContent) {
        setTimeout(() => {
          targetContent.classList.add('active');
          targetContent.style.opacity = '1';
        }, 150);
      }
      
      // Load appropriate content (rating submission removed)
      switch(targetTab) {
        case 'my-received':
          await loadReceivedRatings();
          break;
        case 'my-given':
          await loadGivenRatings();
          break;
      }

      // Update badge counts
      updateTabBadgeCounts();
    });
  });

  // Initialize badge counts
  updateTabBadgeCounts();
}

function updateTabBadgeCounts() {
  const receivedBadge = document.getElementById('received-count');
  const givenBadge = document.getElementById('given-count');
  
  if (receivedBadge) {
    const receivedCards = document.querySelectorAll('#received-reviews-list .modern-review-card').length;
    receivedBadge.textContent = receivedCards;
  }
  
  if (givenBadge) {
    const givenCards = document.querySelectorAll('#given-reviews-list .modern-review-card').length;
    givenBadge.textContent = givenCards;
  }
}

async function loadReceivedRatings() {
  // LEGACY FUNCTION - Skip if new ratings implementation is detected
  if (window.initializeRatingsApp) {
    console.log("🎯 Skipping legacy loadReceivedRatings - new ratings implementation active");
    return;
  }
  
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
  // LEGACY FUNCTION - Skip if new ratings implementation is detected
  if (window.initializeRatingsApp) {
    console.log("🎯 Skipping legacy loadGivenRatings - new ratings implementation active");
    return;
  }
  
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

// RATING SUBMISSION FUNCTIONALITY REMOVED PER REQUIREMENTS
/*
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
*/

// Rating form initialization removed per requirements
/*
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
  
  // Task selection handler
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
*/

// Rating submission function removed per requirements
/*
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
*/

// Global variables for enhanced search
let autoSearchTimer = null;
let currentActiveSuggestion = null;

// Enhanced keyboard navigation for search
function enhancedSearchKeyNavigation(e) {
  const suggestions = document.getElementById('search-suggestions');
  if (!suggestions || suggestions.classList.contains('hidden')) return;
  
  const suggestionChips = suggestions.querySelectorAll('.suggestion-chip');
  if (suggestionChips.length === 0) return;
  
  let activeIndex = -1;
  suggestionChips.forEach((chip, index) => {
    if (chip.classList.contains('active')) {
      activeIndex = index;
    }
  });
  
  switch (e.key) {
    case 'ArrowDown':
      e.preventDefault();
      activeIndex = Math.min(activeIndex + 1, suggestionChips.length - 1);
      setActiveSuggestion(suggestionChips[activeIndex]);
      break;
      
    case 'ArrowUp':
      e.preventDefault();
      activeIndex = Math.max(activeIndex - 1, 0);
      setActiveSuggestion(suggestionChips[activeIndex]);
      break;
      
    case 'Enter':
      e.preventDefault();
      if (activeIndex >= 0 && suggestionChips[activeIndex]) {
        const chipText = suggestionChips[activeIndex].querySelector('.chip-text');
        if (chipText) {
          applySuggestion(chipText.textContent.replace(/\s*⏎\s*$/, ''));
        }
      } else {
        performSearch();
      }
      break;
      
    case 'Escape':
      hideSearchSuggestions();
      document.getElementById('main-search-input')?.focus();
      break;
      
    case 'Tab':
      if (activeIndex >= 0 && suggestionChips[activeIndex]) {
        e.preventDefault();
        const chipText = suggestionChips[activeIndex].querySelector('.chip-text');
        if (chipText) {
          applySuggestion(chipText.textContent.replace(/\s*⏎\s*$/, ''));
        }
      }
      break;
  }
}

// Show/hide search loading state
function showSearchLoading(show) {
  const searchInput = document.getElementById('main-search-input');
  const searchBtn = document.getElementById('search-btn');
  
  if (show) {
    if (searchInput) searchInput.classList.add('searching');
    if (searchBtn) {
      searchBtn.innerHTML = `
        <div class="loading-spinner" style="width: 16px; height: 16px; border: 2px solid #e5e7eb; border-top: 2px solid #667eea;"></div>
      `;
    }
  } else {
    if (searchInput) searchInput.classList.remove('searching');
    if (searchBtn) {
      searchBtn.innerHTML = `
        <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
          <circle cx="11" cy="11" r="8"></circle>
          <path d="m21 21-4.35-4.35"></path>
        </svg>
      `;
    }
  }
}

// Create location suggestions section if it doesn't exist
function createLocationSuggestionsSection() {
  const suggestionsContainer = document.getElementById('search-suggestions');
  if (!suggestionsContainer) return null;
  
  const locationSection = document.createElement('div');
  locationSection.className = 'suggestions-section';
  locationSection.innerHTML = `
    <h4>Locations</h4>
    <div id="location-suggestions" class="suggestion-chips"></div>
  `;
  
  suggestionsContainer.appendChild(locationSection);
  return locationSection.querySelector('#location-suggestions');
}

// Update location suggestions
function updateLocationSuggestions(locations, query) {
  const locationSuggestions = document.getElementById('location-suggestions');
  if (!locationSuggestions) return;
  
  locationSuggestions.innerHTML = '';
  locations.slice(0, 6).forEach((location, index) => {
    const chip = document.createElement('div');
    chip.className = 'suggestion-chip enhanced';
    chip.innerHTML = `
      <span class="chip-icon">📍</span>
      <span class="chip-text">${highlightMatchingText(location, query)}</span>
      <span class="chip-shortcut">⏎</span>
    `;
    chip.addEventListener('click', () => {
      const locationInput = document.getElementById('location-filter');
      if (locationInput) {
        locationInput.value = location;
        performSearch();
      }
    });
    chip.addEventListener('mouseenter', () => setActiveSuggestion(chip));
    locationSuggestions.appendChild(chip);
  });
}

// Replace the existing handleSearchKeyNavigation function
window.handleSearchKeyNavigation = enhancedSearchKeyNavigation;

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

// ========== ACCEPTED TASKS FUNCTIONALITY ==========
function setupAcceptedTasksPopup() {
  const acceptedCard = document.querySelector("#my-tasks-accepted");

  if (!acceptedCard) {
    // Silently return if card not found - this is normal when not on dashboard page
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
      <h2 class="popup-title"> My Tasks Accepted</h2>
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
        </div>
        <div class="task-card-right">
          <button class="complete-task-btn" onclick="markTaskCompleted('${task.task_id}')">TASK COMPLETED</button>
        </div>
      `;      // <p class="task-points">🪙 ${task.points || 0} pts</p> tinanggal ko rin to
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

// ========== FINISHED TASKS FUNCTIONALITY ==========
function setupFinishedTasksPopup() {
  const observeDOM = (callback) => {
    const observer = new MutationObserver(callback);
    const dashboardMain = document.querySelector("#dashboard-main") || document.body;
    observer.observe(dashboardMain, {
      childList: true,
      subtree: true,
    });
  };

  const bindPopupClick = () => {
    const finishedCard = document.getElementById("finished-tasks-btn");

    if (!finishedCard) return;

    // Avoid duplicate binding
    if (finishedCard.dataset.popupBound === "true") return;
    finishedCard.dataset.popupBound = "true";

    finishedCard.style.cursor = "pointer";
    finishedCard.addEventListener("click", () => {
      showFinishedTasksPopup();
    });
  };

  // Initial attempt
  bindPopupClick();

  // Watch DOM for dynamic load (e.g., AJAX dashboard content)
  observeDOM(() => {
    bindPopupClick();
  });
}

function showFinishedTasksPopup() {
  const existing = document.querySelector("#completed-tasks-popup");
  if (existing) existing.remove();

  const popup = document.createElement("div");
  popup.id = "completed-tasks-popup";
  popup.className = "popup-overlay";
  popup.innerHTML = `
    <div class="popup-content animate-fadeIn">
      <h2 class="popup-title">✅ My Finished Tasks</h2>
      <div id="completed-tasks-container" class="task-list-container">
        <p class="loading-text">Loading your tasks...</p>
      </div>
      <button class="close-popup-btn" onclick="closePopup()">✖</button>
    </div>
  `;
  document.body.appendChild(popup);

  loadFinishedTasksPopup();
}

async function fetchFinishedTasks() {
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
    console.error("❌ Error fetching finished tasks:", error);
    return [];
  }
}

async function loadFinishedTasksPopup() {
  const container = document.getElementById("completed-tasks-container");
  if (!container) return;

  container.innerHTML = `<p class="loading-text">Loading your tasks...</p>`;

  const user_id = localStorage.getItem("user_id");
  const allTasks = await fetchFinishedTasks();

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
    container.innerHTML = `<p class="no-tasks-msg">No finished tasks found.</p>`;
    return;
  }

  container.innerHTML = "";

  tasks.forEach((task) => {
    const card = document.createElement("div");
    card.className = "accepted-task-card animate-slideUp";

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
        <p class="task-status">✅ Completed · 🧍 Role: ${role}</p>
      </div>
    `;
    container.appendChild(card);
  });
}

// ========== INITIALIZATION ==========
async function initDashboardAcceptedTasks() {
  setupAcceptedTasksPopup();
  const tasks = await fetchAcceptedTasks();
  updateAcceptedTaskCount(tasks);
}

// Initialize everything on DOM ready
document.addEventListener("DOMContentLoaded", () => {
  setupAcceptedTasksPopup();
  setupFinishedTasksPopup();
  initDashboardAcceptedTasks();
  
  // Setup observers for dynamic content
  const dashboardMain = document.querySelector("#dashboard-main");
  if (dashboardMain) {
    const observerAccepted = new MutationObserver(() => {
      initDashboardAcceptedTasks();
    });

    observerAccepted.observe(dashboardMain, {
      childList: true,
      subtree: true,
    });
  }
  
  // Load more buttons for ratings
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
  
  // Close modal handlers
  document.addEventListener('click', (e) => {
    if (e.target.classList.contains('close-modal') || e.target.classList.contains('modal-overlay')) {
      document.querySelectorAll('.modal-overlay').forEach(modal => {
        modal.classList.remove('show');
      });
    }
  });
});

// ========== EXPORT FUNCTIONS FOR GLOBAL USE ==========
window.loadRatingsPage = loadRatingsPage;
window.showFlagModal = showFlagModal;
window.loadReceivedRatings = loadReceivedRatings;
window.loadGivenRatings = loadGivenRatings;
// window.createRating = createRating; // Removed per requirements
window.getCompletedTasks = getCompletedTasks;
window.closePopup = closePopup;
window.markTaskCompleted = markTaskCompleted;

// ========== DEBUG FUNCTIONS ==========
function debugAuth() {
  console.log("Debug Auth Info:");
  console.log("- Session Token:", getSessionToken() ? "Present" : "Missing");
  console.log("- User ID:", getUserId() || "Missing");
  console.log("- API Base URL:", window.API_BASE_URL_URL || "Not set");
}

async function debugLoadCompletedTasks() {
  console.log("🔧 Debug: Loading completed tasks...");
  try {
    const tasks = await getCompletedTasks();
    console.log("Debug result:", tasks);
    return tasks;
  } catch (error) {
    console.error("Debug error:", error);
    return [];
  }
}

// Export debug functions
window.debugAuth = debugAuth;
window.debugLoadCompletedTasks = debugLoadCompletedTasks;

// ========== ADDITIONAL UTILITY FUNCTIONS ==========
async function testRatingsAPI() {
  console.log("🧪 Testing Ratings API connectivity...");
  
  try {
    // Test received ratings endpoint
    console.log("Testing received ratings...");
    const received = await getMyReceivedRatings(null, 1);
    console.log("✅ Received ratings API working:", received);
  } catch (error) {
    console.error("❌ Received ratings API failed:", error);
  }
  
  try {
    // Test given ratings endpoint  
    console.log("Testing given ratings...");
    const given = await getMyGivenRatings(null, 1);
    console.log("✅ Given ratings API working:", given);
  } catch (error) {
    console.error("❌ Given ratings API failed:", error);
  }
  
  try {
    // Test completed tasks
    console.log("Testing completed tasks...");
    const tasks = await getCompletedTasks();
    console.log("✅ Completed tasks API working:", tasks);
  } catch (error) {
    console.error("❌ Completed tasks API failed:", error);
  }
}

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

// ========== POSTER RATING DEBUG FUNCTION ==========
async function debugPosterRatingIssue() {
  console.log("🔍 DEBUGGING POSTER RATING ISSUE");
  console.log("=".repeat(50));
  
  const userId = getUserId();
  console.log("🔑 Current User ID:", userId);
  
  if (!userId) {
    console.error("❌ No user ID found - user not authenticated");
    return;
  }
  
  // Test 1: Check if we can fetch tasks at all
  console.log("\n📋 TEST 1: Fetching all tasks");
  try {
    const allTasks = await apiRequest("/tasks/");
    console.log("✅ Tasks fetched successfully:", {
      type: typeof allTasks,
      isArray: Array.isArray(allTasks),
      keys: allTasks ? Object.keys(allTasks) : [],
      totalCount: allTasks?.tasks?.length || (Array.isArray(allTasks) ? allTasks.length : 0)
    });
    
    // Analyze the tasks
    const tasks = allTasks?.tasks || allTasks || [];
    if (Array.isArray(tasks) && tasks.length > 0) {
      console.log("\n📊 TASK ANALYSIS:");
      
      const tasksByStatus = {};
      const tasksByUser = {};
      
      tasks.forEach(task => {
        // Group by status
        tasksByStatus[task.status] = (tasksByStatus[task.status] || 0) + 1;
        
        // Check user involvement
        if (task.posted_by === userId) {
          tasksByUser.posted = (tasksByUser.posted || 0) + 1;
        }
        if (task.accepted_by === userId) {
          tasksByUser.accepted = (tasksByUser.accepted || 0) + 1;
        }
        if (task.completed_by === userId) {
          tasksByUser.completed = (tasksByUser.completed || 0) + 1;
        }
      });
      
      console.log("📊 Tasks by status:", tasksByStatus);
      console.log("👤 Current user's involvement:", tasksByUser);
      
      // Find completed tasks where user is poster
      const completedTasksAsPoster = tasks.filter(task => 
        task.status === "completed" && task.posted_by === userId
      );
      
      console.log(`\n🏆 COMPLETED TASKS WHERE YOU ARE POSTER: ${completedTasksAsPoster.length}`);
      
      if (completedTasksAsPoster.length > 0) {
        console.log("📋 Details of your posted completed tasks:");
        completedTasksAsPoster.forEach((task, index) => {
          console.log(`   ${index + 1}. "${task.title}"`);
          console.log(`      └── ID: ${task.id || task.task_id}`);
          console.log(`      └── Posted by: ${task.posted_by} (YOU)`);
          console.log(`      └── Accepted by: ${task.accepted_by}`);
          console.log(`      └── Completed by: ${task.completed_by}`);
          console.log(`      └── Status: ${task.status}`);
          console.log(`      └── Can rate: ${task.accepted_by || task.completed_by ? 'YES' : 'NO'}`);
        });
      } else {
        console.log("ℹ️ No completed tasks found where you are the poster");
      }
    }
    
  } catch (error) {
    console.error("❌ Failed to fetch tasks:", error);
  }
  
  // Test 2: Test the getCompletedTasks function
  console.log("\n🔧 TEST 2: Testing getCompletedTasks function");
  try {
    const completedTasks = await getCompletedTasks();
    console.log(`✅ getCompletedTasks returned: ${completedTasks.length} tasks`);
    
    if (completedTasks.length > 0) {
      console.log("📋 Completed tasks details:");
      completedTasks.forEach((task, index) => {
        const role = task.posted_by === userId ? "POSTER" : 
                     task.accepted_by === userId ? "ACCEPTER" : 
                     task.completed_by === userId ? "COMPLETER" : "UNKNOWN";
        
        console.log(`   ${index + 1}. "${task.title}" - Role: ${role}`);
      });
    }
  } catch (error) {
    console.error("❌ getCompletedTasks failed:", error);
  }
  
  console.log("\n" + "=".repeat(50));
  console.log("🏁 DEBUG COMPLETE");
}

// Function to manually create a test scenario
function createTestScenario() {
  console.log("🧪 CREATING TEST SCENARIO");
  
  const testTask = {
    id: "test-task-123",
    title: "Test Task for Rating",
    status: "completed",
    posted_by: getUserId(), // Current user as poster
    accepted_by: "other-user-456",
    completed_by: "other-user-456",
    completed_at: new Date().toISOString()
  };
  
  console.log("📋 Test task created:", testTask);
  console.log("👤 Current user should be able to rate:", testTask.accepted_by);
  
  return testTask;
}

// ========== FINAL EXPORTS ==========
// Export all functions for global use
window.testRatingsAPI = testRatingsAPI;
window.resetRatingsPage = resetRatingsPage;
window.handleRatingError = handleRatingError;
window.loadRatingsPageSafe = loadRatingsPageSafe;
window.debugPosterRatingIssue = debugPosterRatingIssue;
window.createTestScenario = createTestScenario;
window.initializeRatingsPage = loadRatingsPageSafe;

// ========== AUTO-INITIALIZATION ==========
// Auto-initialize if on ratings page (BUT SKIP if enhanced ratings system is available)
document.addEventListener('DOMContentLoaded', () => {
  // Check if we're on the ratings page
  if (window.location.pathname.includes('ratings') || 
      document.querySelector('.ratings-container') ||
      document.getElementById('received-reviews-list')) {
    
    // Wait a moment for all scripts to load, then check for enhanced system
    setTimeout(() => {
      if (window.initializeRatingsSystem) {
        console.log("🎯 Enhanced ratings system detected, skipping old initialization");
        return;
      }
      
      console.log("🎯 Detected ratings page, auto-initializing legacy version...");
      loadRatingsPageSafe();
    }, 200);
  }
});

console.log("✅ Script.js loaded successfully - All functions initialized");

// NEW NEW NEW


// ============================
// HANDLER: Accepted By Others Popup (Styled + Functional)
// ============================


function setupAcceptedPostedTaskPopup() {
  const acceptedByOthersCard = document.querySelector("#accepted-posted-task");


  if (!acceptedByOthersCard) {
    // Silently return if card not found - this is normal when not on dashboard page
    return;
  }


  if (acceptedByOthersCard.dataset.popupBound === "true") return;
  acceptedByOthersCard.dataset.popupBound = "true";


  acceptedByOthersCard.style.cursor = "pointer";
  acceptedByOthersCard.addEventListener("click", () => {
    showAcceptedByOthersPopup();
  });
}


function showAcceptedByOthersPopup() {
  const modal = document.createElement("div");
  modal.className = "popup-overlay";
  modal.innerHTML = `
    <div class="popup-content animate-fadeIn">
      <h2 class="popup-title">🤝 Your Posted Tasks Accepted by Others</h2>
      <div id="accepted-by-others-container" class="task-list-container">
        <p class="loading-text">Loading accepted tasks...</p>
      </div>
      <button class="close-popup-btn" onclick="closeAcceptedByOthersPopup()">X</button>
    </div>
  `;
  document.body.appendChild(modal);


  loadAcceptedByOthersTasks();
}


function closeAcceptedByOthersPopup() {
  const popup = document.querySelector(".popup-overlay");
  if (popup) popup.remove();
}


// ===============================
// Fetch accepted + completed tasks in 2 separate calls, then merge
// ===============================
async function fetchAcceptedByOthersTasks() {
  const user_id = localStorage.getItem("user_id");


  try {
    const [acceptedRes, completedRes] = await Promise.all([
      fetch(`http://127.0.0.1:8000/tasks/my/posted?status=accepted&limit=100`, {
        headers: {
          "Content-Type": "application/json",
          "x-user-id": user_id,
        },
      }),
      fetch(`http://127.0.0.1:8000/tasks/my/posted?status=completed&limit=100`, {
        headers: {
          "Content-Type": "application/json",
          "x-user-id": user_id,
        },
      }),
    ]);


    if (!acceptedRes.ok || !completedRes.ok) {
      throw new Error(`Failed: accepted(${acceptedRes.status}), completed(${completedRes.status})`);
    }


    const acceptedData = await acceptedRes.json();
    const completedData = await completedRes.json();


    // Index completed tasks by task_id
    const completedMap = new Map(
      (completedData.tasks || []).map(task => [task.task_id, task])
    );


    const finalTasks = [];


    // Add all completed first
    for (const [_, task] of completedMap) {
      finalTasks.push(task);
    }


    // Add accepted only if not already completed
    for (const task of acceptedData.tasks || []) {
      if (!completedMap.has(task.task_id)) {
        finalTasks.push(task);
      }
    }


    return finalTasks;
  } catch (error) {
    console.error("❌ Error fetching tasks:", error);
    return [];
  }
}




// ============================
// UPDATE COUNT IN DASHBOARD CARD (NO HTML TOUCHING)
// ============================
async function updateAcceptedStatCardCount() {
  const statCard = document.querySelector("#accepted-posted-task");
  if (!statCard) return;


  const countSpan = statCard.querySelector("span");
  if (!countSpan) return;


  const tasks = await fetchAcceptedByOthersTasks();
  countSpan.textContent = tasks.length || 0;
}


// ===============================
// Fetch ratings given by user (so we know what not to show again)
// ===============================
async function fetchMyGivenRatings() {
  const user_id = localStorage.getItem("user_id");
  try {
    const response = await fetch("http://127.0.0.1:8000/ratings/my/given", {
      headers: {
        "Content-Type": "application/json",
        "x-user-id": user_id
      }
    });
    const data = await response.json();
    return new Set(data.ratings.map(r => r.task_id));
  } catch (err) {
    console.error("❌ Error fetching given ratings:", err);
    return new Set();
  }
}


// ===============================
// Load and render tasks inside popup
// ===============================
async function loadAcceptedByOthersTasks() {
  const container = document.getElementById("accepted-by-others-container");
  container.innerHTML = "";


  const tasks = await fetchAcceptedByOthersTasks();
  const ratedTaskIds = await fetchMyGivenRatings();


  if (tasks.length === 0) {
    container.innerHTML = `<p class="no-tasks-msg">No accepted or completed tasks found that you posted.</p>`;
    return;
  }


  tasks.forEach((task) => {
    const card = document.createElement("div");
    card.className = "accepted-by-others-card animate-slideUp";
    card.dataset.taskId = task.task_id;
    card.dataset.acceptedBy = task.accepted_by || "";
    card.dataset.taskStatus = task.status;


    let buttonHTML = "";
    const isCompleted = task.status === "completed";
    const alreadyRated = ratedTaskIds.has(task.task_id);


    if (isCompleted || alreadyRated) {
      buttonHTML = `<button class="rated-task-btn done" disabled>✅ COMPLETED</button>`;
    } else {
      buttonHTML = `<button class="rate-task-btn" onclick="completeAndRate('${task.task_id}')">⭐ COMPLETE</button>`;
    }

    card.innerHTML = `
      <div class="task-card-content">
        <h3 class="task-title">${task.title}</h3>
        <p class="task-desc">${task.description || "No description available."}</p>
        <div class="task-tags">${task.tags.map(tag => `<span class="tag">${tag}</span>`).join("")}</div>
        ${buttonHTML}
      </div>
    `;
      // <p class="task-points">🪙 ${task.points || 0} pts</p> tinaggal ko to rito sa innerHTML

    container.appendChild(card);
  });
}


// ============================
// Complete + Trigger Rating
// ============================
let completingTask = false; // prevents duplicate calls

async function completeAndRate(taskId) {
  if (completingTask) return;
  completingTask = true;

  const userId = localStorage.getItem("user_id");
  if (!userId) {
    console.error("⚠️ No user_id found in localStorage.");
    completingTask = false;
    return;
  }

  try {
    const response = await fetch(`http://127.0.0.1:8000/tasks/complete/${taskId}`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "X-User-ID": userId,
      },
      body: JSON.stringify({ completed_by: userId })
    });

    const result = await response.json();

    if (!response.ok) {
      if (response.status === 409) {
        // Show the backend's full reason
        alert("⚠️ This task is already marked as completed.");
          closeAcceptedByOthersPopup();
          showAcceptedByOthersPopup();
          completingTask = false;
        return;
      }
      throw new Error(result.detail || "Failed to complete task.");
    }

    const acceptedBy = result.accepted_by || result.completed_by;
    console.log("✅ Task marked as completed.");
    openRatingPopup(taskId, acceptedBy);

  } catch (error) {
    console.error("❌ Error completing task:", error);
    alert("❌ Failed to complete the task.");
  } finally {
    completingTask = false;
  }
}



// ============================
// POPUP: Rating Stars
// ============================
function rateThisTask(taskId, acceptedBy) {
  openRatingPopup(taskId, acceptedBy);
}


function openRatingPopup(taskId, acceptedBy) {
  const modal = document.createElement("div");
  modal.className = "popup-overlay";
  modal.innerHTML = `
    <div class="popup-content animate-fadeIn rating-popup">
      <h2 class="popup-title">⭐ Rate This Task</h2>
      <p class="rating-subtext">How was the performance of the person who accepted this task?</p>
      <div class="star-rating">
        ${[1, 2, 3, 4, 5].map(i => `<span class="star" data-value="${i}">&#9733;</span>`).join("")}
      </div>
      <textarea id="rating-comment" class="comment-box" placeholder="Leave a comment (optional)"></textarea>
      <button class="submit-rating-btn">Submit Rating</button>
    </div>
  `;
  document.body.appendChild(modal);


  let selectedRating = 1;
  highlightStars(selectedRating);


  document.querySelectorAll(".star-rating .star").forEach(star => {
    star.addEventListener("mouseover", () => {
      highlightStars(parseInt(star.dataset.value));
    });


    star.addEventListener("click", () => {
      selectedRating = parseInt(star.dataset.value);
      highlightStars(selectedRating);
    });
  });


  document.querySelector(".submit-rating-btn").addEventListener("click", async () => {
    const from_user_id = localStorage.getItem("user_id");
    const commentText = document.getElementById("rating-comment").value.trim();


    const payload = {
      to_user_id: acceptedBy,
      task_id: taskId,
      rating: selectedRating,
      comment: commentText
    };


    try {
      const response = await fetch("http://127.0.0.1:8000/ratings/", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "x-user-id": from_user_id
        },
        body: JSON.stringify(payload)
      });


      const result = await response.json();


      if (!response.ok) {
        alert(`❌ Rating failed: ${result.detail || "Something went wrong."}`);
        return;
      }


      alert("✅ Successfully rated!");
      closeRatingPopup();
      closeAcceptedByOthersPopup(); // Close + refresh
      showAcceptedByOthersPopup();
    } catch (err) {
      console.error("❌ Rating submission error:", err);
      alert("An error occurred while submitting your rating.");
    }
  });
}


function highlightStars(rating) {
  document.querySelectorAll(".star-rating .star").forEach(star => {
    const value = parseInt(star.dataset.value);
    star.style.color = value <= rating ? "#ffc107" : "#ccc";
    star.style.transform = value <= rating ? "scale(1.2)" : "scale(1)";
  });
}


function closeRatingPopup() {
  const popup = document.querySelector(".popup-overlay");
  if (popup) popup.remove();
}


// ============================
// INIT
// ============================


async function initDashboardAcceptedByOthers() {
  setupAcceptedPostedTaskPopup();
  await updateAcceptedStatCardCount(); // ✅ Call to auto-update the count
}

const observerAcceptedByOthers = new MutationObserver(() => {
  initDashboardAcceptedByOthers();
});


const dashboardMain2 = document.querySelector("#dashboard-main");
if (dashboardMain2) {
  observerAcceptedByOthers.observe(dashboardMain2, {
    childList: true,
    subtree: true,
  });


  initDashboardAcceptedByOthers();
}


initDashboardAcceptedByOthers(); // Run on page load



// ============================
// HANDLER: Accepted Tasks Popup
// ============================


function setupAcceptedTasksPopup() {
  const acceptedCard = document.querySelector("#my-tasks-accepted");


  if (!acceptedCard) {
    // Silently return if card not found - this is normal when not on dashboard page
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
  closePopup(); // clean up any existing popup


  const popup = document.createElement("div");
  popup.className = "popup-overlay";
  popup.innerHTML = `
    <div class="popup-content animate-fadeIn">
      <h2 class="popup-title">✍🏻To do</h2>
      <div id="accepted-tasks-container" class="task-list-container">
        <p class="loading-text">Loading your tasks...</p>
      </div>
      <button class="close-popup-btn">×</button>
    </div>
  `;
  document.body.appendChild(popup);


  // ✅ Use popup.querySelector to always target the fresh close button
  const closeBtn = popup.querySelector(".close-popup-btn");
  closeBtn.addEventListener("click", () => {
    closePopup();
  });


  loadAcceptedTasksPopup(); // load task list inside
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


  const container = document.getElementById("accepted-tasks-container");
  if (!container) return;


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
        </div>
      `;            // tanggal rin <p class="task-points">🪙 ${task.points || 0} pts</p>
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


// ============================
// INIT: On Dashboard Load
// ============================


async function initDashboardAcceptedTasks() {
  setupAcceptedTasksPopup();


  const tasks = await fetchAcceptedTasks();
  updateAcceptedTaskCount(tasks);
}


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


initDashboardAcceptedTasks(); // Initial load




// ============================
// HANDLER: Delete Posted Task Popup
// ============================


function setupDeletePostedPopup() {
  const deleteCard = document.querySelector("#delete-posted-task");


  if (!deleteCard) {
    // Silently return if card not found - this is normal when not on dashboard page
    return;
  }


  if (deleteCard.dataset.popupBound === "true") return;
  deleteCard.dataset.popupBound = "true";


  deleteCard.style.cursor = "pointer";
  deleteCard.addEventListener("click", () => {
    showDeletePostedPopup();
  });
}


function showDeletePostedPopup() {
  const popup = document.createElement("div");
  popup.className = "popup-overlay";
  popup.innerHTML = `
    <div class="popup-content animate-fadeIn">
      <h2 class="popup-title">🗑️ Delete Posted Tasks</h2>
      <div id="delete-posted-container" class="task-list-container">
        <p class="loading-text">Loading your posted tasks...</p>
      </div>
      <button class="close-popup-btn" onclick="closePopup()">X</button>
    </div>
  `;
  document.body.appendChild(popup);


  loadDeletePostedPopup(); // Load task content
}


// ============================
// FETCH + RENDER: Posted Tasks (status=open only)
// ============================


async function fetchDeletePostedTasks() {
  const user_id = localStorage.getItem("user_id");


  try {
    const response = await fetch(`http://127.0.0.1:8000/tasks/my/posted?status=open&limit=100`, {
      method: "GET",
      headers: {
        "Content-Type": "application/json",
        "x-user-id": user_id,
      },
    });


    const data = await response.json();
    return data.tasks || [];
  } catch (error) {
    console.error("❌ Error fetching posted tasks:", error);
    return [];
  }
}


async function loadDeletePostedPopup() {
  const tasks = await fetchDeletePostedTasks();


  const container = document.getElementById("delete-posted-container");
  container.innerHTML = "";


  if (tasks.length > 0) {
    tasks.forEach((task) => {
      const card = document.createElement("div");
      card.className = "posted-task-card animate-slideUp";


      card.innerHTML = `
        <div class="task-card">
          <div class="task-info">
            <h3>${task.title}</h3>
            <p class="task-desc">${task.description || "No description"}</p>
            <div class="task-tags">
              ${task.tags && task.tags.length > 0
                ? task.tags.map(tag => `<span class="tag">${tag}</span>`).join("")
                : `<span class="tag">No tags</span>`}
            </div>
            <p class="task-location">📍 ${task.location || "No location specified"}</p>
          </div>
          <div class="task-actions">
            <button class="delete-task-btn glow-danger" onclick="confirmDeleteTask('${task.task_id}', this)">🗑️ Delete Task</button>
          </div>
        </div>
      `;      //<p class="task-points">🪙 ${task.points || 0} pts</p> tanggal
      container.appendChild(card);
    });
  } else {
    container.innerHTML = `<p class="no-tasks-msg">No open posted tasks found.</p>`;
  }
}


// ============================
// DELETE TASK
// ============================


async function confirmDeleteTask(taskId, btn) {
  const user_id = localStorage.getItem("user_id");
  const confirmed = confirm("Are you sure you want to delete this task?");


  if (!confirmed) return;


  try {
    btn.disabled = true;
    btn.textContent = "Deleting...";


    const response = await fetch(`http://127.0.0.1:8000/tasks/${taskId}`, {
      method: "DELETE",
      headers: {
        "Content-Type": "application/json",
        "x-user-id": user_id,
      },
    });


    const result = await response.json();


    if (response.ok) {
      alert("✅ Task deleted successfully.");
      loadDeletePostedPopup(); // refresh popup list
    } else {
      alert(`⚠️ Failed to delete: ${result.detail || "Unknown error"}`);
      btn.disabled = false;
      btn.textContent = "🗑️ DELETE";
    }
  } catch (error) {
    console.error("❌ Error deleting task:", error);
    alert("An unexpected error occurred while deleting the task.");
    btn.disabled = false;
    btn.textContent = "🗑️ DELETE";
  }
}


// ============================
// COMMON UTILS
// ============================


function closePopup() {
  const popup = document.querySelector(".popup-overlay");
  if (popup) popup.remove();
}


// ============================
// INIT: On Dashboard Load
// ============================


async function initDashboardDeletePosted() {
  setupDeletePostedPopup();
}


const observerDelete = new MutationObserver(() => {
  initDashboardDeletePosted();
});


const dashboardMainDelete = document.querySelector("#dashboard-main");
if (dashboardMainDelete) {
  observerDelete.observe(dashboardMainDelete, {
    childList: true,
    subtree: true,
  });


  initDashboardDeletePosted();
}


initDashboardDeletePosted(); // initial run


// NEW NEW NEW --KIER'S PART


// ============================
// HANDLER: Tasks Posted Popup
// ============================


// NEW - More flexible selector
function setupTasksPostedPopup() {
  const postedCard = document.querySelector("#tasks-posted") || 
                     document.querySelector("[data-card='tasks-posted']") ||
                     document.querySelector(".tasks-posted-card");
  
  if (!postedCard) {
    // Silently return instead of warning - normal when not on dashboard
    return;
  }
  
  if (postedCard.dataset.popupBound === "true") return;
  postedCard.dataset.popupBound = "true";
  
  postedCard.style.cursor = "pointer";
  postedCard.addEventListener("click", () => {
    showTasksPostedPopup();
  });
}


function showTasksPostedPopup() {
  const popup = document.createElement("div");
  popup.className = "popup-overlay";
  popup.innerHTML = `
    <div class="popup-content animate-fadeIn">
      <h2 class="popup-title">📝 Your Posted Tasks</h2>
      <div id="posted-tasks-container" class="task-list-container">
        <p class="loading-text">Loading your posted tasks...</p>
      </div>
      <button class="close-popup-btn" onclick="closePopup()">X</button>
    </div>
  `;
  document.body.appendChild(popup);


  loadTasksPostedPopup();
}


// ============================
// FETCH + RENDER: Tasks Posted (status=open only)
// ============================


async function fetchMyPostedTasks() {
  const user_id = localStorage.getItem("user_id");


  try {
    const response = await fetch(`http://127.0.0.1:8000/tasks/my/posted?status=open&limit=100`, {
      method: "GET",
      headers: {
        "Content-Type": "application/json",
        "x-user-id": user_id,
      },
    });


    const data = await response.json();
    return data.tasks || [];
  } catch (error) {
    console.error("❌ Error fetching posted tasks:", error);
    return [];
  }
}


async function loadTasksPostedPopup() {
  const container = document.getElementById("posted-tasks-container");
  container.innerHTML = "";


  const tasks = await fetchMyPostedTasks();


  if (tasks.length > 0) {
    tasks.forEach((task) => {
      const card = document.createElement("div");
      card.className = "posted-task-card animate-slideUp";


      card.innerHTML = `
        <div class="task-card">
          <div class="task-info">
            <h3>${task.title}</h3>
            <p class="task-desc">${task.description || "No description"}</p>
            <div class="task-tags">
              ${task.tags && task.tags.length > 0
                ? task.tags.map(tag => `<span class="tag">${tag}</span>`).join("")
                : `<span class="tag">No tags</span>`}
            </div>
            <p class="task-location">📍 ${task.location || "No location specified"}</p>
            <p class="task-time">⏰ ${task.time || "No time estimate"}</p>
            <p class="task-status">📌 Status: <strong>${task.status}</strong></p>
          </div>
        </div>
      `;        // Removed <p class="task-points">🪙 ${task.points || 0} pts</p>
      container.appendChild(card);
    });
  } else {
    container.innerHTML = `<p class="no-tasks-msg">You haven't posted any open tasks yet.</p>`;
  }
}


// ============================
// AUTO-UPDATE TASK COUNT (Top Card)
// ============================


async function updatePostedTaskCount() {
  const user_id = localStorage.getItem("user_id");
  const countElement = document.querySelector("#tasks-posted .stat-info p");


  if (!user_id || !countElement) return;


  try {
    const response = await fetch(`http://127.0.0.1:8000/tasks/my/posted?status=open&limit=100`, {
      method: "GET",
      headers: {
        "Content-Type": "application/json",
        "x-user-id": user_id,
      },
    });


    const data = await response.json();
    const count = data.tasks?.length || 0;


    countElement.textContent = count;
  } catch (error) {
    console.error("❌ Failed to fetch task count:", error);
    countElement.textContent = "0";
  }
}


// ============================
// COMMON UTILS
// ============================


function closePopup() {
  const popup = document.querySelector(".popup-overlay");
  if (popup) popup.remove();
}


// ============================
// INIT: On Dashboard Load
// ============================


async function initDashboardTasksPosted() {
  setupTasksPostedPopup();
  updatePostedTaskCount(); // update count on load
}


const observerPosted = new MutationObserver(() => {
  initDashboardTasksPosted();
});


const dashboardMainPosted = document.querySelector("#dashboard-main");
if (dashboardMainPosted) {
  observerPosted.observe(dashboardMainPosted, {
    childList: true,
    subtree: true,
  });


  initDashboardTasksPosted();
}


initDashboardTasksPosted(); // initial run


// OPTIONAL: Auto-refresh the count every 30s
// setInterval(updatePostedTaskCount, 30000);


// ============================
// HANDLER: My Completed Tasks Popup
// ============================


// NEW - More flexible selector
function setupMyCompletedTasksPopup() {
  const completedCard = document.querySelector("#my-completed-tasks") ||
                        document.querySelector("[data-card='my-completed-tasks']") ||
                        document.querySelector(".my-completed-tasks-card");
  
  if (!completedCard) {
    // Silently return instead of warning - normal when not on dashboard
    return;
  }
  
  if (completedCard.dataset.popupBound === "true") return;
  completedCard.dataset.popupBound = "true";
  
  completedCard.style.cursor = "pointer";
  completedCard.addEventListener("click", () => {
    showMyCompletedTasksPopup();
  });
}


function showMyCompletedTasksPopup() {
  const popup = document.createElement("div");
  popup.className = "popup-overlay";
  popup.innerHTML = `
    <div class="popup-content animate-fadeIn">
      <h2 class="popup-title">✅ Your Posted Tasks that are completed</h2>
      <div id="completed-tasks-container" class="task-list-container">
        <p class="loading-text">Loading your completed tasks...</p>
      </div>
      <button class="close-popup-btn" onclick="closePopup()">X</button>
    </div>
  `;
  document.body.appendChild(popup);


  loadMyCompletedTasksPopup();
}


// ============================
// FETCH: My Completed Tasks
// ============================


async function fetchMyCompletedTasks() {
  const user_id = localStorage.getItem("user_id");


  try {
    const response = await fetch(`http://127.0.0.1:8000/tasks/my/posted?status=completed&limit=100`, {
      method: "GET",
      headers: {
        "Content-Type": "application/json",
        "x-user-id": user_id,
      },
    });


    const data = await response.json();
    return data.tasks || [];
  } catch (error) {
    console.error("❌ Error fetching completed tasks:", error);
    return [];
  }
}


// ============================
// FETCH: Ratings for a Task
// ============================


async function fetchRatingForTask(task_id) {
  const user_id = localStorage.getItem("user_id");


  try {
    const response = await fetch(`http://127.0.0.1:8000/ratings/task/${task_id}?limit=10`, {
      method: "GET",
      headers: {
        "Content-Type": "application/json",
        "x-user-id": user_id,
      },
    });


    const data = await response.json();
    const givenRating = data.ratings.find(r => r.from_user_id === user_id);
    return givenRating ? givenRating.rating : null;
  } catch (error) {
    console.error(`❌ Error fetching rating for task ${task_id}:`, error);
    return null;
  }
}


// ============================
// LOAD + RENDER Completed Tasks with Per-Task Rating
// ============================


async function loadMyCompletedTasksPopup() {
  const container = document.getElementById("completed-tasks-container");
  container.innerHTML = "";


  const tasks = await fetchMyCompletedTasks();


  if (tasks.length > 0) {
    for (const task of tasks) {
      const rating = await fetchRatingForTask(task.task_id);
      const stars = rating
        ? "⭐".repeat(rating) + "☆".repeat(5 - rating)
        : `<span class="no-rating">No rating given</span>`;


      const card = document.createElement("div");
      card.className = "completed-task-card animate-slideUp";


      card.innerHTML = `
        <div class="task-card">
          <div class="task-info">
            <h3>${task.title}</h3>
            <p class="task-desc">${task.description || "No description"}</p>
            <p class="task-status">✅ Status: <strong>${task.status}</strong></p>
          </div>
          <div class="task-rating" style="text-align: right; font-size: 1.2rem; margin-top: 0.5rem;">
            ${stars}
          </div>
        </div>
      `;
      container.appendChild(card);
    }
  } else {
    container.innerHTML = `<p class="no-tasks-msg">You haven’t completed any tasks yet.</p>`;
  }
}


// ============================
// AUTO-UPDATE TASK COUNT (Top Card)
// ============================


async function updateMyCompletedTaskCount() {
  const user_id = localStorage.getItem("user_id");
  const countElement = document.querySelector("#my-completed-tasks .stat-info p");


  if (!user_id || !countElement) return;


  try {
    const response = await fetch(`http://127.0.0.1:8000/tasks/my/posted?status=completed&limit=100`, {
      method: "GET",
      headers: {
        "Content-Type": "application/json",
        "x-user-id": user_id,
      },
    });


    const data = await response.json();
    const count = data.tasks?.length || 0;


    countElement.textContent = count;
  } catch (error) {
    console.error("❌ Failed to fetch completed task count:", error);
    countElement.textContent = "0";
  }
}

// ========== ENHANCED VALIDATION FUNCTIONS ==========

function validateName(inputElement, errorElement) {
  const value = inputElement.value.trim();
  // Allow letters, spaces, hyphens, apostrophes, and periods
  const isValid = /^[a-zA-Z\s\-'\.]+$/.test(value) && value.length >= 2;

  inputElement.classList.toggle("input-error", !isValid);
  errorElement.classList.toggle("hidden", isValid);

  return isValid;
}

function validatePUPEmail(emailInput, errorElement) {
  const emailValue = emailInput.value.trim();
  const isValid = emailValue.endsWith("@iskolarngbayan.pup.edu.ph") && 
                  emailValue.length > "@iskolarngbayan.pup.edu.ph".length;

  emailInput.classList.toggle("input-error", !isValid);
  errorElement.classList.toggle("hidden", isValid);

  return isValid;
}

function validateSelect(selectElement, errorElement) {
  const isValid = selectElement.value !== "";
  
  selectElement.classList.toggle("input-error", !isValid);
  errorElement.classList.toggle("hidden", isValid);
  
  return isValid;
}

function validateProgram(inputElement, errorElement) {
  const value = inputElement.value.trim();
  const isValid = value.length >= 2 && value.length <= 100;
  
  inputElement.classList.toggle("input-error", !isValid);
  errorElement.classList.toggle("hidden", isValid);
  
  return isValid;
}

function validateSkillsOffered(skillsArray, errorElement) {
  const isValid = skillsArray.length >= 1 && skillsArray.length <= 10;
  
  errorElement.classList.toggle("hidden", isValid);
  
  return isValid;
}

// ========== ENHANCED EMAIL CHECKING ==========
async function checkEmailExists(email) {
  try {
    const response = await fetch(`${API_BASE_URL_URL}/users/by-email/${encodeURIComponent(email)}`, {
      method: 'GET',
      headers: {
        'Content-Type': 'application/json'
      }
    });

    if (response.status === 404) {
      // Email doesn't exist, which is good for signup
      return false;
    } else if (response.ok) {
      // Email exists
      return true;
    } else {
      // Other error, assume email doesn't exist
      return false;
    }
  } catch (error) {
    console.error('Error checking email:', error);
    // On error, assume email doesn't exist to allow signup
    return false;
  }
}

// ========== ENHANCED USER CREATION ==========
async function createUserAccount(userData) {
  try {
    console.log('Creating user account with data:', userData);
    
    const response = await fetch(`${API_BASE_URL_URL}/users/`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json'
      },
      body: JSON.stringify(userData)
    });

    if (!response.ok) {
      const errorData = await response.json().catch(() => ({}));
      throw new Error(errorData.detail || `Account creation failed with status ${response.status}`);
    }

    const newUser = await response.json();
    console.log('✅ Account created successfully:', newUser);
    
    return newUser;
  } catch (error) {
    console.error('❌ Account creation failed:', error);
    throw error;
  }
}

// ========== PROGRAM SUGGESTIONS ==========
const COMMON_PROGRAMS = [
  // Engineering
  "BS Civil Engineering",
  "BS Computer Engineering", 
  "BS Electrical Engineering",
  "BS Electronics Engineering",
  "BS Industrial Engineering",
  "BS Mechanical Engineering",
  "BS Mining Engineering",
  "BS Geodetic Engineering",
  
  // Computer Science
  "BS Computer Science",
  "BS Information Technology",
  "BS Information Systems",
  
  // Business
  "BS Accountancy",
  "BS Business Administration",
  "BS Entrepreneurship",
  "BS Marketing Management",
  "BS Human Resource Management",
  
  // Liberal Arts
  "BA Communication Research",
  "BA English Language Studies",
  "BA Journalism",
  "BA Literature",
  "AB Psychology",
  
  // Science
  "BS Biology",
  "BS Chemistry", 
  "BS Physics",
  "BS Mathematics",
  "BS Statistics",
  
  // Architecture
  "BS Architecture",
  "BS Interior Design"
];

function setupProgramAutocomplete() {
  const programInput = document.getElementById('program');
  if (!programInput) return;

  let suggestionsDiv = null;

  programInput.addEventListener('input', function() {
    const value = this.value.toLowerCase();
    
    // Remove existing suggestions
    if (suggestionsDiv) {
      suggestionsDiv.remove();
      suggestionsDiv = null;
    }

    if (value.length < 2) return;

    const matches = COMMON_PROGRAMS.filter(program => 
      program.toLowerCase().includes(value)
    ).slice(0, 5); // Show max 5 suggestions

    if (matches.length > 0) {
      suggestionsDiv = document.createElement('div');
      suggestionsDiv.className = 'program-suggestions';
      suggestionsDiv.style.cssText = `
        position: absolute;
        top: 100%;
        left: 0;
        right: 0;
        background: white;
        border: 1px solid #cfd4e0;
        border-top: none;
        border-radius: 0 0 8px 8px;
        box-shadow: 0 2px 8px rgba(0,0,0,0.1);
        z-index: 100;
        max-height: 200px;
        overflow-y: auto;
      `;

      matches.forEach(program => {
        const suggestionItem = document.createElement('div');
        suggestionItem.textContent = program;
        suggestionItem.style.cssText = `
          padding: 10px 12px;
          cursor: pointer;
          border-bottom: 1px solid #f0f0f0;
        `;
        
        suggestionItem.addEventListener('mouseenter', function() {
          this.style.backgroundColor = '#f5f5f5';
        });
        
        suggestionItem.addEventListener('mouseleave', function() {
          this.style.backgroundColor = 'white';
        });
        
        suggestionItem.addEventListener('click', function() {
          programInput.value = program;
          suggestionsDiv.remove();
          suggestionsDiv = null;
        });
        
        suggestionsDiv.appendChild(suggestionItem);
      });

      // Create a wrapper div around the input for proper positioning
      let inputWrapper = programInput.parentNode.querySelector('.program-input-wrapper');
      if (!inputWrapper) {
        inputWrapper = document.createElement('div');
        inputWrapper.className = 'program-input-wrapper';
        inputWrapper.style.cssText = `
          position: relative;
          display: inline-block;
          width: 100%;
        `;
        
        // Wrap the input element
        programInput.parentNode.insertBefore(inputWrapper, programInput);
        inputWrapper.appendChild(programInput);
      }
      
      inputWrapper.appendChild(suggestionsDiv);
    }
  });

  // Close suggestions when clicking outside
  document.addEventListener('click', function(e) {
    if (suggestionsDiv && !programInput.contains(e.target) && !suggestionsDiv.contains(e.target)) {
      suggestionsDiv.remove();
      suggestionsDiv = null;
    }
  });
}

// ========== COMMON SKILLS SUGGESTIONS ==========
const COMMON_SKILLS = [
  // Programming & Tech
  "JavaScript", "Python", "Java", "C++", "HTML/CSS", "React", "Node.js", 
  "PHP", "SQL", "Database Design", "Web Development", "Mobile Development",
  "UI/UX Design", "Graphic Design", "Video Editing", "AutoCAD", "Photoshop",
  
  // Academic Skills
  "Mathematics", "Statistics", "Physics", "Chemistry", "Biology",
  "Research Writing", "Essay Writing", "Presentation Skills", "Public Speaking",
  "English Tutoring", "Filipino", "Spanish", "Report Writing",
  
  // Business & Finance
  "Accounting", "Bookkeeping", "Financial Analysis", "Business Plan Writing",
  "Marketing", "Social Media Management", "Project Management", "Excel",
  
  // Creative Skills
  "Drawing", "Painting", "Digital Art", "Photography", "Music Production",
  "Guitar", "Piano", "Singing", "Creative Writing", "Poetry",
  
  // Engineering Skills
  "Circuit Design", "3D Modeling", "Technical Drawing", "MATLAB", "Solidworks",
  "Arduino Programming", "Electronics", "Mechanical Design",
  
  // Soft Skills
  "Leadership", "Team Management", "Communication", "Problem Solving",
  "Critical Thinking", "Time Management", "Event Planning", "Mentoring"
];

function setupSkillsAutocomplete(inputId, skillsArray) {
  const skillInput = document.getElementById(inputId);
  if (!skillInput) return;

  let suggestionsDiv = null;

  skillInput.addEventListener('input', function() {
    const value = this.value.toLowerCase().trim();
    
    // Remove existing suggestions
    if (suggestionsDiv) {
      suggestionsDiv.remove();
      suggestionsDiv = null;
    }

    if (value.length < 1) return;

    // Filter skills that aren't already added and match input
    const matches = COMMON_SKILLS.filter(skill => 
      skill.toLowerCase().includes(value) && 
      !skillsArray.some(existing => existing.toLowerCase() === skill.toLowerCase())
    ).slice(0, 5);

    if (matches.length > 0) {
      suggestionsDiv = document.createElement('div');
      suggestionsDiv.className = 'skill-suggestions';
      suggestionsDiv.style.cssText = `
        position: absolute;
        top: 100%;
        left: 0;
        right: 0;
        background: white;
        border: 1px solid #cfd4e0;
        border-top: none;
        border-radius: 0 0 8px 8px;
        box-shadow: 0 2px 8px rgba(0,0,0,0.1);
        z-index: 100;
        max-height: 150px;
        overflow-y: auto;
      `;

      matches.forEach(skill => {
        const suggestionItem = document.createElement('div');
        suggestionItem.textContent = skill;
        suggestionItem.style.cssText = `
          padding: 8px 12px;
          cursor: pointer;
          font-size: 0.9rem;
          border-bottom: 1px solid #f0f0f0;
        `;
        
        suggestionItem.addEventListener('mouseenter', function() {
          this.style.backgroundColor = '#f5f5f5';
        });
        
        suggestionItem.addEventListener('mouseleave', function() {
          this.style.backgroundColor = 'white';
        });
        
        suggestionItem.addEventListener('click', function() {
          const type = inputId === 'skillsOffered' ? 'offered' : 'wanted';
          addSkill(type, skill);
          skillInput.value = '';
          suggestionsDiv.remove();
          suggestionsDiv = null;
        });
        
        suggestionsDiv.appendChild(suggestionItem);
      });

      // Make input container relative
      const container = skillInput.closest('.skills-input-container');
      container.style.position = 'relative';
      container.appendChild(suggestionsDiv);
    }
  });

  // Close suggestions when clicking outside
  document.addEventListener('click', function(e) {
    if (suggestionsDiv && !skillInput.contains(e.target) && !suggestionsDiv.contains(e.target)) {
      suggestionsDiv.remove();
      suggestionsDiv = null;
    }
  });
}

// ========== ENHANCED FORM INITIALIZATION ==========
document.addEventListener('DOMContentLoaded', function() {
  // Setup program autocomplete
  setupProgramAutocomplete();
  
  // Setup skills autocomplete
  if (typeof skillsOffered !== 'undefined') {
    setupSkillsAutocomplete('skillsOffered', skillsOffered);
  }
  
  // Email validation on blur
  // Email validation on blur
  const emailInput = document.getElementById('email');
  const emailExistsError = document.getElementById('email-exists');
  
  if (emailInput) {
    emailInput.addEventListener('blur', async function() {
      const email = this.value.trim();
      const emailError = document.getElementById('email-error');
      if (email && emailError && validatePUPEmail(this, emailError)) {
        try {
          const exists = await checkEmailExists(email);
          if (exists && emailExistsError) {
            emailExistsError.classList.remove('hidden');
            this.classList.add('input-error');
          } else if (emailExistsError) {
            emailExistsError.classList.add('hidden');
            this.classList.remove('input-error');
          }
        } catch (error) {
          console.warn('Could not check email existence:', error);
        }
      }
    });
  }
  
  // Real-time validation for program input
  const programInput = document.getElementById('program');
  const programError = document.getElementById('program-error');
  
  if (programInput && programError) {
    programInput.addEventListener('input', function() {
      validateProgram(this, programError);
    });
  }
  
  // Skills counter
  // Skills counter
  function updateSkillsCounter() {
    // Ensure global variables exist
    if (typeof window.skillsOffered === 'undefined') {
      window.skillsOffered = [];
    }
    if (typeof window.skillsWanted === 'undefined') {
      window.skillsWanted = [];
    }
    
    const offeredCount = window.skillsOffered ? window.skillsOffered.length : 0;
    const wantedCount = window.skillsWanted ? window.skillsWanted.length : 0;
    
    // Update skills offered counter
    const offeredLabel = document.querySelector('label[for="skillsOffered"]');
    if (offeredLabel) {
      offeredLabel.textContent = `Skills You Can Teach/Help With (${offeredCount}/10)`;
    }
    
    // Update skills wanted counter  
    const wantedLabel = document.querySelector('label[for="skillsWanted"]');
    if (wantedLabel) {
      wantedLabel.textContent = `Skills You Want to Learn (${wantedCount}/10) - Optional`;
    }
  }
  
  // Override the global addSkill function to include counter updates
  const originalAddSkill = window.addSkill;
  window.addSkill = function(type, skill) {
    if (originalAddSkill) {
      const result = originalAddSkill(type, skill);
      updateSkillsCounter();
      return result;
    }
  };
  
  // Override the global removeSkill function
  const originalRemoveSkill = window.removeSkill;
  window.removeSkill = function(type, skill) {
    if (originalRemoveSkill) {
      const result = originalRemoveSkill(type, skill);
      updateSkillsCounter();
      return result;
    }
  };
  
  // Initial counter update
  // Replace with:
  if (typeof updateSkillsCounter === 'function') {
    updateSkillsCounter();
}
});

// ========== ENHANCED ERROR HANDLING ==========
function showFieldError(fieldId, message) {
  const field = document.getElementById(fieldId);
  const errorElement = document.getElementById(`${fieldId}-error`);
  
  if (field && errorElement) {
    field.classList.add('input-error');
    errorElement.textContent = message;
    errorElement.classList.remove('hidden');
  }
}

function clearFieldError(fieldId) {
  const field = document.getElementById(fieldId);
  const errorElement = document.getElementById(`${fieldId}-error`);
  
  if (field && errorElement) {
    field.classList.remove('input-error');
    errorElement.classList.add('hidden');
  }
}

function clearAllErrors() {
  document.querySelectorAll('.error-msg').forEach(el => el.classList.add('hidden'));
  document.querySelectorAll('input, select').forEach(el => el.classList.remove('input-error'));
}

// ========== ENHANCED LOADING STATES ==========
function setButtonLoading(buttonId, isLoading, loadingText = 'Loading...') {
  const button = document.getElementById(buttonId);
  if (!button) return;
  
  if (isLoading) {
    button.disabled = true;
    button.dataset.originalText = button.textContent;
    button.textContent = loadingText;
    button.style.opacity = '0.7';
  } else {
    button.disabled = false;
    button.textContent = button.dataset.originalText || 'Submit';
    button.style.opacity = '1';
  }
}

// ========== FORM PERSISTENCE ==========
function saveFormProgress() {
  const formData = {
    firstName: document.getElementById('firstName')?.value || '',
    lastName: document.getElementById('lastName')?.value || '',
    email: document.getElementById('email')?.value || '',
    branch: document.getElementById('branch')?.value || '',
    program: document.getElementById('program')?.value || '',
    yearLevel: document.getElementById('yearLevel')?.value || '',
    skillsOffered: skillsOffered,
    skillsWanted: skillsWanted,
    timestamp: new Date().toISOString()
  };
  
  localStorage.setItem('signup_progress', JSON.stringify(formData));
}

function loadFormProgress() {
  try {
    const saved = localStorage.getItem('signup_progress');
    if (!saved) return false;
    
    const formData = JSON.parse(saved);
    
    // Check if data is recent (within 1 hour)
    const savedTime = new Date(formData.timestamp);
    const hourAgo = new Date(Date.now() - 60 * 60 * 1000);
    
    if (savedTime < hourAgo) {
      localStorage.removeItem('signup_progress');
      return false;
    }
    
    // Restore form fields
    document.getElementById('firstName').value = formData.firstName || '';
    document.getElementById('lastName').value = formData.lastName || '';
    document.getElementById('email').value = formData.email || '';
    document.getElementById('branch').value = formData.branch || '';
    document.getElementById('program').value = formData.program || '';
    document.getElementById('yearLevel').value = formData.yearLevel || '';
    
    // Restore skills
    skillsOffered.length = 0;
    skillsWanted.length = 0;
    skillsOffered.push(...(formData.skillsOffered || []));
    skillsWanted.push(...(formData.skillsWanted || []));
    
    // Rebuild skills UI
    rebuildSkillsUI();
    
    return true;
    
  } catch (error) {
    console.warn('Could not load form progress:', error);
    localStorage.removeItem('signup_progress');
    return false;
  }
}

function rebuildSkillsUI() {
  // Rebuild offered skills
  const offeredContainer = document.getElementById('skillsOfferedList');
  offeredContainer.innerHTML = '';
  skillsOffered.forEach(skill => {
    const skillTag = createSkillTag('offered', skill);
    offeredContainer.appendChild(skillTag);
  });
  
  // Rebuild wanted skills
  const wantedContainer = document.getElementById('skillsWantedList');
  wantedContainer.innerHTML = '';
  skillsWanted.forEach(skill => {
    const skillTag = createSkillTag('wanted', skill);
    wantedContainer.appendChild(skillTag);
  });
}

function createSkillTag(type, skill) {
  const skillTag = document.createElement('div');
  skillTag.className = 'skill-tag';
  skillTag.innerHTML = `
    <span>${skill}</span>
    <button type="button" onclick="removeSkill('${type}', '${skill}')">&times;</button>
  `;
  return skillTag;
}

function clearFormProgress() {
  localStorage.removeItem('signup_progress');
}

// ========== AUTO-SAVE FORM PROGRESS ==========
document.addEventListener('DOMContentLoaded', function() {
  // Load saved progress
  loadFormProgress();
  
  // Auto-save on input changes
  const formElements = ['firstName', 'lastName', 'email', 'branch', 'program', 'yearLevel'];
  
  formElements.forEach(elementId => {
    const element = document.getElementById(elementId);
    if (element) {
      element.addEventListener('input', debounce(saveFormProgress, 1000));
      element.addEventListener('change', saveFormProgress);
    }
  });
});

// Utility function for debouncing
function debounce(func, wait) {
  let timeout;
  return function executedFunction(...args) {
    const later = () => {
      clearTimeout(timeout);
      func(...args);
    };
    clearTimeout(timeout);
    timeout = setTimeout(later, wait);
  };
}


// ============================
// INIT: On Dashboard Load
// ============================


async function initDashboardMyCompletedTasks() {
  setupMyCompletedTasksPopup();
  updateMyCompletedTaskCount();
}


const observerCompleted = new MutationObserver(() => {
  initDashboardMyCompletedTasks();
});


const dashboardMainCompleted = document.querySelector("#dashboard-main");
if (dashboardMainCompleted) {
  observerCompleted.observe(dashboardMainCompleted, {
    childList: true,
    subtree: true,
  });


  initDashboardMyCompletedTasks();
}


initDashboardMyCompletedTasks(); // initial run



// ========== GLOBAL FUNCTIONS FOR RATINGS INTEGRATION ==========
// Make authentication functions available globally for ratings page
window.getAuthHeaders = getAuthHeaders;
window.API_BASE_URL_URL = API_BASE_URL_URL;


// ========== END OF SCRIPT ==========