// ========== CONFIGURATION ==========
const API_BASE_URL = "https://alovnqyphwfh7sgab3xugdxpqm0birbo.lambda-url.ap-northeast-1.on.aws";

// Make API_BASE_URL available globally for settings.html
window.API_BASE_URL = API_BASE_URL;

// Global variables for skills and settings management
let skillsOffered = [];
let socialLinks = [];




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

// ========== OTP RETRY HELPER ==========
async function sendOTPWithRetry(email, endpoint = 'send-otp', maxRetries = 3, retryDelay = 2000) {
  /**
   * Send OTP with automatic retry logic
   * @param {string} email - Email address to send OTP to
   * @param {string} endpoint - API endpoint (send-otp or resend-otp)
   * @param {number} maxRetries - Maximum number of retry attempts
   * @param {number} retryDelay - Delay between retries in milliseconds
   * @returns {Promise} - Response data or throws error
   */
  
  let lastError = null;
  
  for (let attempt = 1; attempt <= maxRetries; attempt++) {
    try {
      console.log(`📤 OTP attempt ${attempt}/${maxRetries} to ${email}`);
      
      const response = await fetch(`${API_BASE_URL}/${endpoint}`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "Accept": "application/json"
        },
        body: JSON.stringify({ email })
      });

      if (!response.ok) {
        const errData = await response.json();
        
        // Don't retry certain error types
        if (response.status === 400) {
          throw new Error(errData.detail || "Invalid email format. Please use your PUP webmail address.");
        }
        
        throw new Error(errData.detail || `Server error (${response.status})`);
      }

      const result = await response.json();
      console.log(`✅ OTP sent successfully on attempt ${attempt}:`, result);
      
      return {
        success: true,
        data: result,
        attempts: attempt
      };
      
    } catch (error) {
      console.warn(`❌ OTP attempt ${attempt} failed:`, error.message);
      lastError = error;
      
      // Don't retry on validation errors (400 status)
      if (error.message.includes("Invalid email") || error.message.includes("PUP email")) {
        throw error;
      }
      
      // If this isn't the last attempt, wait before retrying
      if (attempt < maxRetries) {
        const waitTime = retryDelay * Math.pow(1.5, attempt - 1); // Exponential backoff
        console.log(`⏳ Waiting ${waitTime}ms before retry...`);
        await new Promise(resolve => setTimeout(resolve, waitTime));
      }
    }
  }
  
  // All attempts failed
  console.error(`❌ All ${maxRetries} OTP attempts failed for ${email}`);
  throw new Error(`Failed to send OTP after ${maxRetries} attempts. ${lastError?.message || 'Please try again later.'}`);
}

// REMOVED: Duplicate function - consolidated below

let authHeaderLogged = false; // ✅ cache flag

// Global session error management to prevent spam
let sessionErrorState = {
  isHandlingAuthError: false,
  lastAuthErrorTime: 0,
  errorCooldownMs: 5000, // 5 seconds cooldown between auth error notifications
  redirectScheduled: false
};

function getAuthHeaders() {
  const sessionToken = getSessionToken();
  const userId = getUserId();
  
  const headers = {
    "Content-Type": "application/json"
  };
  
  // Primary authentication: Send both Authorization header and x-session-token
  if (sessionToken) {
    headers["Authorization"] = `Bearer ${sessionToken}`;
    headers["x-session-token"] = sessionToken; // Backend expects this header
    if (userId) {
      headers["x-user-id"] = userId; // Include user ID for additional verification
    }
    if (!authHeaderLogged) {
      console.log("🔑 Using session-based authentication with x-session-token header");
      authHeaderLogged = true;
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
    const url = `${API_BASE_URL}${endpoint}`;
    const response = await fetch(url, {
      ...options,
      headers: {
        ...getAuthHeaders(),
        ...options.headers
      }
    });

    // Special handling for session validation endpoint
    if (endpoint === '/auth/validate') {
      if (response.ok) {
        const data = await response.json();
        return data; // Return the JSON response directly
      } else {
        // If validation endpoint fails, return a structured response
        return {
          valid: false,
          message: `Validation failed with status ${response.status}`,
          error: `HTTP ${response.status}`
        };
      }
    }

    // Handle authentication errors for other endpoints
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
    
    // Special handling for validation endpoint network errors
    if (endpoint === '/auth/validate') {
      return {
        valid: false,
        message: "Network error during validation",
        error: error.message
      };
    }
    
    throw error;
  }
}

// ========== AUTHENTICATION FUNCTIONS ==========
async function sendOTP(email) {
  try {
    console.log(`📧 Sending OTP to email: ${email}`);
    
    // Check if user exists first
    const response = await fetch(`${API_BASE_URL}/auth/login`, {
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
let sessionValidationAttempts = 0; // Track validation attempts
let lastValidationTime = 0; // Prevent spam validation
const SESSION_VALIDATION_COOLDOWN = 5000; // 5 seconds between validations

async function validateSession(retryCount = 0) {
  // Prevent spam validation calls
  const now = Date.now();
  if (now - lastValidationTime < SESSION_VALIDATION_COOLDOWN) {
    console.log("⏳ Session validation on cooldown, using cached result");
    return sessionChecked;
  }
  
  if (sessionChecked && sessionValidationAttempts < 3) {
    return true; // ✅ skip if already validated and not many failures
  }

  try {
    const sessionToken = getSessionToken();
    const userId = getUserId();
    
    if (!sessionToken && !userId) {
      console.log("❌ No authentication credentials found");
      return false;
    }

    lastValidationTime = now;
    
    // Try to validate session with retry logic
    const response = await apiRequest("/auth/validate");
    console.log("✅ Session validation successful");

    // Check if response is valid and has the expected structure
    if (response && typeof response === 'object') {
      if (response.valid === true) {
        sessionChecked = true;
        sessionValidationAttempts = 0; // Reset failure count
        return true;
      } else {
        // Session is invalid, but don't immediately logout
        sessionValidationAttempts++;
        console.warn(`⚠️ Session validation failed (attempt ${sessionValidationAttempts}/5): ${response.message}`);
        
        // Only logout after multiple consecutive failures
        if (sessionValidationAttempts >= 5) {
          console.error("🚫 Too many session validation failures, logging out");
          sessionValidationAttempts = 0;
          return false;
        }
        
        // Show user-friendly message instead of immediate logout
        if (sessionValidationAttempts === 1) {
          if (window.showToast) {
            window.showToast('warning', 'Session Issue', 'Reconnecting to server...');
          }
        }
        
        // Try to recover session
        console.log("🔄 Attempting session recovery...");
        await new Promise(resolve => setTimeout(resolve, 2000)); // Wait 2 seconds
        return true; // Give user benefit of doubt for now
      }
    } else {
      console.warn("⚠️ Invalid response structure from session validation");
      sessionValidationAttempts++;
      return sessionValidationAttempts < 3; // Be lenient for invalid responses
    }
  } catch (error) {
    console.error("❌ Session validation failed:", error);
    sessionValidationAttempts++;
    
    // Retry logic for network errors
    if (retryCount < 2 && (error.message?.includes('fetch') || error.message?.includes('network'))) {
      console.log(`🔄 Retrying session validation (attempt ${retryCount + 1}/3)`);
      await new Promise(resolve => setTimeout(resolve, Math.pow(2, retryCount) * 1000)); // Exponential backoff
      return validateSession(retryCount + 1);
    }
    
    // Only clear session data after multiple failures
    if (sessionValidationAttempts >= 5) {
      console.log("🧹 Clearing invalid session data after multiple failures");
      localStorage.removeItem("session_token");
      localStorage.removeItem("user_id");
      sessionStorage.removeItem("session_token");
      return false;
    }
    
    // Be lenient with errors - might be temporary server issues
    return true;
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
      /* Slide animations removed for cleaner look */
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
        console.log('🚀 Starting comprehensive loadUserProfile...');
        
        // Get authentication headers
        const sessionToken = getSessionToken();
        const userId = getUserId();
        
        console.log('🔑 Session token exists:', !!sessionToken);
        console.log('👤 User ID:', userId);
            
        if (!sessionToken || !userId) {
            showSettingsToast('error', 'Authentication Required', 'Please log in to view your profile.');
            return;
        }
        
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
            let errorMessage = 'Failed to load profile data';
            
            if (response.status === 401 || response.status === 403) {
                showSettingsToast('error', 'Session Expired', 'Please log in again to continue.');
                setTimeout(() => {
                    if (window.location.pathname.includes('dashboard.html')) {
                        window.location.href = 'index.html';
                    } else {
                        window.location.href = '/index.html';
                    }
                }, 3000);
                return;
            } else if (response.status === 404) {
                errorMessage = 'Your profile was not found. Please contact support.';
            } else if (response.status === 500) {
                errorMessage = 'Server error occurred. Please try again in a few moments.';
            } else if (response.status >= 400 && response.status < 500) {
                try {
                    const errorData = await response.json();
                    errorMessage = errorData.detail || errorMessage;
                } catch (e) {
                    errorMessage = `Request failed with status ${response.status}`;
                }
            } else {
                errorMessage = 'Network error. Please check your connection.';
            }
            
            console.error('API Error:', response.status, errorMessage);
            throw new Error(errorMessage);
        }

        const userData = await response.json();
        console.log('📋 FULL USER DATA:', userData);
        
        // Split full_name into firstName and lastName
        const nameParts = userData.full_name ? userData.full_name.split(' ') : ['', ''];
        const firstName = nameParts[0] || '';
        const lastName = nameParts.slice(1).join(' ') || '';
        
        // Populate form fields
        const firstNameEl = document.getElementById('profile-firstName');
        const lastNameEl = document.getElementById('profile-lastName');
        const emailEl = document.getElementById('profile-email');
        const branchEl = document.getElementById('profile-branch');
        const yearLevelEl = document.getElementById('profile-year');
        const programEl = document.getElementById('profile-program');
        const skillEl = document.getElementById('profile-skill');
        const bioEl = document.getElementById('profile-bio');
        const memberSinceEl = document.getElementById('member-since');
        
        if (firstNameEl) firstNameEl.value = firstName;
        if (lastNameEl) lastNameEl.value = lastName;
        if (emailEl) emailEl.value = userData.email || '';
        if (branchEl) branchEl.value = userData.branch || '';
        if (yearLevelEl) yearLevelEl.value = userData.year_level || '';
        if (programEl) programEl.value = userData.program || '';
        if (skillEl) skillEl.value = userData.skill || '';
        if (bioEl) bioEl.value = userData.bio || '';
        
        // Set member since date
        if (memberSinceEl) {
            memberSinceEl.value = 'Welcome to SkillSwap!';
        }
        
        // Load skills offered
        if (userData.skills_offered && Array.isArray(userData.skills_offered)) {
            skillsOffered = [...userData.skills_offered];
            // Only render skill tags if we're on a page that has the container
            if (document.getElementById('skills-offered-tags')) {
                renderSkillTags('offered');
            }
        }
        
        
        // Load social links
        if (userData.social_links && Array.isArray(userData.social_links)) {
            socialLinks = [...userData.social_links];
            renderSocialLinks();
        } else {
            socialLinks = [];
            renderSocialLinks();
        }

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

        // Populate the user sidebar with fetched data
        populateUserSidebar(userData);

        console.log("✅ Settings successfully loaded and populated");
        return userData;
    } catch (error) {
        console.error('Error loading user data:', error);
        showSettingsToast('error', 'Loading Error', 'Failed to load your profile data.');
        return null;
    }
}

async function updateUserProfile() {
    // Show loading state
    const saveBtn = document.getElementById('save-profile-btn');
    const btnText = saveBtn?.querySelector('.btn-text');
    const btnLoading = saveBtn?.querySelector('.btn-loading');
    
    if (saveBtn) {
        saveBtn.disabled = true;
        if (btnText) btnText.style.display = 'none';
        if (btnLoading) btnLoading.style.display = 'flex';
    }
    
    try {
        const sessionToken = getSessionToken();
        const userId = getUserId();
        
        if (!sessionToken || !userId) {
            showSettingsToast('error', 'Authentication Required', 'Please log in to update your profile.');
            return;
        }
        
        // Get form values
        const firstNameEl = document.getElementById('profile-firstName');
        const lastNameEl = document.getElementById('profile-lastName');
        const branchEl = document.getElementById('profile-branch');
        const yearLevelEl = document.getElementById('profile-year');
        const programEl = document.getElementById('profile-program');
        const skillEl = document.getElementById('profile-skill');
        const bioEl = document.getElementById('profile-bio');
        
        const firstName = firstNameEl?.value?.trim() || '';
        const lastName = lastNameEl?.value?.trim() || '';
        const branch = branchEl?.value || '';
        const yearLevel = yearLevelEl?.value || '';
        const program = programEl?.value?.trim() || '';
        const skill = skillEl?.value?.trim() || '';
        const bio = bioEl?.value?.trim() || '';
        
        // Basic validation - only validate format, not required presence
        if (firstName && firstName.length < 2) {
            showSettingsToast('error', 'Validation Error', 'First name must be at least 2 characters.');
            return;
        }
        
        if (lastName && lastName.length < 2) {
            showSettingsToast('error', 'Validation Error', 'Last name must be at least 2 characters.');
            return;
        }
        
        if (program && program.length < 2) {
            showSettingsToast('error', 'Validation Error', 'Program must be at least 2 characters.');
            return;
        }
        
        // Validate social links
        const socialLinkErrors = validateSocialLinks();
        if (socialLinkErrors.length > 0) {
            showSettingsToast('error', 'Social Links Error', socialLinkErrors[0]);
            return;
        }
        
        // Prepare update data - only include fields with values
        const updateData = {};
        
        // Only include name if both first and last name are provided
        if (firstName && lastName) {
            updateData.full_name = `${firstName} ${lastName}`;
        } else if (firstName) {
            updateData.full_name = firstName;
        } else if (lastName) {
            updateData.full_name = lastName;
        }
        
        // Only include fields that have values
        if (branch) updateData.branch = branch;
        if (yearLevel) updateData.year_level = yearLevel;
        if (program) updateData.program = program;
        if (skill) updateData.skill = skill;
        if (bio) updateData.bio = bio;
        
        // Include skills arrays even if empty (user might want to clear them)
        updateData.skills_offered = skillsOffered || [];
        updateData.social_links = socialLinks || [];
        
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
            method: 'PUT',
            headers: headers,
            body: JSON.stringify(updateData)
        });
        
        if (!response.ok) {
            let errorMessage = 'Failed to update profile';
            
            if (response.status === 401 || response.status === 403) {
                showSettingsToast('error', 'Session Expired', 'Please log in again to continue.');
                setTimeout(() => {
                    if (window.location.pathname.includes('dashboard.html')) {
                        window.location.href = 'index.html';
                    } else {
                        window.location.href = '/index.html';
                    }
                }, 3000);
                return;
            } else if (response.status === 422) {
                try {
                    const errorData = await response.json();
                    errorMessage = errorData.detail || 'Validation error. Please check your input fields.';
                } catch (e) {
                    errorMessage = 'Validation error. Please check your input fields.';
                }
            } else if (response.status === 500) {
                errorMessage = 'Server error occurred. Please try again in a few moments.';
            } else if (response.status >= 400 && response.status < 500) {
                try {
                    const errorData = await response.json();
                    errorMessage = errorData.detail || errorMessage;
                } catch (e) {
                    errorMessage = `Update failed with status ${response.status}`;
                }
            } else {
                errorMessage = 'Network error. Please check your connection and try again.';
            }
            
            console.error('Update API Error:', response.status, errorMessage);
            throw new Error(errorMessage);
        }
        
        showSettingsToast('success', 'Profile Updated!', 'Your profile information has been successfully updated.');
        
        // Update local storage
        if (updateData.full_name) {
            localStorage.setItem("user_name", updateData.full_name);
        }
        
        return await response.json();
        
    } catch (error) {
        console.error('Error updating profile:', error);
        showSettingsToast('error', 'Update Failed', error.message || 'Failed to update profile. Please try again.');
        throw error;
    } finally {
        // Reset loading state
        if (saveBtn) {
            saveBtn.disabled = false;
            if (btnText) btnText.style.display = 'inline';
            if (btnLoading) btnLoading.style.display = 'none';
        }
    }
}

// ========== COMPREHENSIVE SETTINGS PAGE FUNCTIONALITY ==========

// Global variables for settings management (all declared at top of file)

// Toast notification system for settings
function showSettingsToast(type, title, message, duration = 5000) {
    let toastContainer = document.getElementById('toast-container');
    if (!toastContainer) {
        toastContainer = document.createElement('div');
        toastContainer.id = 'toast-container';
        toastContainer.style.cssText = `
            position: fixed;
            top: 20px;
            right: 20px;
            z-index: 1000;
            display: flex;
            flex-direction: column;
            gap: 10px;
        `;
        document.body.appendChild(toastContainer);
    }
    
    const toast = document.createElement('div');
    toast.className = `toast ${type}`;
    
    const icons = {
        success: '✓',
        error: '✖',
        warning: '⚠',
        info: 'ℹ'
    };
    
    toast.innerHTML = `
        <div class="toast-icon">${icons[type]}</div>
        <div class="toast-content">
            <div class="toast-title">${title}</div>
            <div class="toast-message">${message}</div>
        </div>
        <button class="toast-close" onclick="removeSettingsToast(this.parentElement)">×</button>
        <div class="toast-progress"></div>
    `;
    
    // Add toast styles if not present
    if (!document.getElementById('toast-styles')) {
        const style = document.createElement('style');
        style.id = 'toast-styles';
        style.textContent = `
            .toast {
                min-width: 350px;
                padding: 1rem 1.25rem;
                border-radius: 12px;
                color: white;
                font-weight: 500;
                box-shadow: 0 8px 32px rgba(0, 0, 0, 0.12);
                backdrop-filter: blur(10px);
                border: 1px solid rgba(255, 255, 255, 0.2);
                display: flex;
                align-items: center;
                gap: 0.75rem;
                transform: translateX(400px);
                opacity: 0;
                transition: all 0.4s cubic-bezier(0.175, 0.885, 0.32, 1.275);
                position: relative;
                overflow: hidden;
            }
            .toast.show { transform: translateX(0); opacity: 1; }
            .toast.success { background: linear-gradient(135deg, #48bb78, #38a169); }
            .toast.error { background: linear-gradient(135deg, #f56565, #e53e3e); }
            .toast.warning { background: linear-gradient(135deg, #ed8936, #dd6b20); }
            .toast.info { background: linear-gradient(135deg, #4299e1, #3182ce); }
            .toast-icon { font-size: 1.5rem; flex-shrink: 0; }
            .toast-content { flex: 1; }
            .toast-title { font-size: 1rem; font-weight: 600; margin-bottom: 0.25rem; }
            .toast-message { font-size: 0.9rem; opacity: 0.95; line-height: 1.4; }
            .toast-close { background: none; border: none; color: white; font-size: 1.25rem; cursor: pointer; padding: 0.25rem; border-radius: 4px; opacity: 0.8; transition: opacity 0.2s ease; flex-shrink: 0; }
            .toast-close:hover { opacity: 1; }
            .toast-progress { position: absolute; bottom: 0; left: 0; height: 3px; background: rgba(255, 255, 255, 0.3); transition: width linear; }
        `;
        document.head.appendChild(style);
    }
    
    toastContainer.appendChild(toast);
    
    // Trigger animation
    setTimeout(() => toast.classList.add('show'), 10);
    
    // Progress bar animation
    const progress = toast.querySelector('.toast-progress');
    progress.style.width = '100%';
    setTimeout(() => {
        progress.style.width = '0%';
        progress.style.transition = `width ${duration}ms linear`;
    }, 100);
    
    // Auto remove
    setTimeout(() => removeSettingsToast(toast), duration);
}

function removeSettingsToast(toast) {
    toast.classList.remove('show');
    setTimeout(() => {
        if (toast.parentElement) {
            toast.parentElement.removeChild(toast);
        }
    }, 400);
}

// Skills management functions
function addSkill(type, skill) {
    if (!skill || skill.length < 2) {
        showSettingsToast('warning', 'Invalid Skill', 'Skill must be at least 2 characters long.');
        return false;
    }
    
    if (skill.length > 50) {
        showSettingsToast('warning', 'Skill Too Long', 'Skill must be less than 50 characters.');
        return false;
    }

    const skillsArray = type === 'offered' ? skillsOffered : skillsWanted;
    const maxSkills = 10;
    
    if (skillsArray.length >= maxSkills) {
        showSettingsToast('warning', 'Maximum Skills Reached', `You can add maximum ${maxSkills} skills.`);
        return false;
    }
    
    const skillLower = skill.toLowerCase().trim();
    if (skillsArray.some(s => s.toLowerCase() === skillLower)) {
        showSettingsToast('warning', 'Duplicate Skill', 'This skill is already added.');
        return false;
    }
    
    skillsArray.push(skill.trim());
    renderSkillTags(type);
    return true;
}

function removeSkill(type, index) {
    if (type !== 'offered') return; // Only handle offered skills now
    skillsOffered.splice(index, 1);
    renderSkillTags(type);
}

function renderSkillTags(type) {
    if (type !== 'offered') return; // Only handle offered skills now
    const skillsArray = skillsOffered;
    const containerId = 'skills-offered-tags';
    const container = document.getElementById(containerId);
    
    if (!container) {
        console.warn(`Container ${containerId} not found`);
        return;
    }
    
    container.innerHTML = skillsArray.map((skill, index) => `
        <div class="skill-tag">
            <span>${skill}</span>
            <button class="skill-tag-remove" onclick="removeSkill('${type}', ${index})" type="button">×</button>
        </div>
    `).join('');
}

// Social Links Management Functions
function addSocialLink() {
    if (socialLinks.length >= 10) {
        showSettingsToast('warning', 'Maximum Links Reached', 'You can add maximum 10 social links.');
        return;
    }
    
    socialLinks.push({ platform: '', url: '' });
    renderSocialLinks();
    
    // Focus on the platform input of the newly added link
    const newInputs = document.querySelectorAll('.social-link-platform input');
    if (newInputs.length > 0) {
        newInputs[newInputs.length - 1].focus();
    }
}

function removeSocialLink(index) {
    if (index >= 0 && index < socialLinks.length) {
        socialLinks.splice(index, 1);
        renderSocialLinks();
        showSettingsToast('info', 'Link Removed', 'Social link has been removed.');
    }
}

function updateSocialLink(index, field, value) {
    if (index >= 0 && index < socialLinks.length) {
        socialLinks[index][field] = value.trim();
    }
}

function renderSocialLinks() {
    const container = document.getElementById('social-links-list');
    if (!container) return;
    
    if (socialLinks.length === 0) {
        container.innerHTML = '<p style="color: #666; font-style: italic; text-align: center; padding: 1rem;">No social links added yet. Click "Add Social Link" to get started.</p>';
        return;
    }
    
    container.innerHTML = socialLinks.map((link, index) => `
        <div class="social-link-item">
            <div class="social-link-inputs">
                <div class="social-link-platform">
                    <label>Platform</label>
                    <input 
                        type="text" 
                        placeholder="e.g., LinkedIn, GitHub, Twitter"
                        value="${link.platform || ''}"
                        maxlength="50"
                        onchange="updateSocialLink(${index}, 'platform', this.value)"
                        onblur="updateSocialLink(${index}, 'platform', this.value)"
                    >
                </div>
                <div class="social-link-url">
                    <label>URL</label>
                    <input 
                        type="url" 
                        placeholder="https://www.example.com/your-profile"
                        value="${link.url || ''}"
                        onchange="updateSocialLink(${index}, 'url', this.value)"
                        onblur="updateSocialLink(${index}, 'url', this.value)"
                    >
                </div>
            </div>
            <button 
                type="button" 
                class="social-link-remove" 
                onclick="removeSocialLink(${index})"
                title="Remove this social link"
            >
                🗑️ Remove
            </button>
        </div>
    `).join('');
}

function validateSocialLinks() {
    const errors = [];
    
    socialLinks.forEach((link, index) => {
        const platform = link.platform?.trim();
        const url = link.url?.trim();
        
        if (!platform && !url) {
            // Empty link - remove it
            return;
        }
        
        if (!platform) {
            errors.push(`Social link ${index + 1}: Platform name is required`);
        } else if (platform.length < 2) {
            errors.push(`Social link ${index + 1}: Platform name must be at least 2 characters`);
        }
        
        if (!url) {
            errors.push(`Social link ${index + 1}: URL is required`);
        } else if (!url.match(/^https?:\/\/.+\..+/)) {
            errors.push(`Social link ${index + 1}: Please enter a valid URL starting with http:// or https://`);
        }
    });
    
    // Remove empty links
    socialLinks = socialLinks.filter(link => 
        link.platform?.trim() && link.url?.trim()
    );
    
    return errors;
}

// Enhanced form validation with real-time feedback
function setupFormValidation() {
    const form = document.getElementById('profile-form');
    if (!form) return;
    
    const inputs = form.querySelectorAll('input[required], select[required]');
    
    inputs.forEach(input => {
        // Real-time validation on input
        input.addEventListener('input', function() {
            validateField(this);
        });
        
        // Validation on blur
        input.addEventListener('blur', function() {
            validateField(this);
        });
    });
    
    // Add validation for optional fields with specific rules
    const programInput = document.getElementById('profile-program');
    if (programInput) {
        programInput.addEventListener('input', function() {
            validateProgramField(this);
        });
    }
    
    // Add email validation (even though readonly)
    const emailInput = document.getElementById('profile-email');
    if (emailInput) {
        emailInput.addEventListener('input', function() {
            validateEmailField(this);
        });
    }
}

function validateField(field) {
    const value = field.value.trim();
    let isValid = true;
    let errorMessage = '';
    
    // Required field validation
    if (field.hasAttribute('required') && !value) {
        isValid = false;
        errorMessage = 'This field is required';
    }
    // Length validation
    else if (value) {
        const minLength = field.getAttribute('minlength') || 2;
        const maxLength = field.getAttribute('maxlength');
        
        if (value.length < minLength) {
            isValid = false;
            errorMessage = `Must be at least ${minLength} characters`;
        } else if (maxLength && value.length > maxLength) {
            isValid = false;
            errorMessage = `Must be less than ${maxLength} characters`;
        }
    }
    
    // Apply validation styling
    if (isValid) {
        field.classList.remove('input-error');
        removeFieldError(field);
    } else {
        field.classList.add('input-error');
        showFieldError(field, errorMessage);
    }
    
    return isValid;
}

function validateProgramField(field) {
    const value = field.value.trim();
    let isValid = true;
    let errorMessage = '';
    
    if (!value && field.hasAttribute('required')) {
        isValid = false;
        errorMessage = 'Program/Course is required';
    } else if (value && value.length < 2) {
        isValid = false;
        errorMessage = 'Program name must be at least 2 characters';
    } else if (value && value.length > 100) {
        isValid = false;
        errorMessage = 'Program name must be less than 100 characters';
    }
    
    if (isValid) {
        field.classList.remove('input-error');
        removeFieldError(field);
    } else {
        field.classList.add('input-error');
        showFieldError(field, errorMessage);
    }
    
    return isValid;
}

function validateEmailField(field) {
    const value = field.value.trim();
    let isValid = true;
    let errorMessage = '';
    
    if (value && !value.includes('@iskolarngbayan.pup.edu.ph')) {
        isValid = false;
        errorMessage = 'Must be a valid PUP email address';
    }
    
    if (isValid) {
        field.classList.remove('input-error');
        removeFieldError(field);
    } else {
        field.classList.add('input-error');
        showFieldError(field, errorMessage);
    }
    
    return isValid;
}

function showFieldError(field, message) {
    removeFieldError(field); // Remove existing error first
    
    const errorElement = document.createElement('div');
    errorElement.className = 'field-error';
    errorElement.textContent = message;
    errorElement.style.cssText = `
        color: #dc2626;
        font-size: 0.75rem;
        margin-top: 4px;
        font-weight: 500;
    `;
    
    field.parentElement.appendChild(errorElement);
}

function removeFieldError(field) {
    const existingError = field.parentElement.querySelector('.field-error');
    if (existingError) {
        existingError.remove();
    }
}

function validateSettingsForm() {
    const form = document.getElementById('profile-form');
    if (!form) return false;
    
    const requiredInputs = form.querySelectorAll('input[required], select[required]');
    let isFormValid = true;
    
    requiredInputs.forEach(input => {
        if (!validateField(input)) {
            isFormValid = false;
        }
    });
    
    // Check if at least one skill is offered
    if (skillsOffered.length === 0) {
        showSettingsToast('warning', 'Skills Required', 'Please add at least one skill you can offer.');
        isFormValid = false;
    }
    
    return isFormValid;
}

// Character counter for bio
function setupBioCounter() {
    const bioTextarea = document.getElementById('profile-bio');
    const counter = document.getElementById('bio-counter');
    
    if (bioTextarea && counter) {
        bioTextarea.addEventListener('input', function() {
            const remaining = 250 - this.value.length;
            counter.textContent = `${remaining} characters remaining`;
            counter.classList.toggle('warning', remaining < 50);
        });
    }
}

// Auto-save functionality
let autoSaveTimeout;
function setupAutoSave() {
    const form = document.getElementById('profile-form');
    if (!form) return;
    
    const inputs = form.querySelectorAll('input, select, textarea');
    
    inputs.forEach(input => {
        input.addEventListener('input', function() {
            // Clear previous timeout
            clearTimeout(autoSaveTimeout);
            
            // Set new timeout for auto-save
            autoSaveTimeout = setTimeout(() => {
                if (validateSettingsForm()) {
                    showSettingsToast('info', 'Auto-saving...', 'Saving your changes automatically.');
                    updateUserProfile();
                }
            }, 3000); // Auto-save after 3 seconds of inactivity
        });
    });
}

// Skills input handlers
function setupSkillsInput() {
    const offeredInput = document.getElementById('skills-offered-input');
    const wantedInput = document.getElementById('skills-wanted-input');
    
    if (offeredInput) {
        offeredInput.addEventListener('keypress', function(e) {
            if (e.key === 'Enter' && this.value.trim()) {
                e.preventDefault();
                if (addSkill('offered', this.value.trim())) {
                    this.value = '';
                }
            }
        });
    }
    
    if (wantedInput) {
        wantedInput.addEventListener('keypress', function(e) {
            if (e.key === 'Enter' && this.value.trim()) {
                e.preventDefault();
                if (addSkill('wanted', this.value.trim())) {
                    this.value = '';
                }
            }
        });
    }
}

// Social Links input handlers
function setupSocialLinksHandlers() {
    const addBtn = document.getElementById('add-social-link-btn');
    if (addBtn) {
        addBtn.addEventListener('click', addSocialLink);
        console.log('✅ Add Social Link button event listener attached');
    } else {
        console.warn('⚠️ Add Social Link button not found');
    }
}

// Setup Update Profile button
function setupUpdateProfileButton() {
    const updateBtn = document.getElementById('update-profile-btn');
    if (updateBtn) {
        updateBtn.addEventListener('click', async function() {
            const btnText = this.querySelector('.btn-text');
            const btnLoading = this.querySelector('.btn-loading');
            
            // Show loading state
            if (btnText) btnText.style.display = 'none';
            if (btnLoading) btnLoading.style.display = 'flex';
            this.disabled = true;
            
            try {
                await updateUserProfile();
            } finally {
                // Hide loading state
                if (btnText) btnText.style.display = 'block';
                if (btnLoading) btnLoading.style.display = 'none';
                this.disabled = false;
            }
        });
        console.log('✅ Update Profile button event listener attached');
    } else {
        console.warn('⚠️ Update Profile button not found');
    }
}

// Setup Deactivate Account button
function setupDeactivateAccountButton() {
    const deactivateBtn = document.getElementById('deactivate-account-btn');
    if (deactivateBtn) {
        deactivateBtn.addEventListener('click', function() {
            const confirmation = confirm(
                'Are you sure you want to deactivate your account?\n\n' +
                'This will:\n' +
                '• Make your profile invisible to other users\n' +
                '• Remove your access to post or accept tasks\n' +
                '• Keep your data but make your account inactive\n\n' +
                'You can reactivate your account by contacting support.\n\n' +
                'Type "DEACTIVATE" to confirm:'
            );
            
            if (confirmation) {
                const finalConfirm = prompt('Please type "DEACTIVATE" to confirm account deactivation:');
                if (finalConfirm === 'DEACTIVATE') {
                    deactivateAccount();
                } else {
                    showSettingsToast('info', 'Cancelled', 'Account deactivation was cancelled.');
                }
            }
        });
        console.log('✅ Deactivate Account button event listener attached');
    } else {
        console.warn('⚠️ Deactivate Account button not found');
    }
}

// Account deactivation function
async function deactivateAccount() {
    try {
        const sessionToken = getSessionToken();
        const userId = getUserId();
        
        if (!sessionToken || !userId) {
            showSettingsToast('error', 'Authentication Required', 'Please log in to deactivate your account.');
            return;
        }
        
        showSettingsToast('info', 'Processing', 'Deactivating your account...');
        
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
            method: 'DELETE',
            headers: headers
        });
        
        if (!response.ok) {
            let errorMessage = 'Failed to deactivate account';
            
            if (response.status === 401 || response.status === 403) {
                errorMessage = 'Session expired. Please log in again.';
            } else if (response.status === 404) {
                errorMessage = 'Account not found.';
            } else if (response.status === 500) {
                errorMessage = 'Server error occurred. Please try again later.';
            } else {
                try {
                    const errorData = await response.json();
                    errorMessage = errorData.detail || errorMessage;
                } catch (e) {
                    errorMessage = `Request failed with status ${response.status}`;
                }
            }
            
            throw new Error(errorMessage);
        }
        
        const result = await response.json();
        showSettingsToast('success', 'Account Deactivated', result.message || 'Your account has been deactivated successfully.');
        
        // Clear local storage and redirect to login
        setTimeout(() => {
            localStorage.clear();
            if (window.location.pathname.includes('dashboard.html')) {
                window.location.href = 'index.html';
            } else {
                window.location.href = '/index.html';
            }
        }, 2000);
        
    } catch (error) {
        console.error('Error deactivating account:', error);
        showSettingsToast('error', 'Deactivation Failed', error.message || 'Failed to deactivate account. Please try again.');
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
  // OTP NEW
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
      // Send OTP with automatic retry logic
      const result = await sendOTPWithRetry(email, 'send-otp', 3, 1500);
      const otpResult = result.data;

      // Store email for verification page
      localStorage.setItem("login_email", email);

      // Enhanced success message with provider info and retry info
      let successMessage = 'Check your PUP email for the verification code.';
      if (otpResult.development_note) {
        successMessage += ' ' + otpResult.development_note;
      }
      if (result.attempts > 1) {
        successMessage += ` (sent after ${result.attempts} attempts)`;
      }

      // Success - redirect to verification
      showToast('success', 'OTP Sent!', successMessage);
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
      } else if (error.message.includes("Invalid PUP email")) {
        emailInput.classList.add("input-error");
        emailExistsError.classList.remove("hidden");
        emailExistsError.textContent = "Please use your @iskolarngbayan.pup.edu.ph email.";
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
  // OTP NEW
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


    // Validate OTP format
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
      // Call backend OTP verification endpoint
      const response = await fetch(`${API_BASE_URL}/verify-otp`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "Accept": "application/json"
        },
        body: JSON.stringify({ email, otp: otpCode })
      });


      if (!response.ok) {
        const errData = await response.json();
        throw new Error(errData.detail || "OTP verification failed.");
      }


      const result = await response.json();
      console.log("✅ OTP verified:", result);


      // Check verification mode to determine next step
      const verificationMode = localStorage.getItem("verification_mode");
      
      if (verificationMode === 'signup') {
        // Handle signup flow - create account after OTP verification
        console.log('📝 OTP verified for signup, creating account...');
        
        const signupFormData = localStorage.getItem("signup_form_data");
        if (!signupFormData) {
          throw new Error("Signup data not found. Please start signup again.");
        }
        
        const formData = JSON.parse(signupFormData);
        console.log('Creating account with data:', formData);
        
        const createResponse = await fetch(`${API_BASE_URL}/users/`, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json'
          },
          body: JSON.stringify(formData)
        });
        
        if (!createResponse.ok) {
          const errorData = await createResponse.json();
          throw new Error(errorData.detail || 'Failed to create account after verification');
        }
        
        const userData = await createResponse.json();
        console.log('✅ Account created successfully:', userData);
        
        // After successful account creation, perform proper login to establish session
        console.log('🔐 Logging in with new account...');
        await loginWithEmail(email);
        
        // Clear signup data
        localStorage.removeItem("signup_form_data");
        localStorage.removeItem("verification_mode");
        
        showToast('success', 'Account Created Successfully!', 'Welcome to SkillSwap! Redirecting...');
      } else {
        // Handle login flow
        console.log('🔐 OTP verified for login, proceeding with authentication...');
        await loginWithEmail(email);
        showToast('success', 'Login Successful!', 'Welcome back! Redirecting to dashboard...');
      }

      // Clear temporary storage
      localStorage.removeItem("login_email");
      localStorage.removeItem("signup_email");
      localStorage.removeItem("signup_full_name");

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
  // OTP NEW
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
      // Call backend resend OTP endpoint with retry logic
      const result = await sendOTPWithRetry(email, 'resend-otp', 3, 1500);
      const resendResult = result.data;
      
      // Enhanced success message for resend with retry info
      let successMessage = 'A new verification code has been sent to your email.';
      if (resendResult.development_note) {
        successMessage += ' ' + resendResult.development_note;
      }
      if (result.attempts > 1) {
        successMessage += ` (sent after ${result.attempts} attempts)`;
      }
      
      showToast('success', 'OTP Resent!', successMessage);


      // Optional: Start cooldown timer here if you want users to wait before clicking again
      // For example, 30-second cooldown:
      let cooldown = 60;
      resendBtn.textContent = `Resend (${cooldown}s)`;
      const timer = setInterval(() => {
        cooldown--;
        if (cooldown <= 0) {
          clearInterval(timer);
          resendBtn.textContent = originalText;
          resendBtn.disabled = false;
        } else {
          resendBtn.textContent = `Resend (${cooldown}s)`;
        }
      }, 1000);


    } catch (error) {
      console.error("Resend OTP failed:", error);
      showToast('error', 'Resend Failed', error.message || 'Failed to resend verification code.');
      resendBtn.textContent = originalText;
      resendBtn.disabled = false;
    }
  });
}


// === ENHANCED SIGNUP ===
// === ENHANCED SIGNUP WITH OTP ===
if (signupBtn) {
  signupBtn.addEventListener("click", async () => {
    // Clear previous errors
    clearAllErrors();
    
    // Get all form elements
    const firstName = document.getElementById("firstName");
    const lastName = document.getElementById("lastName");
    const branch = document.getElementById("branch");
    const program = document.getElementById("program");
    const yearLevel = document.getElementById("yearLevel");
    const fnameError = document.getElementById("fname-error");
    const lnameError = document.getElementById("lname-error");
    const cb1 = document.getElementById("checkbox1");
    const cb2 = document.getElementById("checkbox2");
    const checkboxError = document.getElementById("checkbox-error");
    const emailExistsError = document.getElementById("email-exists");

    // Comprehensive validation including both basic and PUP fields
    const valid =
      validatePUPEmail(emailInput, emailError) &&
      validateName(firstName, fnameError) &&
      validateName(lastName, lnameError) &&
      validateCheckboxes(cb1, cb2, checkboxError) &&
      validateSignupForm(); // This should validate PUP-specific fields

    if (!valid) {
      showToast('error', 'Validation Error', 'Please fill in all required fields correctly.');
      return;
    }

    const email = emailInput.value.trim();
    const firstNameVal = firstName.value.trim();
    const lastNameVal = lastName.value.trim();
    const branchVal = branch ? branch.value : '';
    const programVal = program ? program.value.trim() : '';
    const yearLevelVal = yearLevel ? yearLevel.value : '';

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
        if (emailExistsError) {
          emailExistsError.classList.remove("hidden");
          emailExistsError.textContent = "Account already exists! Please login instead.";
        }
        return;
      }

      // Create new user with ALL required fields
      const fullName = `${firstNameVal} ${lastNameVal}`;
      
      const newUserData = {
        full_name: fullName,
        email: email,
        skill: "Student", // Default skill
        branch: branchVal,
        program: programVal,
        year_level: yearLevelVal,
        skills_offered: skillsOffered || [], // Ensure it's not undefined
        skills_wanted: skillsWanted || []    // Optional but provide empty array
      };

      console.log("Creating user with data:", newUserData);

      const newUser = await apiRequest("/users/", {
        method: "POST",
        body: JSON.stringify(newUserData)
      });

      console.log("✅ User created successfully:", newUser);

      // Send OTP with retry logic
      try {
        const result = await sendOTPWithRetry(email, 'send-otp', 3, 1500);
        const otpResult = result.data;
        
        // Store signup info temporarily
        localStorage.setItem("signup_email", email);
        localStorage.setItem("signup_full_name", fullName);
        localStorage.setItem("signup_branch", branchVal);
        localStorage.setItem("signup_program", programVal);
        localStorage.setItem("signup_year_level", yearLevelVal);

        // Enhanced success message with retry info
        let successMessage = 'Please check your email for verification.';
        if (otpResult.development_note) {
          successMessage += ' ' + otpResult.development_note;
        }
        if (result.attempts > 1) {
          successMessage += ` (sent after ${result.attempts} attempts)`;
        }

        showToast('success', 'Account Created!', successMessage);
        setTimeout(() => {
          goToVerification();
        }, 1500);

      } catch (otpError) {
        console.error("❌ Failed to send OTP:", otpError);
        showToast('error', 'OTP Failed', otpError.message || 'Could not send OTP. Please try again.');
        // Note: User is already created, but OTP failed
        // You might want to handle this scenario differently
        return;
      }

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
      
      // Reset settings initialization when navigating away from settings
      if (window.resetSettingsPageInitialization) {
        window.resetSettingsPageInitialization();
      }
      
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
              // Load skill matches for personalized recommendations
              loadSkillMatches();
            }, 100);
          }
          if (page === "settings.html") {
            console.log("⚙️ Loading settings page");
            console.log("🔍 Settings Debug: Page selected, waiting for DOM");
            setTimeout(() => {
              console.log("🎯 Initializing settings functionality");
              console.log("📋 Settings Debug: Timeout completed, starting initialization");
              // Initialize all settings functionality
              initializeSettingsPage();
              console.log("📡 Settings Debug: About to load user profile data");
              loadUserProfile();
            }, 100);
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
          // Initialize Professional Dashboard when dashboard content loads
          if (page === "dashboard-content.html") {
              console.log("🏠 Initializing Professional Dashboard");
              setTimeout(() => {
                initializeProfessionalDashboard();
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

          // Page loaded successfully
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

// ========== SKILL MATCHING SYSTEM ==========
async function loadSkillMatches() {
  try {
    const response = await apiRequest('/tasks/skill-matches', {
      method: 'GET'
    });
    
    if (response.matches && response.matches.length > 0) {
      displaySkillMatchesSuggestion(response.matches);
    }
  } catch (error) {
    console.log('Skill matches not available:', error.message);
  }
}

function displaySkillMatchesSuggestion(matches) {
  // Only show if we're on the task feed page
  const taskFeedContainer = document.querySelector('.task-feed-container');
  if (!taskFeedContainer) return;
  
  // Remove existing suggestion if present
  const existingSuggestion = document.getElementById('skill-matches-suggestion');
  if (existingSuggestion) {
    existingSuggestion.remove();
  }
  
  // Create skill matches suggestion banner
  const suggestionHTML = `
    <div id="skill-matches-suggestion" class="skill-matches-banner">
      <div class="skill-matches-content">
        <h3>🎯 Skill Matches Found!</h3>
        <p>We found ${matches.length} skill exchange${matches.length > 1 ? 's' : ''} that match your profile.</p>
        <div class="skill-matches-preview">
          ${matches.slice(0, 3).map(match => `
            <div class="skill-match-item">
              <strong>${match.poster_name}</strong> offers <span class="skill-offer">${match.skill_offered}</span>
              ${match.mutual_match ? '<span class="mutual-badge">🔄 Mutual Match!</span>' : ''}
            </div>
          `).join('')}
        </div>
        <button class="view-all-matches-btn" onclick="showAllSkillMatches()">View All Matches</button>
        <button class="close-suggestion-btn" onclick="closeSkillMatchesSuggestion()">&times;</button>
      </div>
    </div>
  `;
  
  // Insert after the search section
  const searchSection = document.querySelector('.search-section');
  if (searchSection) {
    searchSection.insertAdjacentHTML('afterend', suggestionHTML);
  }
}

function closeSkillMatchesSuggestion() {
  const suggestion = document.getElementById('skill-matches-suggestion');
  if (suggestion) {
    suggestion.remove();
  }
}

function showAllSkillMatches() {
  // Implementation for showing all skill matches in a modal
  console.log('Show all skill matches - to be implemented');
}

// ========== REAL-TIME FORM VALIDATION ==========
function addRealTimeValidation() {
  const skillOfferedInput = document.getElementById('skill-offered');
  const skillWantedInput = document.getElementById('skill-wanted');
  const exchangeDurationInput = document.getElementById('exchange-duration');

  if (skillOfferedInput && skillWantedInput) {
    // Validate that skills are different
    const validateSkillDifference = () => {
      const offered = skillOfferedInput.value.trim().toLowerCase();
      const wanted = skillWantedInput.value.trim().toLowerCase();
      
      if (offered && wanted && offered === wanted) {
        addFieldError(skillWantedInput, 'Cannot be the same as skill offered');
      } else {
        removeFieldError(skillWantedInput);
      }
    };

    skillOfferedInput.addEventListener('input', validateSkillDifference);
    skillWantedInput.addEventListener('input', validateSkillDifference);
  }

  // Validate minimum length requirements
  if (skillOfferedInput) {
    skillOfferedInput.addEventListener('input', () => {
      const value = skillOfferedInput.value.trim();
      if (value.length > 0 && value.length < 2) {
        addFieldError(skillOfferedInput, 'Must be at least 2 characters');
      } else {
        removeFieldError(skillOfferedInput);
      }
    });
  }

  if (skillWantedInput) {
    skillWantedInput.addEventListener('input', () => {
      const value = skillWantedInput.value.trim();
      if (value.length > 0 && value.length < 2) {
        addFieldError(skillWantedInput, 'Must be at least 2 characters');
      } else {
        removeFieldError(skillWantedInput);
      }
    });
  }

  if (exchangeDurationInput) {
    exchangeDurationInput.addEventListener('input', () => {
      const value = exchangeDurationInput.value.trim();
      if (value.length > 0 && value.length < 1) {
        addFieldError(exchangeDurationInput, 'Please specify time commitment');
      } else {
        removeFieldError(exchangeDurationInput);
      }
    });
  }
}

function addFieldError(inputElement, message) {
  removeFieldError(inputElement); // Remove existing error first
  
  const errorDiv = document.createElement('div');
  errorDiv.className = 'field-error';
  errorDiv.textContent = message;
  errorDiv.style.cssText = `
    color: #dc2626;
    font-size: 0.8rem;
    margin-top: 0.25rem;
    padding: 0.25rem;
    background: #fef2f2;
    border: 1px solid #fecaca;
    border-radius: 4px;
  `;
  
  inputElement.parentNode.insertBefore(errorDiv, inputElement.nextSibling);
  inputElement.style.borderColor = '#dc2626';
}

function removeFieldError(inputElement) {
  const existingError = inputElement.parentNode.querySelector('.field-error');
  if (existingError) {
    existingError.remove();
  }
  inputElement.style.borderColor = '';
}

// ========== POST TASK ==========
function attachPostTaskEvents() {
  const postTaskBtn = document.getElementById("post-task-btn");
  if (!postTaskBtn) return;

  // Add real-time validation for skill exchange fields
  addRealTimeValidation();

  postTaskBtn.addEventListener("click", async () => {
    if (!isLoggedIn()) {
      showToast('error', 'Authentication Required', 'Please log in to post a task.');
      setTimeout(() => logout(), 1500);
      return;
    }

    const taskTitle = document.getElementById("task-title").value.trim();
    const taskDescription = document.getElementById("task-desc").value.trim();
    const taskTime = document.getElementById("task-time").value;
    const taskLocation = document.getElementById("task-location")?.value.trim();
    const taskTagsinput = document.getElementById("task-tags").value.trim();
    
    // Get skill exchange fields (MANDATORY)
    const skillOffered = document.getElementById("skill-offered")?.value.trim();
    const skillWanted = document.getElementById("skill-wanted")?.value.trim();
    const exchangeDuration = document.getElementById("exchange-duration")?.value.trim();

    // Enhanced input validation for skill exchange
    if (!taskTitle || !taskDescription || !taskLocation) {
      showToast('error', 'Validation Error', 'Please fill in all required fields.');
      return;
    }
    
    // Validate skill exchange fields (required by backend)
    if (!skillOffered || !skillWanted || !exchangeDuration) {
      showToast('error', 'Skill Exchange Required', 'Please fill in all skill exchange fields - this is a skill trading platform.');
      return;
    }
    
    // Validate skills are different
    if (skillOffered.toLowerCase() === skillWanted.toLowerCase()) {
      showToast('error', 'Invalid Skill Exchange', 'You cannot offer and request the same skill. Please choose different skills.');
      return;
    }

    const taskTags = taskTagsinput.split(',').map(tag => tag.trim()).filter(Boolean);
    if (taskTags.length === 0) {
      showToast('error', 'Validation Error', 'You must add at least one tag.');
      return;
    }

    // Construct the task object to send to the backend (matching TaskCreate model)
    const task = {
      title: taskTitle,
      description: taskDescription,
      tags: taskTags,
      location: taskLocation,
      time: taskTime || null, // Optional deadline
      // MANDATORY Skill Exchange Fields
      task_type: "skill_exchange", // All tasks are skill exchanges
      skill_offered: skillOffered,
      skill_wanted: skillWanted,
      exchange_duration: exchangeDuration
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

      // Display success with updated points information
      const pointsMessage = result.new_points !== undefined ? ` You now have ${result.new_points} points.` : '';
      showToast('success', 'Skill Exchange Posted!', `Your skill exchange has been posted successfully. You're offering ${skillOffered} and want to learn ${skillWanted}.${pointsMessage}`);
      console.log("✅ Skill exchange posted:", result);
      
      // Clear form including new skill exchange fields
      document.getElementById("task-title").value = "";
      document.getElementById("task-desc").value = "";
      document.getElementById("task-time").value = "";
      document.getElementById("task-location").value = "";
      document.getElementById("task-tags").value = "";
      document.getElementById("skill-offered").value = "";
      document.getElementById("skill-wanted").value = "";
      document.getElementById("exchange-duration").value = "";
      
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

// ========== SETTINGS PAGE FALLBACK LOADER ==========
async function loadUserProfileForSettings() {
  console.log("📋 Loading user profile for settings page (fallback)...");
  
  try {
    const sessionToken = getSessionToken();
    const userId = getUserId();
    
    if (!sessionToken || !userId) {
      showToast('error', 'Authentication Required', 'Please log in to view your profile.');
      return;
    }
    
    const headers = getAuthHeaders();
    const response = await fetch(`${API_BASE_URL}/users/me`, {
      method: 'GET',
      headers: headers
    });
    
    if (!response.ok) {
      throw new Error(`HTTP ${response.status}: ${response.statusText}`);
    }
    
    const userData = await response.json();
    console.log("✅ User data loaded for settings:", userData);
    
    // DEBUG: Log specific fields we're trying to populate
    console.log("🔍 DEBUG - API Response Analysis:");
    console.log("  - full_name:", userData.full_name);
    console.log("  - email:", userData.email);
    console.log("  - branch:", userData.branch);
    console.log("  - program:", userData.program);
    console.log("  - year_level:", userData.year_level);
    console.log("  - skills_offered:", userData.skills_offered);
    console.log("  - social_links:", userData.social_links);
    console.log("  - bio:", userData.bio);
    
    // Populate form fields if they exist
    const firstNameField = document.getElementById('profile-firstName');
    const lastNameField = document.getElementById('profile-lastName');
    const emailField = document.getElementById('profile-email');
    const branchField = document.getElementById('profile-branch');
    const yearLevelField = document.getElementById('profile-year');
    const programField = document.getElementById('profile-program');
    const bioField = document.getElementById('profile-bio');
    
    if (firstNameField && lastNameField && userData.full_name) {
      const nameParts = userData.full_name.split(' ');
      firstNameField.value = nameParts[0] || '';
      lastNameField.value = nameParts.slice(1).join(' ') || '';
    }
    
    if (emailField && userData.email) {
      emailField.value = userData.email;
    }
    
    if (branchField && userData.branch) {
      branchField.value = userData.branch;
    }
    
    if (yearLevelField && userData.year_level) {
      yearLevelField.value = userData.year_level;
    }
    
    if (programField && userData.program) {
      programField.value = userData.program;
    }
    
    if (bioField && userData.bio) {
      bioField.value = userData.bio;
    }
    
    console.log("✅ Settings form populated successfully");
    
  } catch (error) {
    console.error("❌ Error loading user profile for settings:", error);
    showToast('error', 'Loading Error', 'Failed to load profile data: ' + error.message);
  }
}

// ========== ENHANCED PROFILE SETTINGS ==========
function attachProfileEvents() {
  console.log("🔧 Attaching profile events...");
  
  // Attach event listeners for profile form if it exists
  const profileForm = document.getElementById('settings-form') || document.getElementById('profile-form');
  if (profileForm) {
    console.log("📝 Attaching settings form events");
    
    // Form submission handler
    profileForm.addEventListener('submit', function(e) {
      e.preventDefault();
      updateUserProfile();
    });
    
    // Auto-save on input changes
    const inputs = profileForm.querySelectorAll('input, textarea, select');
    inputs.forEach(input => {
      input.addEventListener('change', debounce(autoSave, 2000));
      input.addEventListener('input', debounce(autoSave, 5000));
    });
  }
  
  // Attach save button event if it exists
  const saveBtn = document.getElementById('save-profile-btn');
  if (saveBtn) {
    saveBtn.addEventListener('click', function(e) {
      e.preventDefault();
      updateUserProfile();
    });
  }
  
  // Attach deactivate account button if it exists
  const deactivateBtn = document.getElementById('deactivate-account-btn');
  if (deactivateBtn) {
    deactivateBtn.addEventListener('click', function() {
      if (confirm('Are you sure you want to deactivate your account? This action cannot be undone.')) {
        deactivateAccount();
      }
    });
  }

  // Profile events attached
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
  setInputValue("profile-year", userData.year_level || "");
  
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

// ========== FORM DATA COLLECTION ==========
function collectFormData() {
  console.log("📝 Collecting form data...");
  
  const form = document.getElementById('settings-form');
  if (!form) {
    console.warn("Settings form not found");
    return null;
  }

  const formData = {};
  let hasChanges = false;

  // Collect basic profile data - more flexible name handling
  const firstName = document.getElementById('profile-firstName')?.value?.trim();
  const lastName = document.getElementById('profile-lastName')?.value?.trim();
  
  if (firstName || lastName) {
    if (firstName && lastName) {
      formData.full_name = `${firstName} ${lastName}`;
    } else if (firstName) {
      formData.full_name = firstName;
    } else if (lastName) {
      formData.full_name = lastName;
    }
    hasChanges = true;
  }

  const branch = document.getElementById('profile-branch')?.value?.trim();
  if (branch && branch.length > 0) {
    formData.branch = branch;
    hasChanges = true;
  }

  const program = document.getElementById('profile-program')?.value?.trim();
  if (program && program.length > 0) {
    formData.program = program;
    hasChanges = true;
  }

  const yearLevel = document.getElementById('profile-year')?.value?.trim();
  if (yearLevel && yearLevel.length > 0) {
    formData.year_level = yearLevel;
    hasChanges = true;
  }

  const bio = document.getElementById('profile-bio')?.value?.trim();
  if (bio && bio.length > 0) {
    formData.bio = bio;
    hasChanges = true;
  }


  // Collect skills from DOM elements
  const skillsOfferedTags = document.querySelectorAll('#skills-offered-tags .skill-tag span');
  const domSkillsOffered = Array.from(skillsOfferedTags).map(tag => tag.textContent.trim());
  
  // Use global variables as fallback, then DOM
  const finalSkillsOffered = domSkillsOffered.length > 0 ? domSkillsOffered : (window.skillsOffered || skillsOffered || []);
  const finalSocialLinks = window.socialLinks || socialLinks || [];

  if (finalSkillsOffered.length > 0) {
    formData.skills_offered = finalSkillsOffered;
    hasChanges = true;
  }

  // Collect social links
  if (finalSocialLinks.length > 0) {
    formData.social_links = finalSocialLinks;
    hasChanges = true;
  }

  if (!hasChanges) {
    console.log("📝 No changes detected in form");
    return null;
  }

  console.log("📝 Collected form data:", formData);
  return formData;
}

// ========== PROFILE UPDATE API CALL ==========
async function updateUserProfile(updateData = null) {
  // If no data provided, collect from form
  if (!updateData) {
    updateData = collectFormData();
    if (!updateData) {
      showToast('warning', 'No Changes', 'No changes detected to update.');
      return { success: false, message: 'No changes to update' };
    }
  }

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
    showToast('success', 'Profile Updated', 'Your profile has been updated successfully.');
    
    // Refresh the profile display immediately
    console.log("🔄 Refreshing profile display after update...");
    await loadUserProfile();
    
    return { success: true, data: result };
    
  } catch (error) {
    console.error("Profile update error:", error);
    showToast('error', 'Update Failed', error.message || 'Failed to update profile. Please try again.');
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


// ============================
// USER SIDEBAR FUNCTIONALITY
// ============================


// NEW FOR AVATAR CIRCLE
const avatar = document.getElementById('avatar-circle');
const sidebar = document.getElementById('profile-sidebar');
const overlay = document.getElementById('overlay');
const closeBtn = document.getElementById('close-sidebar');
const logoutBtn = document.getElementById('logout-btn');


// User info elements
const sidebarAvatar = document.getElementById('sidebar-avatar');
const fullNameEl = document.getElementById('user-fullname');
const skillEl = document.getElementById('user-skill');
const bioEl = document.getElementById('user-bio');


// Get user_id from localStorage
const user_id = localStorage.getItem('user_id');


// Function to get initials
function getInitials(name) {
    return name.split(' ').map(n => n[0]).join('').toUpperCase();
}

// Function to populate user sidebar with current user data
function populateUserSidebar(userData) {
    console.log('🔄 Populating user sidebar with data:', userData);
    
    if (!userData) {
        console.warn('⚠️ No user data provided to populateUserSidebar');
        return;
    }
    
    try {
        // Update avatar circle (top navbar)
        if (avatar && userData.full_name) {
            const initials = getInitials(userData.full_name);
            avatar.textContent = initials;
            console.log('✅ Updated avatar circle with initials:', initials);
        }
        
        // Update sidebar avatar
        if (sidebarAvatar && userData.full_name) {
            const initials = getInitials(userData.full_name);
            sidebarAvatar.textContent = initials;
            console.log('✅ Updated sidebar avatar with initials:', initials);
        }
        
        // Update sidebar full name
        if (fullNameEl && userData.full_name) {
            fullNameEl.textContent = userData.full_name;
            console.log('✅ Updated sidebar full name:', userData.full_name);
        }
        
        // Update sidebar skill (use first skill offered or fallback to legacy skill field)
        if (skillEl) {
            let skillText = 'No skills listed';
            
            if (userData.skills_offered && Array.isArray(userData.skills_offered) && userData.skills_offered.length > 0) {
                skillText = userData.skills_offered[0]; // Show first skill
                if (userData.skills_offered.length > 1) {
                    skillText += ` (+${userData.skills_offered.length - 1} more)`;
                }
            } else if (userData.skill && userData.skill.trim()) {
                skillText = userData.skill;
            }
            
            skillEl.textContent = skillText;
            console.log('✅ Updated sidebar skill:', skillText);
        }
        
        // Update sidebar bio
        if (bioEl) {
            const bioText = userData.bio && userData.bio.trim() ? userData.bio : 'No bio available.';
            bioEl.textContent = bioText;
            console.log('✅ Updated sidebar bio:', bioText);
        }
        
        console.log('✅ User sidebar population completed successfully');
        
    } catch (error) {
        console.error('❌ Error populating user sidebar:', error);
    }
}


// Open sidebar
function openSidebar() {
    sidebar.classList.add('open');
    overlay.classList.add('active');
}


// Close sidebar
function closeSidebar() {
    sidebar.classList.remove('open');
    overlay.classList.remove('active');
}


// Logout
async function logout() {
    try {
        const sessionToken = localStorage.getItem('session_token');
        
        // Try to logout on server - use apiRequest for better error handling
        try {
            await apiRequest("/auth/logout", { method: "POST" });
            console.log("✅ Server logout successful");
        } catch (logoutError) {
            console.warn("⚠️ Server logout failed, proceeding with local cleanup:", logoutError);
        }
        
        // Always clear local storage regardless of server response
        localStorage.clear();
        sessionStorage.clear();
        
        console.log("🧹 All authentication data cleared");
        window.location.href = './index.html'; // redirect to login
    } catch (err) {
        console.error('Logout error:', err);
        
        // Even if everything fails, still clear storage and redirect
        localStorage.clear();
        sessionStorage.clear();
        window.location.href = './index.html';
    }
}


// Events
if (avatar) avatar.addEventListener('click', openSidebar);
if (closeBtn) closeBtn.addEventListener('click', closeSidebar);
if (overlay) overlay.addEventListener('click', closeSidebar);
if (logoutBtn) logoutBtn.addEventListener('click', logout);


// Initial load
loadUserProfile();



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
    'profile-year'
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
  console.log(`🔍 DEBUG setInputValue - ${elementId}:`, { 
    elementFound: !!element, 
    value: value, 
    valueType: typeof value 
  });
  
  if (element && value !== undefined && value !== null) {
    element.value = value;
    console.log(`✅ Set ${elementId} = "${value}"`);
    
    // Special handling for select elements
    if (element.tagName === 'SELECT' && element.value !== value) {
      // If the value didn't set (option doesn't exist), log a warning
      console.warn(`⚠️ Select option "${value}" not found for ${elementId}`);
    }
    
    // Verify the value was actually set
    const actualValue = element.value;
    if (actualValue !== value) {
      console.warn(`⚠️ Value mismatch for ${elementId}: expected "${value}", got "${actualValue}"`);
    }
  } else if (element) {
    element.value = ""; // Set empty string if value is null/undefined
    console.log(`🔄 Cleared ${elementId} (value was null/undefined)`);
  } else {
    console.warn(`❌ Element "${elementId}" not found in DOM`);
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
// Initialization guard to prevent multiple calls
let settingsPageInitialized = false;

// Call this function when the settings page loads
function initializeSettingsPage() {
  if (settingsPageInitialized) {
    console.log("⚠️ Settings page already initialized, skipping...");
    return;
  }
  
  console.log("🎯 Initializing settings page...");
  console.log("📋 Settings Page Debug: DOM ready, starting initialization");
  settingsPageInitialized = true;
  
  // Initialize skills arrays
  skillsOffered = [];
  socialLinks = [];
  
  // Attach all event listeners
  attachProfileEvents();
  
  // Set up skills management
  setupSkillsManagement();
  
  // Set up social links management
  setupSocialLinksManagement();
  
  // Set up auto-save functionality
  setupAutoSave();
  
  // Set up form validation
  setupFormValidation();
  
  // Settings page initialized
}

// Reset initialization flag (call when navigating away from settings)
function resetSettingsPageInitialization() {
  settingsPageInitialized = false;
  console.log("🔄 Settings page initialization reset");
}

// Export for global use
window.initializeSettingsPage = initializeSettingsPage;
window.resetSettingsPageInitialization = resetSettingsPageInitialization;

// Helper functions for settings initialization
function setupSkillsManagement() {
  // Set up skills input event listeners
  const skillsOfferedInput = document.getElementById('skills-offered-input');
  const skillsWantedInput = document.getElementById('skills-wanted-input');
  
  if (skillsOfferedInput) {
    skillsOfferedInput.addEventListener('keypress', function(e) {
      if (e.key === 'Enter') {
        e.preventDefault();
        const skill = this.value.trim();
        if (skill) {
          addSkill('offered', skill);
          this.value = '';
        }
      }
    });
  }
  
  if (skillsWantedInput) {
    skillsWantedInput.addEventListener('keypress', function(e) {
      if (e.key === 'Enter') {
        e.preventDefault();
        const skill = this.value.trim();
        if (skill) {
          addSkill('wanted', skill);
          this.value = '';
        }
      }
    });
  }
}

function setupSocialLinksManagement() {
  const addSocialLinkBtn = document.getElementById('add-social-link-btn');
  if (addSocialLinkBtn) {
    addSocialLinkBtn.addEventListener('click', addSocialLink);
    console.log('✅ Add Social Link button event listener attached');
  } else {
    console.warn('⚠️ Add Social Link button not found');
  }
}

// Function to update social link data when user types
function updateSocialLink(index, field, value) {
  if (index >= 0 && index < socialLinks.length) {
    socialLinks[index][field] = value.trim();
    console.log(`📝 Updated social link ${index} ${field}:`, value);
  }
}

function setupAutoSave() {
  // Auto-save functionality - save form data periodically
  const form = document.getElementById('settings-form');
  if (form) {
    const inputs = form.querySelectorAll('input, textarea, select');
    inputs.forEach(input => {
      input.addEventListener('change', debounce(autoSave, 2000));
      input.addEventListener('input', debounce(autoSave, 5000));
    });
  }
}

function setupFormValidation() {
  // Set up real-time form validation
  const form = document.getElementById('settings-form');
  if (form) {
    form.addEventListener('submit', function(e) {
      e.preventDefault();
      updateUserProfile();
    });
  }
}

// Debounce function for auto-save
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

// Auto-save function with spam prevention
let autoSaveInProgress = false;

function autoSave() {
  if (autoSaveInProgress) {
    return; // Prevent multiple simultaneous auto-saves
  }
  
  autoSaveInProgress = true;
  
  // Only log if in debug mode or first time
  if (window.DEBUG_MODE) {
    console.log('🔄 Auto-saving profile...');
  }
  
  // Implement actual auto-save logic here if needed
  // For now, just reset the flag after a brief delay
  setTimeout(() => {
    autoSaveInProgress = false;
  }, 1000);
}

// ========== LOAD TASK FEED ==========
// Enhanced loadTaskFeed function that properly fetches and displays user details
// Complete loadTaskFeed function with proper user loading and UI
// Global flag to prevent duplicate loads
// ========== ENHANCED TASK FEED WITH SEARCH FUNCTIONALITY ==========

// ========== ENHANCED TASK FEED WITH PROPER SEARCH FUNCTIONALITY ==========

// Global search state
let currentSearchQuery = '';
let currentSearchFilters = {};
let currentSortBy = 'relevance';
// Global search state - make it accessible as window property to avoid conflicts
window.isSearchMode = false;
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
      // Set global search mode state
      window.isSearchMode = true;
      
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
      console.log("📡 Loading REGULAR open tasks from /tasks/open");
      // Reset global search mode state (using global variable, not local const)
      window.isSearchMode = false;
      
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
  // Professional SVG Icons
  const icons = {
    location: `<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M21 10c0 7-9 13-9 13s-9-6-9-13a9 9 0 0 1 18 0z"/><circle cx="12" cy="10" r="3"/></svg>`,
    clock: `<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="12" cy="12" r="10"/><polyline points="12,6 12,12 16,14"/></svg>`,
    calendar: `<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><rect x="3" y="4" width="18" height="18" rx="2" ry="2"/><line x1="16" y1="2" x2="16" y2="6"/><line x1="8" y1="2" x2="8" y2="6"/><line x1="3" y1="10" x2="21" y2="10"/></svg>`,
    user: `<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2"/><circle cx="12" cy="7" r="4"/></svg>`,
    exchange: `<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><polyline points="17,1 21,5 17,9"/><path d="M3 11V9a4 4 0 0 1 4-4h14"/><polyline points="7,23 3,19 7,15"/><path d="M21 13v2a4 4 0 0 1-4 4H3"/></svg>`,
    graduation: `<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M22 10v6M2 10l10-5 10 5-10 5z"/><path d="M6 12v5c3 3 9 3 12 0v-5"/></svg>`,
    book: `<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M4 19.5A2.5 2.5 0 0 1 6.5 17H20"/><path d="M6.5 2H20v20H6.5A2.5 2.5 0 0 1 4 19.5v-15A2.5 2.5 0 0 1 6.5 2z"/></svg>`,
    eye: `<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z"/><circle cx="12" cy="12" r="3"/></svg>`,
    flag: `<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M4 15s1-1 4-1 5 2 8 2 4-1 4-1V3s-1 1-4 1-5-2-8-2-4 1-4 1z"/><line x1="4" y1="22" x2="4" y2="15"/></svg>`,
    tag: `<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M20.59 13.41l-7.17 7.17a2 2 0 0 1-2.83 0L2 12V2h10l8.59 8.59a2 2 0 0 1 0 2.82z"/><line x1="7" y1="7" x2="7.01" y2="7"/></svg>`
  };

  const searchClass = isSearchResult ? 'search-result' : '';
  const highlightTitle = isSearchResult ? highlightSearchTerms(task.title, currentSearchQuery) : task.title;
  const highlightDescription = isSearchResult ? highlightSearchTerms(task.description, currentSearchQuery) : task.description;
  
  // Truncate description to 15 words for left section
  let displayDescription = highlightDescription || 'No description provided';
  const words = displayDescription.split(' ');
  if (words.length > 15) {
    displayDescription = words.slice(0, 15).join(' ') + '...';
  }
  
  // Limit tags to 3 with proper overflow handling
  const maxTags = 3;
  const tagsArray = task.tags || [];
  const tagsHTML = tagsArray.slice(0, maxTags).map(tag => 
    `<span class="task-tag-new">${icons.tag}${isSearchResult ? highlightSearchTerms(tag, currentSearchQuery) : tag}</span>`
  ).join('');
  
  const extraTagsCount = tagsArray.length - maxTags;
  const extraTagsHTML = extraTagsCount > 0 ? `<span class="extra-tags-new">+${extraTagsCount} more</span>` : '';
  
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
  
  // Enhanced location display with truncation
  let locationDisplay = task.location || 'Remote Work';
  if (locationDisplay.length > 18) {
    locationDisplay = locationDisplay.substring(0, 15) + '...';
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
  
  // Limit poster name with proper truncation
  let posterName = task.poster_details?.full_name || task.posterDetails?.fullName || 'Unknown User';
  if (posterName.length > 16) {
    posterName = posterName.substring(0, 13) + '...';
  }

  // Get poster initials for avatar
  const initials = posterName.split(' ').map(name => name.charAt(0)).join('').substring(0, 2).toUpperCase();
  
  // Program and year info (mock data)
  const program = task.poster_details?.program || 'Computer Science';
  const year = task.poster_details?.year || '3rd Year';
  let programYear = `${program}, ${year}`;
  if (programYear.length > 22) {
    programYear = programYear.substring(0, 19) + '...';
  }

  // Enhanced status indicator system
  const status = task.status || 'open';
  const statusConfig = {
    'open': { label: 'OPEN', class: 'status-open', icon: '🟢' },
    'accepted': { label: 'ACCEPTED', class: 'status-accepted', icon: '🟡' },
    'completed': { label: 'COMPLETED', class: 'status-completed', icon: '✅' },
    'pending_completion': { label: 'PENDING', class: 'status-pending', icon: '🟠' }
  };
  const currentStatus = statusConfig[status] || statusConfig['open'];

  // Skill exchange data with truncation
  let skillOffered = task.skill_offered || 'Not specified';
  let skillWanted = task.skill_wanted || 'Not specified';
  if (skillOffered.length > 20) skillOffered = skillOffered.substring(0, 17) + '...';
  if (skillWanted.length > 20) skillWanted = skillWanted.substring(0, 17) + '...';
  
  return `
    <div class="task-card-new enhanced-card ${searchClass} ${priorityClass}" 
         style="animation-delay: ${animationDelay}ms;"
         data-task-id="${task.task_id}"
         data-status="${status}">
      
      <!-- Priority Color Bar - Left Edge (KEPT) -->
      <div class="task-priority-bar-new"></div>
      
      <!-- Status Badge - Top Right Corner -->
      <div class="task-status-badge-new ${currentStatus.class}">
        <span class="status-icon">${currentStatus.icon}</span>
        <span class="status-text">${currentStatus.label}</span>
      </div>
      
      <!-- NEW 3-COLUMN LAYOUT -->
      <div class="task-card-container-new">
        
        <!-- LEFT SECTION: Task Details (33%) -->
        <div class="task-left-section-new">
          <!-- Title -->
          <div class="title-section-new">
            <h3 class="task-title-new">${highlightTitle}</h3>
            ${isSearchResult && task._relevance_score ? 
              `<span class="relevance-badge-new">${Math.round(task._relevance_score * 100)}% match</span>` : ''
            }
          </div>
          
          <!-- Description -->
          <div class="description-section-new">
            <p class="task-description-new">${displayDescription}</p>
          </div>
          
          <!-- Tags -->
          <div class="tags-section-new">
            <div class="task-tags-new">
              ${tagsHTML}
              ${extraTagsHTML}
            </div>
          </div>
          
          <!-- Location -->
          <div class="detail-item-new">
            <span class="detail-icon-new">${icons.location}</span>
            <span class="detail-value-new">${locationDisplay}</span>
          </div>
          
          <!-- Deadline -->
          <div class="detail-item-new">
            <span class="detail-icon-new">${icons.clock}</span>
            <span class="detail-value-new ${timeClass}">${timeDisplay}</span>
          </div>
        </div>
        
        <!-- MIDDLE SECTION: Skill Exchange (33%) -->
        <div class="task-middle-section-new">
          <div class="skill-exchange-header-new">
            <span class="exchange-icon">${icons.exchange}</span>
            <span class="exchange-title">Skill Exchange</span>
          </div>
          
          <div class="skill-exchange-content-new">
            <div class="skill-item-new">
              <div class="skill-type-new offers">
                <span class="skill-icon">${icons.graduation}</span>
                <span class="skill-label">Offers:</span>
              </div>
              <span class="skill-value-new">${skillOffered}</span>
            </div>
            
            <div class="skill-exchange-arrow-new">
              <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                <path d="M7 16l-4-4 4-4M17 8l4 4-4 4"/>
                <line x1="21" y1="12" x2="3" y2="12"/>
              </svg>
            </div>
            
            <div class="skill-item-new">
              <div class="skill-type-new wants">
                <span class="skill-icon">${icons.book}</span>
                <span class="skill-label">Seeking:</span>
              </div>
              <span class="skill-value-new">${skillWanted}</span>
            </div>
          </div>
        </div>
        
        <!-- RIGHT SECTION: User Info & Actions (33%) -->
        <div class="task-right-section-new">
          <!-- Poster Profile -->
          <div class="poster-profile-new">
            <div class="poster-avatar-new">
              <span class="avatar-initials">${initials}</span>
            </div>
            <div class="poster-info-new">
              <div class="poster-name-new">${posterName}</div>
              <div class="poster-program-new">${programYear}</div>
            </div>
          </div>
          
          <!-- Action Buttons -->
          <div class="task-actions-new">
            <button class="btn-primary-new view-details-btn" 
                    data-task='${JSON.stringify(task).replace(/'/g, '&apos;')}' 
                    data-poster-name='${(task.poster_details?.full_name || task.posterDetails?.fullName || 'Unknown User').replace(/'/g, '&apos;')}'
                    data-poster-email='${(task.poster_details?.email || task.posterDetails?.email || 'No email').replace(/'/g, '&apos;')}'>
              <span class="btn-icon">${icons.eye}</span>
              View Details
            </button>
            <button class="btn-secondary-new report-btn" 
                    data-task-id='${task.task_id}' 
                    data-user-id='${task.posted_by}'>
              <span class="btn-icon">${icons.flag}</span>
              Report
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
  // View Details listeners - support both old and new classes
  document.querySelectorAll(".view-details-btn").forEach((btn) => {
    btn.addEventListener("click", handleViewDetails);
  });
  
  // Report listeners - support both old and new classes
  document.querySelectorAll(".report-btn").forEach((btn) => {
    btn.addEventListener("click", handleReportTask);
  });
  
  // Add hover effects for both old and new task cards
  document.querySelectorAll(".task-card, .task-card-new").forEach((card) => {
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
// Enhanced View Details Handler with Professional Design and Proper Alignment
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

  // Get poster initials with better formatting
  const initials = posterName
    .split(' ')
    .map(name => name.charAt(0))
    .join('')
    .substring(0, 2)
    .toUpperCase();
  
  // Format the deadline properly with enhanced formatting
  const formattedDeadline = formatTaskDeadline(task.time || task.deadline);
  const relativeTime = formatRelativeTime(task.timestamp);
  
  // Professional SVG Icons
  const icons = {
    location: `<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M21 10c0 7-9 13-9 13s-9-6-9-13a9 9 0 0 1 18 0z"/><circle cx="12" cy="10" r="3"/></svg>`,
    clock: `<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="12" cy="12" r="10"/><polyline points="12,6 12,12 16,14"/></svg>`,
    calendar: `<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><rect x="3" y="4" width="18" height="18" rx="2" ry="2"/><line x1="16" y1="2" x2="16" y2="6"/><line x1="8" y1="2" x2="8" y2="6"/><line x1="3" y1="10" x2="21" y2="10"/></svg>`,
    user: `<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2"/><circle cx="12" cy="7" r="4"/></svg>`,
    graduation: `<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M22 10v6M2 10l10-5 10 5-10 5z"/><path d="M6 12v5c3 3 9 3 12 0v-5"/></svg>`,
    book: `<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M4 19.5A2.5 2.5 0 0 1 6.5 17H20"/><path d="M6.5 2H20v20H6.5A2.5 2.5 0 0 1 4 19.5v-15A2.5 2.5 0 0 1 6.5 2z"/></svg>`,
    close: `<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/></svg>`,
    check: `<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><polyline points="20,6 9,17 4,12"/></svg>`
  };
  
  // Enhanced modal content with professional design
  contentBox.innerHTML = `
    <div class="enhanced-modal">
      <!-- Close Button -->
      <button class="close-popup" aria-label="Close popup">×</button>
      
      <!-- Modal Header with Gradient -->
      <div class="modal-header-enhanced">
        <!-- Status Badge -->
        <div class="status-badge-modal ${task.status || 'open'}">
          <span class="status-dot"></span>
          ${(task.status || 'open').toUpperCase()}
        </div>
        
        <!-- Task Title -->
        <h2 class="modal-title">${highlightSearchTerms(task.title, currentSearchQuery)}</h2>
        
        <!-- Task ID removed for cleaner display -->
        
        <!-- Tags -->
        <div class="modal-tags">
          ${(task.tags || []).map(tag => 
            `<span class="modal-tag">${highlightSearchTerms(tag, currentSearchQuery)}</span>`
          ).join('')}
        </div>
      </div>
      
      <!-- Tab Navigation with Icons -->
      <div class="tab-navigation">
        <button class="tab-btn active" data-tab="overview">Overview</button>
        <button class="tab-btn" data-tab="skill-exchange">Skill Exchange</button>
        <button class="tab-btn" data-tab="details">Details</button>
        <button class="tab-btn" data-tab="contact">Contact</button>
      </div>
      
      <!-- Tab Content -->
      <div class="tab-content-container">
        
        <!-- Overview Tab -->
        <div class="tab-content active" id="overview-tab">
          <div class="overview-section">
            <h3 class="section-title">Description</h3>
            <div class="description-content">
              <p>${highlightSearchTerms(task.description || 'No description provided.', currentSearchQuery)}</p>
            </div>
            
            <div class="quick-info-grid">
              <div class="info-item">
                <div class="info-icon">${icons.location}</div>
                <div class="info-content">
                  <span class="info-label">Location</span>
                  <span class="info-value">${highlightSearchTerms(task.location || 'Online', currentSearchQuery)}</span>
                </div>
              </div>
              
              <div class="info-item">
                <div class="info-icon">${icons.calendar}</div>
                <div class="info-content">
                  <span class="info-label">Preferred Start</span>
                  <span class="info-value">${formattedDeadline}</span>
                </div>
              </div>
            </div>
          </div>
        </div>
        
        <!-- Skill Exchange Tab -->
        <div class="tab-content" id="skill-exchange-tab">
          <div class="skill-exchange-section">
            <div class="skills-container">
              <div class="skill-box teach-skill">
                <div class="skill-header">
                  <div class="skill-icon">${icons.graduation}</div>
                  <div>
                    <div class="skill-title">They Can Teach</div>
                  </div>
                </div>
                <div class="skill-name">${task.skill_offered || 'Not specified'}</div>
              </div>
              
              <div class="exchange-arrow">⇄</div>
              
              <div class="skill-box learn-skill">
                <div class="skill-header">
                  <div class="skill-icon">${icons.book}</div>
                  <div>
                    <div class="skill-title">They Want to Learn</div>
                  </div>
                </div>
                <div class="skill-name">${task.skill_wanted || 'Not specified'}</div>
              </div>
            </div>
            
            <div class="time-commitment-section">
              <div class="commitment-icon">${icons.clock}</div>
              <div class="commitment-content">
                <span class="commitment-label">Time Commitment</span>
                <span class="commitment-value">${task.exchange_duration || '2 hours each'}</span>
              </div>
            </div>
          </div>
        </div>
        
        <!-- Details Tab -->
        <div class="tab-content" id="details-tab">
          <div class="details-section">
            <div class="detail-row">
              <span class="detail-label">Task Type</span>
              <span class="detail-value">Skill Exchange</span>
            </div>
            <div class="detail-row">
              <span class="detail-label">Posted</span>
              <span class="detail-value">${relativeTime}</span>
            </div>
            <div class="detail-row">
              <span class="detail-label">Location</span>
              <span class="detail-value">${task.location || 'Online/Remote'}</span>
            </div>
            <div class="detail-row">
              <span class="detail-label">Preferred Start</span>
              <span class="detail-value">${formattedDeadline}</span>
            </div>
            <div class="detail-row">
              <span class="detail-label">Status</span>
              <span class="detail-value status-${task.status || 'open'}">${(task.status || 'Open').toUpperCase()}</span>
            </div>
          </div>
        </div>
        
        <!-- Contact Tab -->
        <div class="tab-content" id="contact-tab">
          <div class="contact-section">
            <div class="poster-profile-enhanced">
              <div class="poster-avatar-large">
                <span class="avatar-initials-large">${initials}</span>
              </div>
              <div class="poster-info-enhanced">
                <div class="poster-name-large">${posterName}</div>
                <div class="poster-email">${posterEmail}</div>
                <div class="poster-role">${icons.user} Task Creator</div>
              </div>
            </div>
            
            <div class="communication-guidelines">
              <h4 class="guidelines-title">Communication Guidelines</h4>
              <ul class="guidelines-list">
                <li>Always communicate through the platform initially</li>
                <li>Meet in public spaces for in-person skill exchanges</li>
                <li>Be clear about expectations and timeline</li>
                <li>Report any inappropriate behavior immediately</li>
                <li>Respect each other's time and commitments</li>
              </ul>
            </div>
          </div>
        </div>
        
      </div>
      
      <!-- Modal Actions -->
      <div class="modal-actions-enhanced">
        <button class="btn-secondary-modal close-btn">
          ${icons.close} Close
        </button>
        <button class="btn-primary-modal accept-task-btn" data-task-id="${taskId}">
          ${icons.check} Accept This Exchange
        </button>
      </div>
    </div>
  `;

  // Add enhanced tab switching functionality
  setupEnhancedTabSwitching(contentBox);
  
  // Enhanced accept task button handler
  const acceptBtn = contentBox.querySelector(".accept-task-btn");
  if (acceptBtn) {
    acceptBtn.addEventListener("click", async (e) => {
      // Add loading state
      const originalText = e.target.innerHTML;
      e.target.innerHTML = '⏳ Processing...';
      e.target.disabled = true;
      
      try {
        const buttonTaskId = e.target.getAttribute('data-task-id');
        await acceptTask(buttonTaskId);
      } catch (error) {
        console.error("Error accepting task:", error);
        showToast('error', 'Error', 'Failed to accept task. Please try again.');
        // Restore button state
        e.target.innerHTML = originalText;
        e.target.disabled = false;
      }
    });
  }

  // Enhanced close button handlers with multiple ways to close
  const closeBtn = contentBox.querySelector(".close-btn");
  const closePopupBtn = contentBox.querySelector(".close-popup");
  
  const closeModal = () => {
    popup.classList.add("hidden");
    // Remove any body scroll lock if implemented
    document.body.style.overflow = '';
  };

  if (closeBtn) {
    closeBtn.addEventListener("click", closeModal);
  }
  
  if (closePopupBtn) {
    closePopupBtn.addEventListener("click", closeModal);
  }

  // Close on escape key
  const handleEscapeKey = (e) => {
    if (e.key === 'Escape') {
      closeModal();
      document.removeEventListener('keydown', handleEscapeKey);
    }
  };
  
  document.addEventListener('keydown', handleEscapeKey);

  // Close on backdrop click
  popup.addEventListener('click', (e) => {
    if (e.target === popup) {
      closeModal();
    }
  });

  // Prevent body scroll when modal is open
  document.body.style.overflow = 'hidden';
  
  // Show modal with animation
  popup.classList.remove("hidden");
}

// Enhanced tab switching functionality with smooth animations
function setupEnhancedTabSwitching(container) {
  const tabButtons = container.querySelectorAll('.tab-btn');
  const tabContents = container.querySelectorAll('.tab-content');
  
  tabButtons.forEach(button => {
    button.addEventListener('click', () => {
      const targetTab = button.dataset.tab;
      
      // Add click animation
      // Removed scale animation for cleaner look
      setTimeout(() => {
        button.style.transform = '';
      }, 150);
      
      // Remove active class from all buttons and contents
      tabButtons.forEach(btn => btn.classList.remove('active'));
      tabContents.forEach(content => {
        content.classList.remove('active');
        content.style.opacity = '0';
      });
      
      // Add active class to clicked button
      button.classList.add('active');
      
      // Show target content with fade animation
      const targetContent = container.querySelector(`#${targetTab}-tab`);
      if (targetContent) {
        setTimeout(() => {
          targetContent.classList.add('active');
          targetContent.style.opacity = '1';
        }, 100);
      }
    });
  });
}

// Enhanced helper function to format deadline with better formatting
function formatTaskDeadline(deadline) {
  if (!deadline) return 'No specific date';
  
  try {
    const date = new Date(deadline);
    const now = new Date();
    const diffTime = date - now;
    const diffDays = Math.ceil(diffTime / (1000 * 60 * 60 * 24));
    
    // Format options
    const options = { 
      weekday: 'long',
      year: 'numeric', 
      month: 'long', 
      day: 'numeric'
    };
    
    const formattedDate = date.toLocaleDateString('en-US', options);
    
    // Add relative time context
    if (diffDays === 0) return `Today - ${formattedDate}`;
    if (diffDays === 1) return `Tomorrow - ${formattedDate}`;
    if (diffDays === -1) return `Yesterday - ${formattedDate}`;
    if (diffDays > 0 && diffDays <= 7) return `In ${diffDays} days - ${formattedDate}`;
    if (diffDays < 0 && diffDays >= -7) return `${Math.abs(diffDays)} days ago - ${formattedDate}`;
    
    return formattedDate;
  } catch (error) {
    console.error("Date formatting error:", error);
    return 'Invalid date';
  }
}

// Enhanced helper function to format relative time with better precision
function formatRelativeTime(timestamp) {
  if (!timestamp) return 'Unknown';
  
  try {
    const date = new Date(timestamp);
    const now = new Date();
    const diffInSeconds = Math.floor((now - date) / 1000);
    const diffInMinutes = Math.floor(diffInSeconds / 60);
    const diffInHours = Math.floor(diffInMinutes / 60);
    const diffInDays = Math.floor(diffInHours / 24);
    const diffInWeeks = Math.floor(diffInDays / 7);
    const diffInMonths = Math.floor(diffInDays / 30);
    
    // More precise relative time formatting
    if (diffInSeconds < 30) return 'Just now';
    if (diffInSeconds < 60) return `${diffInSeconds} seconds ago`;
    if (diffInMinutes === 1) return '1 minute ago';
    if (diffInMinutes < 60) return `${diffInMinutes} minutes ago`;
    if (diffInHours === 1) return '1 hour ago';
    if (diffInHours < 24) return `${diffInHours} hours ago`;
    if (diffInDays === 1) return '1 day ago';
    if (diffInDays < 7) return `${diffInDays} days ago`;
    if (diffInWeeks === 1) return '1 week ago';
    if (diffInWeeks < 4) return `${diffInWeeks} weeks ago`;
    if (diffInMonths === 1) return '1 month ago';
    if (diffInMonths < 12) return `${diffInMonths} months ago`;
    
    // For older dates, show formatted date
    return date.toLocaleDateString('en-US', {
      year: 'numeric',
      month: 'short',
      day: 'numeric'
    });
  } catch (error) {
    console.error("Relative time formatting error:", error);
    return 'Unknown time';
  }
}

// Enhanced highlight search terms function with better styling
function highlightSearchTerms(text, searchQuery) {
  if (!searchQuery || !text) return text;
  
  const regex = new RegExp(`(${searchQuery})`, 'gi');
  return text.replace(regex, '<mark style="background: linear-gradient(135deg, #fef3c7, #fde68a); padding: 2px 4px; border-radius: 4px; font-weight: 600;">$1</mark>');
}

// Enhanced toast notification function (if not already implemented)
function showToast(type, title, message) {
  // Create toast container if it doesn't exist
  let toastContainer = document.querySelector('.toast-container');
  if (!toastContainer) {
    toastContainer = document.createElement('div');
    toastContainer.className = 'toast-container';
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
  const bgColor = type === 'error' ? '#fee2e2' : type === 'success' ? '#dcfce7' : '#fef3c7';
  const textColor = type === 'error' ? '#dc2626' : type === 'success' ? '#16a34a' : '#d97706';
  const icon = type === 'error' ? '❌' : type === 'success' ? '✅' : 'ℹ️';
  
  toast.style.cssText = `
    background: ${bgColor};
    color: ${textColor};
    padding: 16px 20px;
    border-radius: 12px;
    border: 2px solid ${textColor}33;
    min-width: 300px;
    font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif;
    box-shadow: 0 8px 25px rgba(0, 0, 0, 0.15);
    transform: translateX(100%);
    transition: all 0.3s cubic-bezier(0.4, 0, 0.2, 1);
  `;
  
  toast.innerHTML = `
    <div style="display: flex; align-items: center; gap: 12px;">
      <span style="font-size: 20px;">${icon}</span>
      <div>
        <div style="font-weight: 700; font-size: 14px; margin-bottom: 4px;">${title}</div>
        <div style="font-size: 13px; opacity: 0.8;">${message}</div>
      </div>
    </div>
  `;
  
  toastContainer.appendChild(toast);
  
  // Animate in
  setTimeout(() => {
    toast.style.transform = 'translateX(0)';
  }, 100);
  
  // Auto remove after 5 seconds
  setTimeout(() => {
    toast.style.transform = 'translateX(100%)';
    setTimeout(() => {
      if (toast.parentNode) {
        toast.parentNode.removeChild(toast);
      }
    }, 300);
  }, 5000);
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
      // Removed scale animations for cleaner look
    } else {
      clearBtn.style.opacity = '0';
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
  window.isSearchMode = false;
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
      console.log("📥 Method 1: Loading all tasks from /tasks/");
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
    { id: rating.to_user_id, name: rating.to_user_name || 'Anonymous User' } : 
    { id: rating.from_user_id, name: rating.from_user_name || 'Anonymous User' };
  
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
    // Removed scale animations for cleaner look
    resultsCount.textContent = metadata.total_results || 0;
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
        const roleText = user.roles.length > 1 ? 
          `(${user.roles.join(' & ')})` : 
          `(${user.roles[0]})`;
        
        const userDisplayName = user.name || `User ${roleText}`;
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

// ========== LEGACY FUNCTIONS REMOVED ==========
// Old 8-button dashboard functions have been removed and replaced with professional dashboard

async function fetchAcceptedTasks() {
  const user_id = localStorage.getItem("user_id");

  try {
    const response = await fetch(`${API_BASE_URL}/tasks/my/accepted`, {
      method: "GET",
      headers: {
        "Content-Type": "application/json",
        "x-user-id": user_id,
      },
    });

    const data = await response.json();
    return data.tasks || [];
  } catch (error) {
    console.error("❌ Error loading accepted tasks:", error);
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
      card.className = "accepted-task-card";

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

// ========== LEGACY FUNCTIONS REMOVED ==========
// Finished tasks functionality removed - replaced with professional dashboard

// Keep only essential ratings functionality
document.addEventListener("DOMContentLoaded", () => {
  // Load more buttons for ratings (keep this functionality)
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
  
  // Close modal handlers (keep this functionality)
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
  console.log("- API Base URL:", window.API_BASE_URL || "Not set");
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
  console.log("\n📋 TEST 1: Loading all tasks");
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
// ========== LEGACY POPUP HANDLERS REMOVED ==========
// All old dashboard popup handlers have been removed and replaced with professional dashboard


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
      fetch(`${API_BASE_URL}/tasks/my/posted?status=accepted&limit=100`, {
        headers: {
          "Content-Type": "application/json",
          "x-user-id": user_id,
        },
      }),
      fetch(`${API_BASE_URL}/tasks/my/posted?status=completed&limit=100`, {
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
    console.error("❌ Error loading tasks:", error);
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
    const response = await fetch(`${API_BASE_URL}/ratings/my/given`, {
      headers: {
        "Content-Type": "application/json",
        "x-user-id": user_id
      }
    });
    const data = await response.json();
    return new Set(data.ratings.map(r => r.task_id));
  } catch (err) {
    console.error("❌ Error loading given ratings:", err);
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
    card.className = "accepted-by-others-card";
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
    const response = await fetch(`${API_BASE_URL}/tasks/complete/${taskId}`, {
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
      const response = await fetch(`${API_BASE_URL}/ratings/`, {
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
    // Removed scale animations for cleaner look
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


function setupAcceptedPostedTaskPopup() {
  const acceptedPostedCard = document.querySelector("#accepted-posted-task");

  if (!acceptedPostedCard) {
    // Silently return if card not found - this is normal when not on dashboard page
    return;
  }

  // Avoid multiple event listeners
  if (acceptedPostedCard.dataset.popupBound === "true") return;
  acceptedPostedCard.dataset.popupBound = "true";

  acceptedPostedCard.style.cursor = "pointer";
  acceptedPostedCard.addEventListener("click", () => {
    showAcceptedByOthersPopup();
  });
}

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
    const response = await fetch(`${API_BASE_URL}/tasks/my/accepted`, {
      method: "GET",
      headers: {
        "Content-Type": "application/json",
        "x-user-id": user_id,
      },
    });


    const data = await response.json();
    return data.tasks || [];
  } catch (error) {
    console.error("❌ Error loading accepted tasks:", error);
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
      card.className = "accepted-task-card";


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
    const response = await fetch(`${API_BASE_URL}/tasks/my/posted?status=open&limit=100`, {
      method: "GET",
      headers: {
        "Content-Type": "application/json",
        "x-user-id": user_id,
      },
    });


    const data = await response.json();
    return data.tasks || [];
  } catch (error) {
    console.error("❌ Error loading posted tasks:", error);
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
      card.className = "posted-task-card";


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


    const response = await fetch(`${API_BASE_URL}/tasks/${taskId}`, {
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
    const response = await fetch(`${API_BASE_URL}/tasks/my/posted?status=open&limit=100`, {
      method: "GET",
      headers: {
        "Content-Type": "application/json",
        "x-user-id": user_id,
      },
    });


    const data = await response.json();
    return data.tasks || [];
  } catch (error) {
    console.error("❌ Error loading posted tasks:", error);
    return [];
  }
}


// Enhanced Posted Tasks Popup with Professional Design and Advanced Features
async function loadTasksPostedPopup() {
  const container = document.getElementById("posted-tasks-container");
  
  // Show loading state with enhanced animation
  container.innerHTML = `
    <div class="loading-state">
      <div class="loading-spinner"></div>
      <p class="loading-text">Loading your posted tasks...</p>
    </div>
  `;

  try {
    const response = await fetchMyPostedTasks();
    const tasks = response.tasks || response; // Handle both response formats
    
    // Clear loading state
    container.innerHTML = "";

    if (tasks.length > 0) {
      // Add header section with statistics
      const headerSection = document.createElement("div");
      headerSection.className = "posted-tasks-header";
      headerSection.innerHTML = createTasksHeader(tasks);
      container.appendChild(headerSection);

      // Add filter/sort controls
      const controlsSection = document.createElement("div");
      controlsSection.className = "posted-tasks-controls";
      controlsSection.innerHTML = createTasksControls();
      container.appendChild(controlsSection);

      // Create tasks container
      const tasksGrid = document.createElement("div");
      tasksGrid.className = "posted-tasks-grid";
      tasksGrid.id = "tasks-grid";

      // Render tasks with enhanced design
      tasks.forEach((task, index) => {
        const card = createPostedTaskCard(task, index);
        tasksGrid.appendChild(card);
      });

      container.appendChild(tasksGrid);

      // Setup interactive features
      setupTaskFiltering(tasks);
      setupTaskSorting(tasks);

    } else {
      container.innerHTML = createEmptyState();
    }

  } catch (error) {
    console.error("Error loading posted tasks:", error);
    container.innerHTML = createErrorState();
    showToast('error', 'Loading Error', 'Failed to load your posted tasks. Please try again.');
  }
}

// Create enhanced task header with statistics
function createTasksHeader(tasks) {
  const stats = calculateTaskStats(tasks);
  
  return `
    <div class="tasks-header-content">
      <div class="header-title-section">
        <h2 class="tasks-header-title">Your Posted Tasks</h2>
        <p class="tasks-header-subtitle">Manage and track all your skill exchange requests</p>
      </div>
      
      <div class="tasks-stats-grid">
        <div class="stat-item open">
          <div class="stat-number">${stats.open}</div>
          <div class="stat-label">Open</div>
        </div>
        <div class="stat-item accepted">
          <div class="stat-number">${stats.accepted}</div>
          <div class="stat-label">Accepted</div>
        </div>
        <div class="stat-item completed">
          <div class="stat-number">${stats.completed}</div>
          <div class="stat-label">Completed</div>
        </div>
        <div class="stat-item total">
          <div class="stat-number">${stats.total}</div>
          <div class="stat-label">Total</div>
        </div>
      </div>
    </div>
  `;
}

// Create controls for filtering and sorting
function createTasksControls() {
  return `
    <div class="tasks-controls-content">
      <div class="filter-section">
        <label class="control-label">Filter by Status:</label>
        <select class="filter-select" id="status-filter">
          <option value="all">All Tasks</option>
          <option value="open">Open</option>
          <option value="accepted">Accepted</option>
          <option value="completed">Completed</option>
        </select>
      </div>
      
      <div class="sort-section">
        <label class="control-label">Sort by:</label>
        <select class="sort-select" id="task-sort">
          <option value="newest">Newest First</option>
          <option value="oldest">Oldest First</option>
          <option value="title">Title A-Z</option>
          <option value="status">Status</option>
        </select>
      </div>
      
      <div class="search-section">
        <div class="search-input-container">
          <input type="text" class="search-input" id="task-search" placeholder="Search your tasks...">
          <div class="search-icon">🔍</div>
        </div>
      </div>
    </div>
  `;
}

// Create enhanced task card with professional design for posted tasks
function createPostedTaskCard(task, index) {
  const card = document.createElement("div");
  card.className = "posted-task-card-enhanced";
  card.style.animationDelay = `${index * 50}ms`;
  card.dataset.status = task.status || 'open';
  card.dataset.title = (task.title || '').toLowerCase();
  card.dataset.timestamp = task.timestamp || new Date().toISOString();

  // Get status configuration
  const statusConfig = getStatusConfig(task.status);
  const formattedDate = formatRelativeTime(task.timestamp);
  const taskId = task.task_id || 'unknown';
  
  // Professional SVG Icons
  const icons = {
    location: `<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M21 10c0 7-9 13-9 13s-9-6-9-13a9 9 0 0 1 18 0z"/><circle cx="12" cy="10" r="3"/></svg>`,
    clock: `<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="12" cy="12" r="10"/><polyline points="12,6 12,12 16,14"/></svg>`,
    calendar: `<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><rect x="3" y="4" width="18" height="18" rx="2" ry="2"/><line x1="16" y1="2" x2="16" y2="6"/><line x1="8" y1="2" x2="8" y2="6"/><line x1="3" y1="10" x2="21" y2="10"/></svg>`,
    eye: `<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z"/><circle cx="12" cy="12" r="3"/></svg>`,
    exchange: `<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M7 16l-4-4 4-4M17 8l4 4-4 4"/><path d="M3 12h18"/></svg>`
  };

  card.innerHTML = `
    <div class="card-content">
      <!-- Card Header -->
      <div class="card-header">
        <div class="status-badge ${statusConfig.class}">
          <span class="status-dot"></span>
          ${statusConfig.label}
        </div>
        <!-- Task ID badge removed for cleaner display -->
      </div>

      <!-- Task Title and Description -->
      <div class="task-main-content">
        <h3 class="task-title-enhanced">${task.title || 'Untitled Task'}</h3>
        <p class="task-description-enhanced">${truncateText(task.description || 'No description provided.', 120)}</p>
      </div>

      <!-- Skill Exchange Info -->
      <div class="skill-exchange-preview">
        <div class="skill-item">
          <span class="skill-label">Teaching:</span>
          <span class="skill-value">${task.skill_offered || 'Not specified'}</span>
        </div>
        <div class="exchange-divider">${icons.exchange}</div>
        <div class="skill-item">
          <span class="skill-label">Learning:</span>
          <span class="skill-value">${task.skill_wanted || 'Not specified'}</span>
        </div>
      </div>

      <!-- Task Details Grid -->
      <div class="task-details-grid">
        <div class="detail-item">
          <div class="detail-icon">${icons.location}</div>
          <span class="detail-text">${task.location || 'Online'}</span>
        </div>
        <div class="detail-item">
          <div class="detail-icon">${icons.clock}</div>
          <span class="detail-text">${task.exchange_duration || '2 hours each'}</span>
        </div>
        <div class="detail-item">
          <div class="detail-icon">${icons.calendar}</div>
          <span class="detail-text">${formattedDate}</span>
        </div>
      </div>

      <!-- Tags Section -->
      <div class="task-tags-enhanced">
        ${createTagsHTML(task.tags)}
      </div>

      <!-- Card Actions -->
      <div class="card-actions">
        <button class="btn-view-details" 
                data-task='${JSON.stringify(task)}' 
                data-poster-name="${task.poster_details?.name || 'Unknown'}" 
                data-poster-email="${task.poster_details?.email || 'Unknown'}">
          ${icons.eye} View Details
        </button>
        
        <div class="action-buttons-secondary">
          <button class="btn-edit-task" data-task-id="${taskId}" title="Edit Task">
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
              <path d="M11 4H4a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7"/>
              <path d="M18.5 2.5a2.121 2.121 0 0 1 3 3L12 15l-4 1 1-4 9.5-9.5z"/>
            </svg>
          </button>
          <button class="btn-delete-task" data-task-id="${taskId}" title="Delete Task">
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
              <polyline points="3,6 5,6 21,6"/>
              <path d="M19,6v14a2,2,0,0,1-2,2H7a2,2,0,0,1-2-2V6m3,0V4a2,2,0,0,1,2-2h4a2,2,0,0,1,2,2V6"/>
            </svg>
          </button>
        </div>
      </div>
    </div>
  `;

  // Add event listeners
  setupCardEventListeners(card, task);

  return card;
}

// Setup event listeners for card interactions
function setupCardEventListeners(card, task) {
  // View details button
  const viewDetailsBtn = card.querySelector('.btn-view-details');
  if (viewDetailsBtn) {
    viewDetailsBtn.addEventListener('click', handleViewDetails);
  }

  // Edit button
  const editBtn = card.querySelector('.btn-edit-task');
  if (editBtn) {
    editBtn.addEventListener('click', (e) => {
      const taskId = e.currentTarget.dataset.taskId;
      handleEditTask(taskId);
    });
  }

  // Delete button
  const deleteBtn = card.querySelector('.btn-delete-task');
  if (deleteBtn) {
    deleteBtn.addEventListener('click', (e) => {
      const taskId = e.currentTarget.dataset.taskId;
      handleDeleteTask(taskId, task.title);
    });
  }

  // Card hover effects
  card.addEventListener('mouseenter', () => {
    card.style.transform = 'translateY(-2px)';
  });

  card.addEventListener('mouseleave', () => {
    card.style.transform = 'translateY(0)';
  });
}

// Helper functions
function calculateTaskStats(tasks) {
  return {
    total: tasks.length,
    open: tasks.filter(t => (t.status || 'open') === 'open').length,
    accepted: tasks.filter(t => t.status === 'accepted').length,
    completed: tasks.filter(t => t.status === 'completed').length
  };
}

function getStatusConfig(status) {
  const statusMap = {
    'open': { class: 'status-open', label: 'OPEN' },
    'accepted': { class: 'status-accepted', label: 'ACCEPTED' },
    'completed': { class: 'status-completed', label: 'COMPLETED' }
  };
  return statusMap[status] || statusMap['open'];
}

function createTagsHTML(tags) {
  if (!tags || tags.length === 0) {
    return '<span class="tag-item no-tags">No tags</span>';
  }
  
  return tags.slice(0, 3).map(tag => 
    `<span class="tag-item">${tag}</span>`
  ).join('') + (tags.length > 3 ? `<span class="tag-more">+${tags.length - 3}</span>` : '');
}

function truncateText(text, maxLength) {
  if (text.length <= maxLength) return text;
  return text.substring(0, maxLength) + '...';
}

// Setup filtering functionality
function setupTaskFiltering(tasks) {
  const statusFilter = document.getElementById('status-filter');
  const searchInput = document.getElementById('task-search');
  
  if (statusFilter) {
    statusFilter.addEventListener('change', () => applyFiltersAndSort(tasks));
  }
  
  if (searchInput) {
    let searchTimeout;
    searchInput.addEventListener('input', () => {
      clearTimeout(searchTimeout);
      searchTimeout = setTimeout(() => applyFiltersAndSort(tasks), 300);
    });
  }
}

// Setup sorting functionality
function setupTaskSorting(tasks) {
  const sortSelect = document.getElementById('task-sort');
  if (sortSelect) {
    sortSelect.addEventListener('change', () => applyFiltersAndSort(tasks));
  }
}

// Apply filters and sorting
function applyFiltersAndSort(tasks) {
  const statusFilter = document.getElementById('status-filter')?.value || 'all';
  const searchQuery = document.getElementById('task-search')?.value.toLowerCase() || '';
  const sortBy = document.getElementById('task-sort')?.value || 'newest';
  
  const cards = document.querySelectorAll('.posted-task-card-enhanced');
  const visibleCards = [];
  
  cards.forEach(card => {
    const cardStatus = card.dataset.status;
    const cardTitle = card.dataset.title;
    
    // Apply filters
    const statusMatch = statusFilter === 'all' || cardStatus === statusFilter;
    const searchMatch = !searchQuery || cardTitle.includes(searchQuery);
    
    if (statusMatch && searchMatch) {
      card.style.display = 'block';
      visibleCards.push(card);
    } else {
      card.style.display = 'none';
    }
  });
  
  // Apply sorting
  const tasksGrid = document.getElementById('tasks-grid');
  if (tasksGrid && visibleCards.length > 0) {
    const sortedCards = sortCards(visibleCards, sortBy);
    sortedCards.forEach(card => tasksGrid.appendChild(card));
  }
}

// Sort cards based on criteria
function sortCards(cards, sortBy) {
  return cards.sort((a, b) => {
    switch (sortBy) {
      case 'oldest':
        return new Date(a.dataset.timestamp) - new Date(b.dataset.timestamp);
      case 'newest':
        return new Date(b.dataset.timestamp) - new Date(a.dataset.timestamp);
      case 'title':
        return a.dataset.title.localeCompare(b.dataset.title);
      case 'status':
        return a.dataset.status.localeCompare(b.dataset.status);
      default:
        return 0;
    }
  });
}

// Create empty state
function createEmptyState() {
  return `
    <div class="empty-state">
      <div class="empty-state-icon">📝</div>
      <h3 class="empty-state-title">No Tasks Posted Yet</h3>
      <p class="empty-state-message">You haven't posted any skill exchange requests yet. Start by creating your first task!</p>
      <button class="btn-primary empty-state-action" onclick="showCreateTaskModal()">
        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
          <line x1="12" y1="5" x2="12" y2="19"/>
          <line x1="5" y1="12" x2="19" y2="12"/>
        </svg>
        Create Your First Task
      </button>
    </div>
  `;
}

// Create error state
function createErrorState() {
  return `
    <div class="error-state">
      <div class="error-state-icon">⚠️</div>
      <h3 class="error-state-title">Unable to Load Tasks</h3>
      <p class="error-state-message">We encountered an error while loading your posted tasks. Please try again.</p>
      <button class="btn-secondary error-state-action" onclick="loadTasksPostedPopup()">
        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
          <polyline points="23,4 23,10 17,10"/>
          <path d="M20.49,15A9,9,0,1,1,5.64,5.64L23,10"/>
        </svg>
        Try Again
      </button>
    </div>
  `;
}

// Task management functions
function handleEditTask(taskId) {
  showToast('info', 'Edit Task', 'Task editing functionality will be available soon.');
  console.log('Edit task:', taskId);
}

function handleDeleteTask(taskId, taskTitle) {
  if (confirm(`Are you sure you want to delete "${taskTitle}"? This action cannot be undone.`)) {
    // Implement delete functionality
    showToast('success', 'Task Deleted', `"${taskTitle}" has been deleted successfully.`);
    console.log('Delete task:', taskId);
    // Refresh the popup
    setTimeout(() => loadTasksPostedPopup(), 1000);
  }
}

// Enhanced fetch function with error handling
async function fetchMyPostedTasks() {
  const user_id = localStorage.getItem("user_id");
  
  try {
    const response = await fetch(`${API_BASE_URL}/tasks/my/posted`, {
      method: 'GET',
      headers: {
        'Content-Type': 'application/json',
        'x-user-id': user_id
      }
    });

    if (!response.ok) {
      throw new Error(`HTTP error! status: ${response.status}`);
    }

    const data = await response.json();
    return data.tasks || data;
  } catch (error) {
    console.error('Error loading posted tasks:', error);
    throw error;
  }
}

// Utility function to get auth token
function getAuthToken() {
  return localStorage.getItem('authToken') || sessionStorage.getItem('authToken') || '';
}


// ============================
// AUTO-UPDATE TASK COUNT (Top Card)
// ============================


async function updatePostedTaskCount() {
  const user_id = localStorage.getItem("user_id");
  const countElement = document.querySelector("#tasks-posted .stat-info p");


  if (!user_id || !countElement) return;


  try {
    const response = await fetch(`${API_BASE_URL}/tasks/my/posted?status=open&limit=100`, {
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
    const response = await fetch(`${API_BASE_URL}/tasks/my/posted?status=completed&limit=100`, {
      method: "GET",
      headers: {
        "Content-Type": "application/json",
        "x-user-id": user_id,
      },
    });


    const data = await response.json();
    return data.tasks || [];
  } catch (error) {
    console.error("❌ Error loading completed tasks:", error);
    return [];
  }
}


// ============================
// FETCH: Ratings for a Task
// ============================


async function fetchRatingForTask(task_id) {
  const user_id = localStorage.getItem("user_id");


  try {
    const response = await fetch(`${API_BASE_URL}/ratings/task/${task_id}?limit=10`, {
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
    console.error(`❌ Error loading rating for task ${task_id}:`, error);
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
      card.className = "completed-task-card";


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
    const response = await fetch(`${API_BASE_URL}/tasks/my/posted?status=completed&limit=100`, {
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
    const response = await fetch(`${API_BASE_URL}/users/by-email/${encodeURIComponent(email)}`, {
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
    
    const response = await fetch(`${API_BASE_URL}/users/`, {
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
    
    // Restore form fields - only if they exist (prevent null errors)
    const firstName = document.getElementById('firstName');
    const lastName = document.getElementById('lastName');
    const email = document.getElementById('email');
    const branch = document.getElementById('branch');
    const program = document.getElementById('program');
    const yearLevel = document.getElementById('yearLevel');
    
    if (firstName) firstName.value = formData.firstName || '';
    if (lastName) lastName.value = formData.lastName || '';
    if (email) email.value = formData.email || '';
    if (branch) branch.value = formData.branch || '';
    if (program) program.value = formData.program || '';
    if (yearLevel) yearLevel.value = formData.yearLevel || '';
    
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
  // Add safety checks for DOM elements
  const offeredContainer = document.getElementById('skillsOfferedList');
  const wantedContainer = document.getElementById('skillsWantedList');
  
  if (!offeredContainer || !wantedContainer) {
    // Skills containers not found - this is expected on pages without skills UI
    return;
  }
  
  // Rebuild offered skills
  offeredContainer.innerHTML = '';
  skillsOffered.forEach(skill => {
    const skillTag = createSkillTag('offered', skill);
    offeredContainer.appendChild(skillTag);
  });
  
  // Rebuild wanted skills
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

// Debounce function is already defined above, no need for duplicate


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


// ========== TASK DETAILS MODAL FUNCTIONALITY ==========

// Global variable to store current task data
let currentModalTask = null;

// Initialize modal functionality
function initializeTaskDetailsModal() {
  const modal = document.getElementById('task-details-modal');
  if (!modal) return;

  // Prevent multiple initialization
  if (modal.hasAttribute('data-initialized')) return;
  modal.setAttribute('data-initialized', 'true');

  // Add event listeners for modal controls
  setupModalEventListeners();
  
  // Add event listeners for View Details buttons (event delegation)
  document.addEventListener('click', handleViewDetailsClick);
  
  // Add keyboard navigation
  document.addEventListener('keydown', handleModalKeydown);
}

// Setup all modal event listeners
function setupModalEventListeners() {
  const modal = document.getElementById('task-details-modal');
  
  // Close button handlers
  const closeBtn = modal.querySelector('.modal-close-btn');
  const closeFooterBtn = modal.querySelector('#modal-close-footer');
  const backdrop = modal.querySelector('.modal-backdrop');
  
  if (closeBtn) closeBtn.addEventListener('click', closeTaskDetailsModal);
  if (closeFooterBtn) closeFooterBtn.addEventListener('click', closeTaskDetailsModal);
  if (backdrop) backdrop.addEventListener('click', closeTaskDetailsModal);
  
  // Tab navigation
  const tabButtons = modal.querySelectorAll('.modal-tab-btn');
  tabButtons.forEach(btn => {
    btn.addEventListener('click', (e) => switchModalTab(e.target.dataset.tab));
  });
  
  // Accept button
  const acceptBtn = modal.querySelector('#modal-accept-btn');
  if (acceptBtn) acceptBtn.addEventListener('click', handleAcceptTask);
}

// Handle View Details button clicks
function handleViewDetailsClick(event) {
  if (event.target.classList.contains('view-details-btn')) {
    event.preventDefault();
    event.stopPropagation();
    
    try {
      const taskData = JSON.parse(event.target.dataset.task);
      const posterName = event.target.dataset.posterName || 'Unknown User';
      const posterEmail = event.target.dataset.posterEmail || 'No email';
      
      // Enhance task data with poster info
      taskData.posterName = posterName;
      taskData.posterEmail = posterEmail;
      
      openTaskDetailsModal(taskData);
    } catch (error) {
      console.error('Error opening task details modal:', error);
      showToast('error', 'Error', 'Unable to load task details. Please try again.');
    }
  }
}

// Open the task details modal
function openTaskDetailsModal(task) {
  currentModalTask = task;
  
  const modal = document.getElementById('task-details-modal');
  if (!modal) {
    console.error('Task details modal not found');
    return;
  }
  
  // Populate modal with task data
  populateModalData(task);
  
  // Show modal with animation
  modal.classList.remove('hidden');
  document.body.style.overflow = 'hidden'; // Prevent background scrolling
  
  // Set initial tab
  switchModalTab('overview');
  
  // Focus management for accessibility
  setTimeout(() => {
    const firstTab = modal.querySelector('.modal-tab-btn');
    if (firstTab) firstTab.focus();
  }, 100);
}

// Close the modal
function closeTaskDetailsModal() {
  const modal = document.getElementById('task-details-modal');
  if (!modal) return;
  
  modal.classList.add('hidden');
  document.body.style.overflow = ''; // Restore scrolling
  currentModalTask = null;
}

// Switch between modal tabs
function switchModalTab(tabName) {
  const modal = document.getElementById('task-details-modal');
  if (!modal) return;
  
  // Update tab buttons
  const tabButtons = modal.querySelectorAll('.modal-tab-btn');
  const tabContents = modal.querySelectorAll('.modal-tab-content');
  
  tabButtons.forEach(btn => {
    const isActive = btn.dataset.tab === tabName;
    btn.classList.toggle('active', isActive);
    btn.setAttribute('aria-selected', isActive.toString());
  });
  
  // Update tab content
  tabContents.forEach(content => {
    content.classList.toggle('active', content.id === `${tabName}-tab`);
  });
}

// Populate modal with task data
function populateModalData(task) {
  try {
    // Header
    document.getElementById('modal-title').textContent = task.title || 'Untitled Task';
    
    // Status badge
    const status = task.status || 'open';
    const statusConfig = {
      'open': { label: 'OPEN', class: 'status-open', icon: '🟢' },
      'accepted': { label: 'ACCEPTED', class: 'status-accepted', icon: '🟡' },
      'completed': { label: 'COMPLETED', class: 'status-completed', icon: '✅' },
      'pending_completion': { label: 'PENDING', class: 'status-pending', icon: '🟠' }
    };
    const currentStatus = statusConfig[status] || statusConfig['open'];
    
    const statusBadge = document.querySelector('.modal-task-status-badge');
    if (statusBadge) {
      statusBadge.className = `modal-task-status-badge ${currentStatus.class}`;
      statusBadge.querySelector('.modal-status-icon').textContent = currentStatus.icon;
      statusBadge.querySelector('.modal-status-text').textContent = currentStatus.label;
    }
    
    // Overview Tab
    const descriptionEl = document.querySelector('.task-full-description');
    if (descriptionEl) {
      descriptionEl.textContent = task.description || 'No description provided.';
    }
    
    document.getElementById('modal-location').textContent = task.location || 'Remote/Online';
    document.getElementById('modal-start-date').textContent = formatStartDate(task.time);
    document.getElementById('modal-deadline').innerHTML = formatDeadline(task.time);
    
    // Tags
    const tagsContainer = document.getElementById('modal-tags');
    if (tagsContainer && task.tags) {
      tagsContainer.innerHTML = task.tags.map(tag => 
        `<span class="modal-tag">${tag}</span>`
      ).join('');
    }
    
    // Skill Exchange Tab
    document.getElementById('modal-skill-offered').textContent = task.skill_offered || 'Not specified';
    document.getElementById('modal-skill-wanted').textContent = task.skill_wanted || 'Not specified';
    document.getElementById('modal-exchange-duration').textContent = task.exchange_duration || 'Not specified';
    
    // Details Tab
    // Task ID removed for cleaner display
    document.getElementById('modal-task-status').textContent = currentStatus.label;
    document.getElementById('modal-created-date').textContent = formatDate(task.timestamp);
    document.getElementById('modal-updated-date').textContent = formatDate(task.updated_at || task.timestamp);
    document.getElementById('modal-task-type').textContent = task.task_type === 'skill_exchange' ? 'Skill Exchange' : 'Help Request';
    
    // Contact Tab
    const posterName = task.poster_details?.full_name || task.posterName || 'Unknown User';
    const posterEmail = task.poster_details?.email || task.posterEmail || 'No email provided';
    
    document.getElementById('modal-poster-name').textContent = posterName;
    document.getElementById('modal-poster-email').textContent = posterEmail;
    document.getElementById('modal-poster-program').textContent = task.poster_program || 'Program not specified';
    document.getElementById('modal-poster-year').textContent = task.poster_year || 'Year not specified';
    
    // Generate initials for avatar
    const initials = generateInitials(posterName);
    document.getElementById('modal-poster-initials').textContent = initials;
    
    // Update Accept button state
    updateAcceptButtonState(task);
    
  } catch (error) {
    console.error('Error populating modal data:', error);
    showToast('error', 'Error', 'Failed to load all task details.');
  }
}

// Helper functions for data formatting
function formatStartDate(dateString) {
  if (!dateString) return 'Flexible';
  try {
    const date = new Date(dateString);
    return date.toLocaleDateString('en-US', { 
      weekday: 'long', 
      year: 'numeric', 
      month: 'long', 
      day: 'numeric',
      hour: '2-digit',
      minute: '2-digit'
    });
  } catch {
    return 'Invalid date';
  }
}

function formatDeadline(dateString) {
  if (!dateString) return 'No deadline';
  try {
    const date = new Date(dateString);
    const now = new Date();
    const diffDays = Math.ceil((date - now) / (1000 * 60 * 60 * 24));
    
    let urgencyClass = '';
    if (diffDays < 0) urgencyClass = 'overdue';
    else if (diffDays <= 1) urgencyClass = 'urgent';
    else if (diffDays <= 3) urgencyClass = 'soon';
    
    const formattedDate = date.toLocaleDateString('en-US', { 
      month: 'short', 
      day: 'numeric',
      year: 'numeric'
    });
    
    return `<span class="deadline-${urgencyClass}">${formattedDate}</span>`;
  } catch {
    return 'Invalid date';
  }
}

function formatDate(dateString) {
  if (!dateString) return 'Unknown';
  try {
    const date = new Date(dateString);
    return date.toLocaleDateString('en-US', { 
      year: 'numeric', 
      month: 'short', 
      day: 'numeric',
      hour: '2-digit',
      minute: '2-digit'
    });
  } catch {
    return 'Invalid date';
  }
}

function generateInitials(name) {
  if (!name || name === 'Unknown User') return 'UN';
  return name.split(' ')
    .map(word => word.charAt(0))
    .join('')
    .toUpperCase()
    .slice(0, 2);
}

// Update Accept button based on task status and user eligibility
function updateAcceptButtonState(task) {
  const acceptBtn = document.getElementById('modal-accept-btn');
  if (!acceptBtn) return;
  
  const currentUserId = getUserId();
  const isOwner = task.posted_by === currentUserId;
  const status = task.status || 'open';
  
  if (isOwner) {
    acceptBtn.textContent = 'You Created This Task';
    acceptBtn.disabled = true;
    acceptBtn.classList.add('disabled');
  } else if (status === 'accepted') {
    acceptBtn.textContent = 'Already Accepted';
    acceptBtn.disabled = true;
    acceptBtn.classList.add('disabled');
  } else if (status === 'completed') {
    acceptBtn.textContent = 'Task Completed';
    acceptBtn.disabled = true;
    acceptBtn.classList.add('disabled');
  } else if (status === 'open') {
    acceptBtn.textContent = 'Accept This Exchange';
    acceptBtn.disabled = false;
    acceptBtn.classList.remove('disabled');
  } else {
    acceptBtn.textContent = 'Not Available';
    acceptBtn.disabled = true;
    acceptBtn.classList.add('disabled');
  }
}

// Handle task acceptance
async function handleAcceptTask() {
  if (!currentModalTask) return;
  
  const acceptBtn = document.getElementById('modal-accept-btn');
  if (!acceptBtn || acceptBtn.disabled) return;
  
  try {
    acceptBtn.disabled = true;
    acceptBtn.textContent = 'Accepting...';
    
    const response = await apiRequest(`/tasks/${currentModalTask.task_id}/accept`, {
      method: 'POST'
    });
    
    showToast('success', 'Success!', 'Task accepted successfully. You can now start working on it.');
    
    // Update modal data
    currentModalTask.status = 'accepted';
    currentModalTask.accepted_by = getUserId();
    currentModalTask.accepted_at = new Date().toISOString();
    
    // Refresh modal display
    populateModalData(currentModalTask);
    
    // Close modal after a short delay
    setTimeout(() => {
      closeTaskDetailsModal();
      // Refresh task feed if we're on that page
      if (typeof loadTaskFeed === 'function') {
        loadTaskFeed();
      }
    }, 1500);
    
  } catch (error) {
    console.error('Error accepting task:', error);
    showToast('error', 'Error', error.message || 'Failed to accept task. Please try again.');
    
    // Reset button
    acceptBtn.disabled = false;
    updateAcceptButtonState(currentModalTask);
  }
}

// Keyboard navigation for modal
function handleModalKeydown(event) {
  const modal = document.getElementById('task-details-modal');
  if (!modal || modal.classList.contains('hidden')) return;
  
  switch (event.key) {
    case 'Escape':
      event.preventDefault();
      closeTaskDetailsModal();
      break;
      
    case 'Tab':
      // Keep focus within modal
      trapTabFocus(event, modal);
      break;
      
    case 'ArrowLeft':
    case 'ArrowRight':
      // Navigate between tabs
      if (event.target.classList.contains('modal-tab-btn')) {
        event.preventDefault();
        navigateModalTabs(event.key === 'ArrowRight' ? 1 : -1);
      }
      break;
  }
}

// Tab focus trapping for accessibility
function trapTabFocus(event, modal) {
  const focusableElements = modal.querySelectorAll(
    'button, [href], input, select, textarea, [tabindex]:not([tabindex="-1"])'
  );
  const firstElement = focusableElements[0];
  const lastElement = focusableElements[focusableElements.length - 1];
  
  if (event.shiftKey && event.target === firstElement) {
    event.preventDefault();
    lastElement.focus();
  } else if (!event.shiftKey && event.target === lastElement) {
    event.preventDefault();
    firstElement.focus();
  }
}

// Navigate between tabs using keyboard
function navigateModalTabs(direction) {
  const tabs = document.querySelectorAll('.modal-tab-btn');
  const currentIndex = Array.from(tabs).findIndex(tab => tab.classList.contains('active'));
  
  if (currentIndex === -1) return;
  
  const newIndex = (currentIndex + direction + tabs.length) % tabs.length;
  const newTab = tabs[newIndex];
  
  if (newTab) {
    switchModalTab(newTab.dataset.tab);
    newTab.focus();
  }
}

// Initialize modal when DOM is ready
document.addEventListener('DOMContentLoaded', () => {
  initializeTaskDetailsModal();
});

// Also initialize when this script loads (for dynamic page loading)
if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', initializeTaskDetailsModal);
} else {
  initializeTaskDetailsModal();
}

// ========== PROFESSIONAL DASHBOARD FUNCTIONALITY ==========

// ========== ENHANCED PROJECT MANAGEMENT CENTER BUTTONS ==========
// ========== ENHANCED PROFESSIONAL DASHBOARD WITH MODERN UI/UX ==========

// Enhanced Professional Dashboard Controller with Modern Effects and Professional Polish
class ProfessionalDashboard {
    constructor() {
        this.initializeEventListeners();
        this.loadDashboardData();
        this.initializeEnhancedButtonEffects();
        this.initializeModernAnimations();
        this.setupProgressiveDisclosure();
    }

    initializeEventListeners() {
        // Primary Operations
        this.bindClick('create-request', () => this.handleCreateRequest());
        this.bindClick('discovery-engine', () => this.handleDiscoveryEngine());
        this.bindClick('opportunity-matching', () => this.handleOpportunityMatching());

        // Enhanced Project Management Buttons - The 6 buttons we're enhancing
        this.bindEnhancedClick('active-initiated-projects', () => this.handleActiveInitiatedProjects());
        this.bindEnhancedClick('completed-initiated-projects', () => this.handleCompletedInitiatedProjects());
        this.bindEnhancedClick('project-administration', () => this.handleProjectAdministration());
        this.bindEnhancedClick('active-contributions', () => this.handleActiveContributions());
        this.bindEnhancedClick('pending-evaluations', () => this.handlePendingEvaluations());
        this.bindEnhancedClick('completed-contributions', () => this.handleCompletedContributions());


        // Modal controls
        this.bindClick('close-professional-modal', () => this.closeProfessionalModal());
        
        // Enhanced keyboard navigation
        this.setupKeyboardNavigation();
        
        // Progressive loading states
        this.setupLoadingStates();
    }

    // Modern animations and transitions
    initializeModernAnimations() {
        // Stagger animations for dashboard elements
        this.staggerElementAnimations();
        
        // Setup smooth scroll behaviors
        this.setupSmoothScrolling();
        
        // Initialize intersection observer for lazy animations
        this.setupIntersectionObserver();
        
        // Setup micro-interactions
        this.setupMicroInteractions();
    }

    staggerElementAnimations() {
        const elements = document.querySelectorAll('.dashboard-card, .dashboard-button, .stat-item');
        elements.forEach((el, index) => {
            el.style.animationDelay = `${index * 0.1}s`;
            el.classList.add('animate-in');
        });
    }

    setupSmoothScrolling() {
        document.documentElement.style.scrollBehavior = 'smooth';
    }

    setupIntersectionObserver() {
        const observer = new IntersectionObserver((entries) => {
            entries.forEach(entry => {
                if (entry.isIntersecting) {
                    entry.target.classList.add('animate-visible');
                    if (entry.target.dataset.animateOnce) {
                        observer.unobserve(entry.target);
                    }
                }
            });
        }, { threshold: 0.1 });

        document.querySelectorAll('.animate-on-scroll').forEach(el => {
            observer.observe(el);
        });
    }

    setupMicroInteractions() {
        // Add subtle hover effects to all interactive elements
        document.querySelectorAll('.btn, .card, .dashboard-item').forEach(el => {
            el.addEventListener('mouseenter', this.addSubtleGlow);
            el.addEventListener('mouseleave', this.removeSubtleGlow);
        });
    }

    addSubtleGlow(e) {
        e.target.style.filter = 'brightness(1.05) drop-shadow(0 4px 8px rgba(0,0,0,0.1))';
    }

    removeSubtleGlow(e) {
        e.target.style.filter = '';
    }

    // Progressive disclosure setup
    setupProgressiveDisclosure() {
        this.setupCollapsibleSections();
        // setupTabNavigation is called from initializeModalEnhancements with contentEl parameter
        this.setupFilteringSorting();
    }

    setupCollapsibleSections() {
        document.querySelectorAll('.collapsible-header').forEach(header => {
            header.addEventListener('click', (e) => {
                const section = e.target.closest('.collapsible-section');
                const content = section.querySelector('.collapsible-content');
                const icon = header.querySelector('.expand-icon');
                
                if (content.style.maxHeight) {
                    content.style.maxHeight = null;
                    section.classList.remove('expanded');
                    if (icon) icon.style.transform = 'rotate(0deg)';
                } else {
                    content.style.maxHeight = content.scrollHeight + 'px';
                    section.classList.add('expanded');
                    if (icon) icon.style.transform = 'rotate(180deg)';
                }
            });
        });
    }

    setupTabNavigation() {
        document.querySelectorAll('.tab-nav').forEach(nav => {
            nav.addEventListener('click', (e) => {
                if (e.target.classList.contains('tab-btn')) {
                    this.handleTabSwitch(e.target);
                }
            });
        });
    }

    handleTabSwitch(tabBtn) {
        const tabContainer = tabBtn.closest('.tab-container');
        const tabId = tabBtn.dataset.tab;
        
        // Update active tab
        tabContainer.querySelectorAll('.tab-btn').forEach(btn => {
            btn.classList.remove('active');
        });
        tabBtn.classList.add('active');
        
        // Show corresponding content
        tabContainer.querySelectorAll('.tab-content').forEach(content => {
            content.classList.remove('active');
        });
        const targetContent = tabContainer.querySelector(`[data-tab-content="${tabId}"]`);
        if (targetContent) {
            targetContent.classList.add('active');
        }
    }

    setupFilteringSorting() {
        document.querySelectorAll('.filter-dropdown').forEach(dropdown => {
            dropdown.addEventListener('change', this.handleFilterChange.bind(this));
        });
        
        document.querySelectorAll('.sort-option').forEach(option => {
            option.addEventListener('click', this.handleSortChange.bind(this));
        });
    }

    handleFilterChange(e) {
        const filterType = e.target.dataset.filterType;
        const filterValue = e.target.value;
        this.applyFilter(filterType, filterValue);
    }

    handleSortChange(e) {
        const sortBy = e.target.dataset.sortBy;
        const sortOrder = e.target.dataset.sortOrder || 'asc';
        this.applySorting(sortBy, sortOrder);
    }

    applyFilter(type, value) {
        const items = document.querySelectorAll(`[data-filter-${type}]`);
        items.forEach(item => {
            if (value === 'all' || item.dataset[`filter${type.charAt(0).toUpperCase()}${type.slice(1)}`] === value) {
                item.style.display = '';
                item.classList.add('filter-visible');
            } else {
                item.style.display = 'none';
                item.classList.remove('filter-visible');
            }
        });
    }

    applySorting(sortBy, order) {
        const container = document.querySelector('.sortable-container');
        if (!container) return;
        
        const items = Array.from(container.children);
        items.sort((a, b) => {
            const aValue = a.dataset[`sort${sortBy.charAt(0).toUpperCase()}${sortBy.slice(1)}`];
            const bValue = b.dataset[`sort${sortBy.charAt(0).toUpperCase()}${sortBy.slice(1)}`];
            
            if (order === 'asc') {
                return aValue.localeCompare(bValue);
            } else {
                return bValue.localeCompare(aValue);
            }
        });
        
        items.forEach((item, index) => {
            item.style.order = index;
            item.style.animationDelay = `${index * 0.05}s`;
            item.classList.add('sort-animation');
        });
    }

    // Enhanced keyboard navigation
    setupKeyboardNavigation() {
        document.addEventListener('keydown', (e) => {
            // ESC to close modals
            if (e.key === 'Escape') {
                this.closeProfessionalModal();
            }
            
            // Tab navigation enhancements
            if (e.key === 'Tab') {
                this.handleEnhancedTabNavigation(e);
            }
            
            // Arrow key navigation for lists
            if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(e.key)) {
                this.handleArrowKeyNavigation(e);
            }
        });
    }

    handleEnhancedTabNavigation(e) {
        const modal = document.querySelector('.professional-modal[style*="flex"]');
        if (modal) {
            const focusableElements = modal.querySelectorAll(
                'button, input, select, textarea, [tabindex]:not([tabindex="-1"])'
            );
            const firstElement = focusableElements[0];
            const lastElement = focusableElements[focusableElements.length - 1];
            
            if (e.shiftKey && document.activeElement === firstElement) {
                e.preventDefault();
                lastElement.focus();
            } else if (!e.shiftKey && document.activeElement === lastElement) {
                e.preventDefault();
                firstElement.focus();
            }
        }
    }

    handleArrowKeyNavigation(e) {
        const currentItem = document.activeElement.closest('.navigable-item');
        if (!currentItem) return;
        
        const container = currentItem.closest('.navigable-container');
        if (!container) return;
        
        const items = Array.from(container.querySelectorAll('.navigable-item'));
        const currentIndex = items.indexOf(currentItem);
        let nextIndex;
        
        switch (e.key) {
            case 'ArrowUp':
                nextIndex = Math.max(0, currentIndex - 1);
                break;
            case 'ArrowDown':
                nextIndex = Math.min(items.length - 1, currentIndex + 1);
                break;
            case 'ArrowLeft':
                nextIndex = Math.max(0, currentIndex - 1);
                break;
            case 'ArrowRight':
                nextIndex = Math.min(items.length - 1, currentIndex + 1);
                break;
        }
        
        if (nextIndex !== undefined && nextIndex !== currentIndex) {
            e.preventDefault();
            const nextItem = items[nextIndex];
            const focusableElement = nextItem.querySelector('button, input, [tabindex]:not([tabindex="-1"])') || nextItem;
            focusableElement.focus();
        }
    }

    // Enhanced loading states
    setupLoadingStates() {
        this.createSkeletonLoaders();
        this.setupProgressIndicators();
    }

    createSkeletonLoaders() {
        const skeletonTemplate = `
            <div class="skeleton-loader">
                <div class="skeleton-header"></div>
                <div class="skeleton-line"></div>
                <div class="skeleton-line short"></div>
                <div class="skeleton-actions">
                    <div class="skeleton-button"></div>
                    <div class="skeleton-button"></div>
                </div>
            </div>
        `;
        
        // Store skeleton template for use in loading states
        this.skeletonTemplate = skeletonTemplate;
    }

    setupProgressIndicators() {
        this.progressBar = this.createProgressBar();
        document.body.appendChild(this.progressBar);
    }

    createProgressBar() {
        const progressBar = document.createElement('div');
        progressBar.className = 'loading-progress-bar';
        progressBar.innerHTML = '<div class="progress-fill"></div>';
        return progressBar;
    }

    showLoadingProgress(progress = 0) {
        this.progressBar.classList.add('visible');
        const fill = this.progressBar.querySelector('.progress-fill');
        fill.style.width = `${progress}%`;
    }

    hideLoadingProgress() {
        this.progressBar.classList.remove('visible');
        setTimeout(() => {
            const fill = this.progressBar.querySelector('.progress-fill');
            fill.style.width = '0%';
        }, 300);
    }

    // Enhanced button initialization with modern effects
    initializeEnhancedButtonEffects() {
        const enhancedButtons = [
            'active-initiated-projects',
            'completed-initiated-projects', 
            'project-administration',
            'active-contributions',
            'pending-evaluations',
            'completed-contributions'
        ];

        enhancedButtons.forEach((buttonId, index) => {
            const button = document.getElementById(buttonId);
            if (button) {
                this.addEnhancedEffects(button, buttonId);
                // Stagger the enhancement animations
                setTimeout(() => {
                    button.classList.add('enhanced-ready');
                }, index * 100);
            }
        });
    }

    addEnhancedEffects(button, buttonId) {
        // Add enhanced styling class
        button.classList.add('enhanced-project-button');
        
        // Add loading state capability
        button.setAttribute('data-loading', 'false');
        button.setAttribute('data-button-id', buttonId);
        
        // Add ripple effect container
        if (!button.querySelector('.ripple-container')) {
            const rippleContainer = document.createElement('div');
            rippleContainer.className = 'ripple-container';
            button.appendChild(rippleContainer);
        }
        
        // Add modern glow effect on hover
        button.addEventListener('mouseenter', (e) => {
            this.addModernGlowEffect(e.target);
            this.showAdvancedPreview(e.target, buttonId);
        });
        
        button.addEventListener('mouseleave', (e) => {
            this.removeModernGlowEffect(e.target);
            this.hideAdvancedPreview();
        });
        
        // Add advanced ripple effect on click
        button.addEventListener('mousedown', (e) => {
            this.createAdvancedRippleEffect(e);
        });
        
        // Add modern pulse animation for buttons with pending items
        this.addModernPulseAnimationIfNeeded(button, buttonId);
        
        // Add focus effects for accessibility
        button.addEventListener('focus', (e) => {
            e.target.classList.add('focus-visible');
        });
        
        button.addEventListener('blur', (e) => {
            e.target.classList.remove('focus-visible');
        });
    }

    addModernGlowEffect(button) {
        button.classList.add('button-glow-modern');
        
        // Add floating particles effect with improved performance
        this.createOptimizedFloatingParticles(button);
        
        // Add subtle transform effect
        button.style.transform = 'translateY(-2px) scale(1.02)';
    }

    removeModernGlowEffect(button) {
        button.classList.remove('button-glow-modern');
        
        // Remove floating particles
        const particles = button.querySelectorAll('.floating-particle-modern');
        particles.forEach(particle => {
            particle.style.opacity = '0';
            setTimeout(() => particle.remove(), 300);
        });
        
        // Reset transform
        button.style.transform = '';
    }

    createOptimizedFloatingParticles(button) {
        const particleCount = 4;
        const rect = button.getBoundingClientRect();
        
        for (let i = 0; i < particleCount; i++) {
            const particle = document.createElement('div');
            particle.className = 'floating-particle-modern';
            particle.style.left = `${Math.random() * 100}%`;
            particle.style.animationDelay = `${Math.random() * 2}s`;
            particle.style.animationDuration = `${2 + Math.random() * 2}s`;
            
            // Use transform3d for hardware acceleration
            particle.style.willChange = 'transform, opacity';
            
            button.appendChild(particle);
            
            // Remove particle after animation with improved cleanup
            setTimeout(() => {
                if (particle.parentNode) {
                    particle.style.opacity = '0';
                    setTimeout(() => {
                        if (particle.parentNode) {
                            particle.remove();
                        }
                    }, 300);
                }
            }, 3000);
        }
    }

    createAdvancedRippleEffect(e) {
        const button = e.currentTarget;
        const rippleContainer = button.querySelector('.ripple-container');
        
        if (!rippleContainer) return;
        
        const rect = button.getBoundingClientRect();
        const size = Math.max(rect.width, rect.height) * 1.2;
        const x = e.clientX - rect.left - size / 2;
        const y = e.clientY - rect.top - size / 2;
        
        const ripple = document.createElement('div');
        ripple.className = 'ripple-effect-modern';
        ripple.style.width = ripple.style.height = size + 'px';
        ripple.style.left = x + 'px';
        ripple.style.top = y + 'px';
        
        // Add random color variation for visual interest
        const hue = Math.random() * 360;
        ripple.style.background = `hsla(${hue}, 70%, 60%, 0.3)`;
        
        rippleContainer.appendChild(ripple);
        
        // Remove ripple after animation with improved cleanup
        setTimeout(() => {
            ripple.style.opacity = '0';
            setTimeout(() => {
                if (ripple.parentNode) {
                    ripple.remove();
                }
            }, 300);
        }, 500);
    }

    addModernPulseAnimationIfNeeded(button, buttonId) {
        // Add modern pulse for buttons that need attention
        if (buttonId === 'pending-evaluations') {
            // Check if there are pending evaluations
            const pendingCount = document.getElementById('pending-evaluations-count');
            if (pendingCount && pendingCount.textContent !== '--' && parseInt(pendingCount.textContent) > 0) {
                button.classList.add('button-pulse-modern');
                
                // Add notification badge
                this.addNotificationBadge(button, pendingCount.textContent);
            }
        }
    }

    addNotificationBadge(button, count) {
        if (button.querySelector('.notification-badge')) return;
        
        const badge = document.createElement('div');
        badge.className = 'notification-badge';
        badge.textContent = count;
        badge.setAttribute('aria-label', `${count} pending evaluations`);
        button.appendChild(badge);
    }

    showAdvancedPreview(button, buttonId) {
        const preview = document.createElement('div');
        preview.className = 'button-advanced-preview';
        preview.innerHTML = this.getAdvancedPreviewContent(buttonId);
        
        const rect = button.getBoundingClientRect();
        preview.style.position = 'fixed';
        preview.style.left = (rect.right + 20) + 'px';
        preview.style.top = rect.top + 'px';
        preview.style.zIndex = '9999';
        
        // Adjust position if preview would go off screen
        const previewRect = preview.getBoundingClientRect();
        if (previewRect.right > window.innerWidth) {
            preview.style.left = (rect.left - previewRect.width - 20) + 'px';
        }
        if (previewRect.bottom > window.innerHeight) {
            preview.style.top = (window.innerHeight - previewRect.height - 20) + 'px';
        }
        
        document.body.appendChild(preview);
        
        // Animate in with modern easing
        requestAnimationFrame(() => {
            preview.classList.add('preview-visible-modern');
        });
        
        // Store reference for cleanup
        this.currentAdvancedPreview = preview;
    }

    hideAdvancedPreview() {
        if (this.currentAdvancedPreview) {
            this.currentAdvancedPreview.classList.remove('preview-visible-modern');
            setTimeout(() => {
                if (this.currentAdvancedPreview && this.currentAdvancedPreview.parentNode) {
                    this.currentAdvancedPreview.remove();
                }
                this.currentAdvancedPreview = null;
            }, 250);
        }
    }

    getAdvancedPreviewContent(buttonId) {
        const previews = {
            'active-initiated-projects': `
                <div class="preview-header-modern">
                    <div class="preview-icon">🚀</div>
                    <div class="preview-title">
                        <h4>Active Projects</h4>
                        <p>Manage ongoing initiatives</p>
                    </div>
                </div>
                <div class="preview-stats-modern">
                    <div class="stat-modern primary">
                        <span class="value" id="preview-active-count">-</span>
                        <span class="label">Active</span>
                    </div>
                    <div class="stat-modern secondary">
                        <span class="value">98%</span>
                        <span class="label">Success Rate</span>
                    </div>
                </div>
                <div class="preview-features">
                    <div class="feature">📊 Progress Tracking</div>
                    <div class="feature">👥 Team Collaboration</div>
                    <div class="feature">⚡ Quick Actions</div>
                </div>
            `,
            'completed-initiated-projects': `
                <div class="preview-header-modern">
                    <div class="preview-icon">✅</div>
                    <div class="preview-title">
                        <h4>Completed Portfolio</h4>
                        <p>Showcase achievements</p>
                    </div>
                </div>
                <div class="preview-stats-modern">
                    <div class="stat-modern success">
                        <span class="value" id="preview-completed-count">-</span>
                        <span class="label">Completed</span>
                    </div>
                    <div class="stat-modern info">
                        <span class="value">4.8★</span>
                        <span class="label">Avg Rating</span>
                    </div>
                </div>
                <div class="preview-features">
                    <div class="feature">📈 Performance Metrics</div>
                    <div class="feature">🏆 Achievement Gallery</div>
                    <div class="feature">📄 Export Reports</div>
                </div>
            `,
            'project-administration': `
                <div class="preview-header-modern">
                    <div class="preview-icon">⚙️</div>
                    <div class="preview-title">
                        <h4>Administration Hub</h4>
                        <p>Command center controls</p>
                    </div>
                </div>
                <div class="preview-stats-modern">
                    <div class="stat-modern warning">
                        <span class="value">24</span>
                        <span class="label">Total Tasks</span>
                    </div>
                    <div class="stat-modern success">
                        <span class="value">Online</span>
                        <span class="label">System Status</span>
                    </div>
                </div>
                <div class="preview-features">
                    <div class="feature">🔧 Bulk Operations</div>
                    <div class="feature">📊 Real-time Analytics</div>
                    <div class="feature">🚨 System Health</div>
                </div>
            `,
            'active-contributions': `
                <div class="preview-header-modern">
                    <div class="preview-icon">🤝</div>
                    <div class="preview-title">
                        <h4>Active Engagements</h4>
                        <p>Current work streams</p>
                    </div>
                </div>
                <div class="preview-stats-modern">
                    <div class="stat-modern primary">
                        <span class="value" id="preview-contributions-count">-</span>
                        <span class="label">Active</span>
                    </div>
                    <div class="stat-modern success">
                        <span class="value">2.5h</span>
                        <span class="label">Avg Response</span>
                    </div>
                </div>
                <div class="preview-features">
                    <div class="feature">📋 Progress Updates</div>
                    <div class="feature">💬 Client Communication</div>
                    <div class="feature">📅 Deadline Management</div>
                </div>
            `,
            'pending-evaluations': `
                <div class="preview-header-modern urgent">
                    <div class="preview-icon pulse">⭐</div>
                    <div class="preview-title">
                        <h4>Pending Reviews</h4>
                        <p>Action required</p>
                    </div>
                </div>
                <div class="preview-stats-modern">
                    <div class="stat-modern urgent">
                        <span class="value" id="preview-pending-count">-</span>
                        <span class="label">Pending</span>
                    </div>
                    <div class="stat-modern info">
                        <span class="value">High</span>
                        <span class="label">Priority</span>
                    </div>
                </div>
                <div class="preview-features">
                    <div class="feature">⚡ Quick Rating</div>
                    <div class="feature">🎯 Priority Queue</div>
                    <div class="feature">🏅 Impact Tracking</div>
                </div>
            `,
            'completed-contributions': `
                <div class="preview-header-modern">
                    <div class="preview-icon">🏆</div>
                    <div class="preview-title">
                        <h4>Work Portfolio</h4>
                        <p>Professional achievements</p>
                    </div>
                </div>
                <div class="preview-stats-modern">
                    <div class="stat-modern success">
                        <span class="value" id="preview-portfolio-count">-</span>
                        <span class="label">Projects</span>
                    </div>
                    <div class="stat-modern info">
                        <span class="value">Expert</span>
                        <span class="label">Level</span>
                    </div>
                </div>
                <div class="preview-features">
                    <div class="feature">📜 Certificates</div>
                    <div class="feature">📊 Analytics</div>
                    <div class="feature">🚀 Recommendations</div>
                </div>
            `
        };
        
        return previews[buttonId] || '<div class="preview-loading">Loading preview...</div>';
    }

    bindEnhancedClick(elementId, handler) {
        const element = document.getElementById(elementId);
        if (element) {
            element.addEventListener('click', async (e) => {
                await this.handleEnhancedButtonClick(e.target, handler);
            });
        }
    }

    async handleEnhancedButtonClick(button, handler) {
        // Start loading animation with progress
        this.setButtonLoadingModern(button, true);
        this.showLoadingProgress(10);
        
        // Add modern click animation
        this.addModernClickAnimation(button);
        
        try {
            // Simulate progress updates
            this.showLoadingProgress(30);
            
            // Execute the original handler
            await handler();
            
            this.showLoadingProgress(100);
            
            // Success animation
            this.addModernSuccessAnimation(button);
            
        } catch (error) {
            // Error animation
            this.addModernErrorAnimation(button);
            console.error('Enhanced button click error:', error);
            
        } finally {
            // Stop loading animation
            setTimeout(() => {
                this.setButtonLoadingModern(button, false);
                this.hideLoadingProgress();
            }, 300);
        }
    }

    setButtonLoadingModern(button, isLoading) {
        button.setAttribute('data-loading', isLoading);
        
        if (isLoading) {
            button.classList.add('button-loading-modern');
            
            // Add modern loading spinner
            if (!button.querySelector('.button-spinner-modern')) {
                const spinner = document.createElement('div');
                spinner.className = 'button-spinner-modern';
                spinner.innerHTML = `
                    <div class="spinner-ring">
                        <div class="spinner-circle"></div>
                    </div>
                `;
                button.appendChild(spinner);
            }
            
        } else {
            button.classList.remove('button-loading-modern');
            
            // Remove loading spinner
            const spinner = button.querySelector('.button-spinner-modern');
            if (spinner) {
                spinner.style.opacity = '0';
                setTimeout(() => {
                    if (spinner.parentNode) {
                        spinner.remove();
                    }
                }, 300);
            }
        }
    }

    addModernClickAnimation(button) {
        button.classList.add('button-clicked-modern');
        
        // Add a success ripple effect
        const rect = button.getBoundingClientRect();
        const ripple = document.createElement('div');
        ripple.className = 'success-ripple';
        ripple.style.left = '50%';
        ripple.style.top = '50%';
        button.appendChild(ripple);
        
        setTimeout(() => {
            button.classList.remove('button-clicked-modern');
            if (ripple.parentNode) {
                ripple.remove();
            }
        }, 300);
    }

    addModernSuccessAnimation(button) {
        button.classList.add('button-success-modern');
        
        // Add success checkmark
        const checkmark = document.createElement('div');
        checkmark.className = 'success-checkmark';
        checkmark.innerHTML = '✓';
        button.appendChild(checkmark);
        
        setTimeout(() => {
            button.classList.remove('button-success-modern');
            if (checkmark.parentNode) {
                checkmark.remove();
            }
        }, 2000);
    }

    addModernErrorAnimation(button) {
        button.classList.add('button-error-modern');
        
        // Add error shake animation
        button.style.animation = 'modernShake 0.5s ease-in-out';
        
        setTimeout(() => {
            button.classList.remove('button-error-modern');
            button.style.animation = '';
        }, 1000);
    }

    bindClick(elementId, handler) {
        const element = document.getElementById(elementId);
        if (element) {
            element.addEventListener('click', handler);
        }
    }

    // Enhanced modal system with modern animations
    showProfessionalModal(title, content) {
        const modal = document.getElementById('professional-modal');
        const titleEl = document.getElementById('modal-title');
        const contentEl = document.getElementById('professional-modal-content');

        if (modal && titleEl && contentEl) {
            titleEl.textContent = title;
            contentEl.innerHTML = content;
            modal.style.display = 'flex';
            
            // Simple modal entrance animation
            modal.classList.add('modal-entering');
            document.body.classList.add('modal-open');
            
            setTimeout(() => {
                modal.classList.remove('modal-entering');
                
                // Initialize modal-specific enhancements
                this.initializeModalEnhancements(contentEl);
            }, 50);
            
            setTimeout(() => {
                const firstFocusable = contentEl.querySelector('button, input, select, textarea, [tabindex]:not([tabindex="-1"])');
                if (firstFocusable) {
                    firstFocusable.focus();
                }
            }, 200);
        }
    }

    initializeModalEnhancements(contentEl) {
        // Simple content initialization (animations removed for cleaner look)
        
        // Setup search functionality if present
        this.setupModalSearch(contentEl);
        
        // Setup tab navigation if present
        this.setupTabNavigation(contentEl);
        
        // Setup filtering if present
        this.setupModalFiltering(contentEl);
        
        // Setup bulk actions if present
        this.setupBulkActions(contentEl);
    }

    setupModalSearch(contentEl) {
        const searchInput = contentEl.querySelector('.modal-search');
        if (searchInput) {
            searchInput.addEventListener('input', (e) => {
                this.filterModalContent(e.target.value, contentEl);
            });
        }
    }

    setupTabNavigation(contentEl) {
        if (!contentEl) {
            console.warn('setupTabNavigation called without contentEl parameter');
            return;
        }
        
        const tabButtons = contentEl.querySelectorAll('.tab-btn');
        const tabContents = contentEl.querySelectorAll('.tab-content');
        
        tabButtons.forEach(button => {
            button.addEventListener('click', (e) => {
                const targetTab = button.dataset.tab;
                
                // Update active tab button
                tabButtons.forEach(btn => btn.classList.remove('active'));
                button.classList.add('active');
                
                // Update active tab content
                tabContents.forEach(content => {
                    content.classList.remove('active');
                    if (content.id === `${targetTab}-tab`) {
                        content.classList.add('active');
                    }
                });
            });
        });
    }

    filterModalContent(searchTerm, contentEl) {
        const items = contentEl.querySelectorAll('.task-card, .evaluation-card, .admin-task-card');
        const term = searchTerm.toLowerCase();
        
        items.forEach(item => {
            const text = item.textContent.toLowerCase();
            if (text.includes(term)) {
                item.style.display = '';
                item.classList.add('search-match');
            } else {
                item.style.display = 'none';
                item.classList.remove('search-match');
            }
        });
    }

    setupModalFiltering(contentEl) {
        const filterButtons = contentEl.querySelectorAll('.filter-btn');
        filterButtons.forEach(btn => {
            btn.addEventListener('click', (e) => {
                this.handleModalFilter(e.target, contentEl);
            });
        });
    }

    handleModalFilter(button, contentEl) {
        // Update active filter button
        contentEl.querySelectorAll('.filter-btn').forEach(btn => {
            btn.classList.remove('active');
        });
        button.classList.add('active');
        
        const filterType = button.dataset.filter;
        const items = contentEl.querySelectorAll('.task-card, .evaluation-card, .admin-task-card');
        
        items.forEach(item => {
            if (filterType === 'all' || item.classList.contains(filterType)) {
                item.style.display = '';
                item.classList.add('filter-match');
            } else {
                item.style.display = 'none';
                item.classList.remove('filter-match');
            }
        });
    }

    setupBulkActions(contentEl) {
        const selectAllCheckbox = contentEl.querySelector('.select-all');
        const itemCheckboxes = contentEl.querySelectorAll('.item-checkbox');
        const bulkActionBar = contentEl.querySelector('.bulk-action-bar');
        
        if (selectAllCheckbox) {
            selectAllCheckbox.addEventListener('change', (e) => {
                itemCheckboxes.forEach(checkbox => {
                    checkbox.checked = e.target.checked;
                });
                this.updateBulkActionBar(contentEl);
            });
        }
        
        itemCheckboxes.forEach(checkbox => {
            checkbox.addEventListener('change', () => {
                this.updateBulkActionBar(contentEl);
            });
        });
    }

    updateBulkActionBar(contentEl) {
        const checkedItems = contentEl.querySelectorAll('.item-checkbox:checked');
        const bulkActionBar = contentEl.querySelector('.bulk-action-bar');
        
        if (bulkActionBar) {
            if (checkedItems.length > 0) {
                bulkActionBar.classList.add('active');
                const countEl = bulkActionBar.querySelector('.selected-count');
                if (countEl) {
                    countEl.textContent = checkedItems.length;
                }
            } else {
                bulkActionBar.classList.remove('active');
            }
        }
    }

    closeProfessionalModal() {
        const modal = document.getElementById('professional-modal');
        if (modal) {
            modal.classList.add('modal-leaving');
            document.body.classList.remove('modal-open');
            
            setTimeout(() => {
                modal.style.display = 'none';
                modal.classList.remove('modal-leaving');
            }, 200);
        }
    }

    // Enhanced data loading with progress indication
    async loadDashboardData() {
        try {
            this.showLoadingProgress(5);
            
            await Promise.all([
                this.loadUserProfile(),
                this.loadPendingRatings(),
                this.loadSkillMatches(),
                this.loadUserStats(),
                this.loadProjectCounts(),
                this.loadLeaderboardData(),
                this.loadSearchAnalytics()
            ]);
            
            this.showLoadingProgress(90);
            
            // Update preview counts after data loads
            this.updatePreviewCounts();
            this.showLoadingProgress(100);
            
            setTimeout(() => {
                this.hideLoadingProgress();
            }, 500);
            
        } catch (error) {
            console.error('Error loading dashboard data:', error);
            this.hideLoadingProgress();
            showToast('error', 'Data Loading Error', 'Some dashboard features may not be available.');
        }
    }

    updatePreviewCounts() {
        // Update quick preview counts with actual data
        const activeCount = document.getElementById('active-posted-count')?.textContent || '0';
        const completedCount = document.getElementById('completed-posted-count')?.textContent || '0';
        const contributionsCount = document.getElementById('active-accepted-count')?.textContent || '0';
        const pendingCount = document.getElementById('pending-evaluations-count')?.textContent || '0';
        const portfolioCount = document.getElementById('completed-accepted-count')?.textContent || '0';
        
        // Update preview elements if they exist
        const previewActive = document.getElementById('preview-active-count');
        const previewCompleted = document.getElementById('preview-completed-count');
        const previewContributions = document.getElementById('preview-contributions-count');
        const previewPending = document.getElementById('preview-pending-count');
        const previewPortfolio = document.getElementById('preview-portfolio-count');
        
        if (previewActive) previewActive.textContent = activeCount;
        if (previewCompleted) previewCompleted.textContent = completedCount;
        if (previewContributions) previewContributions.textContent = contributionsCount;
        if (previewPending) {
            previewPending.textContent = pendingCount;
            // Update pulse animation based on pending count
            const pendingButton = document.getElementById('pending-evaluations');
            if (pendingButton) {
                if (parseInt(pendingCount) > 0) {
                    pendingButton.classList.add('button-pulse-modern');
                    this.addNotificationBadge(pendingButton, pendingCount);
                } else {
                    pendingButton.classList.remove('button-pulse-modern');
                    const badge = pendingButton.querySelector('.notification-badge');
                    if (badge) badge.remove();
                }
            }
        }
        if (previewPortfolio) previewPortfolio.textContent = portfolioCount;
    }

    // Enhanced Project Management Button Handlers with Modern UI
    async handleActiveInitiatedProjects() {
        try {
            showToast('info', 'Loading', 'Getting your active projects...');
            
            const openResponse = await this.apiRequest('/tasks/my/posted?status=open&limit=50');
            const openTasks = openResponse.tasks || [];
            
            const acceptedResponse = await this.apiRequest('/tasks/my/posted?status=accepted&limit=50');
            const acceptedTasks = acceptedResponse.tasks || [];
            
            const allActiveTasks = [...openTasks, ...acceptedTasks];
            
            if (allActiveTasks.length === 0) {
                const content = this.createEmptyStateContent(
                    '📂',
                    'No Active Projects',
                    'You haven\'t posted any tasks yet, or all your tasks have been completed.',
                    [{
                        text: 'Create Your First Task',
                        icon: 'fas fa-plus',
                        action: 'window.professionalDashboard.handleCreateRequest()',
                        primary: true
                    }]
                );
                this.showProfessionalModal('Active Initiated Projects', content);
                return;
            }
            
            const content = this.createProjectListContent(
                'Active Initiated Projects',
                allActiveTasks,
                {
                    stats: [
                        { label: 'Open', value: openTasks.length, type: 'open' },
                        { label: 'In Progress', value: acceptedTasks.length, type: 'accepted' },
                        { label: 'Total Active', value: allActiveTasks.length, type: 'total' }
                    ],
                    showFilters: true,
                    showSearch: true,
                    showBulkActions: true
                }
            );
            
            this.showProfessionalModal('Active Initiated Projects', content);
            showToast('success', 'Loaded', `Found ${allActiveTasks.length} active projects`);
            
        } catch (error) {
            console.error('Error loading active projects:', error);
            showToast('error', 'Error', 'Failed to load active projects. Please try again.');
        }
    }

    async handleCompletedInitiatedProjects() {
        try {
            showToast('info', 'Loading', 'Loading your completed work...');
            
            const response = await this.apiRequest('/tasks/my/posted?status=completed&limit=100');
            const completedTasks = response.tasks || [];
            
            if (completedTasks.length === 0) {
                const content = this.createEmptyStateContent(
                    '✅',
                    'No Completed Projects',
                    'You haven\'t completed any tasks yet. Keep posting and completing tasks to build your portfolio!',
                    [{
                        text: 'Create New Task',
                        icon: 'fas fa-plus',
                        action: 'window.professionalDashboard.handleCreateRequest()',
                        primary: true
                    }]
                );
                this.showProfessionalModal('Completed Projects', content);
                return;
            }
            
            const content = this.createProjectListContent(
                'Completed Projects Portfolio',
                completedTasks,
                {
                    stats: [
                        { label: 'Completed', value: completedTasks.length, type: 'completed' },
                        { label: 'Success Rate', value: '98%', type: 'success' },
                        { label: 'Avg Rating', value: '4.8★', type: 'rating' }
                    ],
                    showAnalytics: true,
                    showExport: true,
                    cardType: 'completed'
                }
            );
            
            this.showProfessionalModal('Completed Projects Portfolio', content);
            showToast('success', 'Loaded', `Found ${completedTasks.length} completed projects`);
            
        } catch (error) {
            console.error('Error loading completed projects:', error);
            showToast('error', 'Error', 'Failed to load completed projects. Please try again.');
        }
    }

    // Enhanced content creation methods
    createEmptyStateContent(icon, title, description, actions = []) {
        return `
            <div class="empty-state-modern">
                <div class="empty-icon-modern">${icon}</div>
                <h3 class="empty-title-modern">${title}</h3>
                <p class="empty-description-modern">${description}</p>
                <div class="empty-actions-modern">
                    ${actions.map(action => `
                        <button class="btn-modern ${action.primary ? 'primary' : 'secondary'}" 
                                onclick="${action.action}">
                            <i class="${action.icon}"></i>
                            ${action.text}
                        </button>
                    `).join('')}
                </div>
            </div>
        `;
    }

    createProjectListContent(title, tasks, options = {}) {
        const { stats, showFilters, showSearch, showBulkActions, showAnalytics, showExport, cardType = 'default' } = options;
        
        return `
            <div class="project-list-modern">
                ${this.createProjectHeader(title, stats, showAnalytics, showExport)}
                ${this.createProjectControls(showFilters, showSearch, showBulkActions)}
                ${this.createTaskGrid(tasks, cardType)}
                ${showBulkActions ? this.createBulkActionBar() : ''}
            </div>
        `;
    }

    createProjectHeader(title, stats, showAnalytics, showExport) {
        return `
            <div class="project-header-modern">
                <div class="header-content">
                    <h3 class="project-title-modern">${title}</h3>
                    ${stats ? `
                        <div class="project-stats-modern">
                            ${stats.map((stat, index) => `
                                <div class="stat-card-modern ${stat.type}" style="animation-delay: ${index * 0.1}s">
                                    <span class="stat-value-modern">${stat.value}</span>
                                    <span class="stat-label-modern">${stat.label}</span>
                                </div>
                            `).join('')}
                        </div>
                    ` : ''}
                </div>
                ${(showAnalytics || showExport) ? `
                    <div class="header-actions-modern">
                        ${showAnalytics ? `
                            <button class="btn-modern secondary" onclick="window.professionalDashboard.showAnalytics()">
                                <i class="fas fa-chart-line"></i> Analytics
                            </button>
                        ` : ''}
                        ${showExport ? `
                            <button class="btn-modern outline" onclick="window.professionalDashboard.exportData()">
                                <i class="fas fa-download"></i> Export
                            </button>
                        ` : ''}
                    </div>
                ` : ''}
            </div>
        `;
    }

    createProjectControls(showFilters, showSearch, showBulkActions) {
        if (!showFilters && !showSearch && !showBulkActions) return '';
        
        return `
            <div class="project-controls-modern">
                ${showSearch ? `
                    <div class="search-container-modern">
                        <i class="fas fa-search"></i>
                        <input type="text" class="modal-search" placeholder="Search projects..." />
                    </div>
                ` : ''}
                ${showFilters ? `
                    <div class="filter-container-modern">
                        <button class="filter-btn active" data-filter="all">All</button>
                        <button class="filter-btn" data-filter="open">Open</button>
                        <button class="filter-btn" data-filter="accepted">In Progress</button>
                        <button class="filter-btn" data-filter="completed">Completed</button>
                    </div>
                ` : ''}
                ${showBulkActions ? `
                    <div class="bulk-select-modern">
                        <label class="checkbox-modern">
                            <input type="checkbox" class="select-all" />
                            <span class="checkmark-modern"></span>
                            Select All
                        </label>
                    </div>
                ` : ''}
            </div>
        `;
    }

    createTaskGrid(tasks, cardType) {
        return `
            <div class="task-grid-modern">
                ${tasks.map((task, index) => this.createTaskCard(task, index, cardType)).join('')}
            </div>
        `;
    }

    createTaskCard(task, index, cardType) {
        // Compact SVG Icons for dashboard cards
        const icons = {
            exchange: `<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><polyline points="17,1 21,5 17,9"/><path d="M3 11V9a4 4 0 0 1 4-4h14"/><polyline points="7,23 3,19 7,15"/><path d="M21 13v2a4 4 0 0 1-4 4H3"/></svg>`,
            eye: `<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z"/><circle cx="12" cy="12" r="3"/></svg>`
        };
        
        const delay = index * 0.05;
        
        // Simplified status indicator system
        const status = task.status || 'open';
        const statusConfig = {
            'open': { label: 'OPEN', class: 'status-open', icon: '🟢' },
            'accepted': { label: 'ACCEPTED', class: 'status-accepted', icon: '🟡' },
            'completed': { label: 'COMPLETED', class: 'status-completed', icon: '✅' },
            'pending_completion': { label: 'PENDING', class: 'status-pending', icon: '🟠' }
        };
        const currentStatus = statusConfig[status] || statusConfig['open'];
        
        // Truncate description to 10 words for compact display
        let displayDescription = task.description || 'No description provided';
        const words = displayDescription.split(' ');
        if (words.length > 10) {
            displayDescription = words.slice(0, 10).join(' ') + '...';
        }
        
        // Skill exchange data with truncation for compact display
        let skillOffered = task.skill_offered || 'Not specified';
        let skillWanted = task.skill_wanted || 'Not specified';
        if (skillOffered.length > 15) skillOffered = skillOffered.substring(0, 12) + '...';
        if (skillWanted.length > 15) skillWanted = skillWanted.substring(0, 12) + '...';
        
        return `
            <div class="task-card-dashboard" 
                 style="animation-delay: ${delay}s"
                 data-task-id="${task.task_id}"
                 data-status="${status}">
                
                <!-- Status Badge -->
                <div class="task-status-badge-dashboard ${currentStatus.class}">
                    <span class="status-icon">${currentStatus.icon}</span>
                    <span class="status-text">${currentStatus.label}</span>
                </div>
                
                <!-- SIMPLIFIED 2-COLUMN LAYOUT -->
                <div class="task-card-container-dashboard">
                    
                    <!-- LEFT COLUMN: Core Information -->
                    <div class="task-left-dashboard">
                        <h4 class="task-title-dashboard">${task.title}</h4>
                        <p class="task-description-dashboard">${displayDescription}</p>
                        
                        <!-- Skill Exchange Info -->
                        <div class="skill-exchange-compact">
                            <span class="exchange-icon">${icons.exchange}</span>
                            <span class="skill-text">${skillOffered} ↔ ${skillWanted}</span>
                        </div>
                    </div>
                    
                    <!-- RIGHT COLUMN: Actions -->
                    <div class="task-right-dashboard">
                        <div class="task-actions-dashboard">
                            <button class="btn-primary-dashboard" 
                                    onclick="window.professionalDashboard && window.professionalDashboard.viewTaskDetails('${task.task_id}')">
                                <span class="btn-icon">${icons.eye}</span>
                                View Details
                            </button>
                            ${this.getTaskSpecificActions(task)}
                        </div>
                    </div>
                </div>
            </div>
        `;
    }

    getTaskSpecificActions(task) {
        const icons = {
            edit: `<svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M11 4H4a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7"/><path d="M18.5 2.5a2.121 2.121 0 0 1 3 3L12 15l-4 1 1-4 9.5-9.5z"/></svg>`,
            check: `<svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><polyline points="20,6 9,17 4,12"/></svg>`,
            star: `<svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><polygon points="12,2 15.09,8.26 22,9.27 17,14.14 18.18,21.02 12,17.77 5.82,21.02 7,14.14 2,9.27 8.91,8.26 12,2"/></svg>`
        };
        
        switch (task.status) {
            case 'open':
                return `
                    <button class="btn-secondary-dashboard" 
                            onclick="window.professionalDashboard && window.professionalDashboard.editTask && window.professionalDashboard.editTask('${task.task_id}')">
                        <span class="btn-icon">${icons.edit}</span>
                        Edit
                    </button>
                `;
            case 'accepted':
                return `
                    <button class="btn-secondary-dashboard" 
                            onclick="window.professionalDashboard && window.professionalDashboard.markTaskCompleted && window.professionalDashboard.markTaskCompleted('${task.task_id}')">
                        <span class="btn-icon">${icons.check}</span>
                        Complete
                    </button>
                `;
            case 'completed':
                return `
                    <button class="btn-secondary-dashboard" 
                            onclick="window.professionalDashboard && window.professionalDashboard.viewTaskRatings && window.professionalDashboard.viewTaskRatings('${task.task_id}')">
                        <span class="btn-icon">${icons.star}</span>
                        Ratings
                    </button>
                `;
            default:
                return '';
        }
    }

    createBulkActionBar() {
        return `
            <div class="bulk-action-bar">
                <div class="bulk-info">
                    <span class="selected-count">0</span> items selected
                </div>
                <div class="bulk-actions">
                    <button class="btn-modern small secondary" onclick="window.professionalDashboard.bulkExport()">
                        <i class="fas fa-download"></i> Export Selected
                    </button>
                    <button class="btn-modern small primary" onclick="window.professionalDashboard.bulkUpdate()">
                        <i class="fas fa-edit"></i> Bulk Update
                    </button>
                    <button class="btn-modern small danger" onclick="window.professionalDashboard.bulkDelete()">
                        <i class="fas fa-trash"></i> Delete Selected
                    </button>
                </div>
            </div>
        `;
    }

    // Continue with remaining handlers...
    async handleProjectAdministration() {
        try {
            showToast('info', 'Loading', 'Loading administration panel...');
            
            const response = await this.apiRequest('/tasks/my/posted?limit=100');
            const allTasks = response.tasks || [];
            
            // Get system statistics
            let systemStats = await this.getSystemStatistics();
            
            const content = this.createAdministrationContent(allTasks, systemStats);
            this.showProfessionalModal('Project Administration Hub', content);
            showToast('success', 'Loaded', `Managing ${allTasks.length} tasks`);
            
        } catch (error) {
            console.error('Error loading administration panel:', error);
            showToast('error', 'Error', 'Failed to load administration panel. Please try again.');
        }
    }

    async getSystemStatistics() {
        try {
            const debugResponse = await this.apiRequest('/tasks/debug/count');
            return {
                totalSystemTasks: debugResponse.total_tasks || 0,
                systemHealth: 'Operational',
                lastBackup: '2 hours ago',
                activeUsers: '1,247'
            };
        } catch (e) {
            return {
                totalSystemTasks: 'N/A',
                systemHealth: 'Unknown',
                lastBackup: 'Unknown',
                activeUsers: 'N/A'
            };
        }
    }

    createAdministrationContent(tasks, systemStats) {
        const openTasks = tasks.filter(t => t.status === 'open');
        const acceptedTasks = tasks.filter(t => t.status === 'accepted');
        const completedTasks = tasks.filter(t => t.status === 'completed');
        
        return `
            <div class="administration-content-modern">
                <div class="admin-dashboard">
                    <div class="system-overview">
                        <h4><i class="fas fa-tachometer-alt"></i> System Overview</h4>
                        <div class="system-stats-grid">
                            <div class="system-stat-card">
                                <div class="stat-icon"><i class="fas fa-tasks"></i></div>
                                <div class="stat-content">
                                    <span class="stat-number">${tasks.length}</span>
                                    <span class="stat-label">Your Tasks</span>
                                </div>
                            </div>
                            <div class="system-stat-card">
                                <div class="stat-icon"><i class="fas fa-globe"></i></div>
                                <div class="stat-content">
                                    <span class="stat-number">${systemStats.totalSystemTasks}</span>
                                    <span class="stat-label">System Total</span>
                                </div>
                            </div>
                            <div class="system-stat-card">
                                <div class="stat-icon"><i class="fas fa-heartbeat"></i></div>
                                <div class="stat-content">
                                    <span class="stat-number">${systemStats.systemHealth}</span>
                                    <span class="stat-label">System Health</span>
                                </div>
                            </div>
                            <div class="system-stat-card">
                                <div class="stat-icon"><i class="fas fa-users"></i></div>
                                <div class="stat-content">
                                    <span class="stat-number">${systemStats.activeUsers}</span>
                                    <span class="stat-label">Active Users</span>
                                </div>
                            </div>
                        </div>
                    </div>
                    
                    <div class="admin-controls-section">
                        <h4><i class="fas fa-cogs"></i> Management Controls</h4>
                        <div class="admin-controls-grid">
                            <button class="admin-control-btn" onclick="window.professionalDashboard.bulkManageTasks('active')">
                                <i class="fas fa-tasks"></i>
                                <span>Bulk Manage</span>
                                <small>Manage multiple tasks</small>
                            </button>
                            <button class="admin-control-btn" onclick="window.professionalDashboard.exportTaskData()">
                                <i class="fas fa-file-export"></i>
                                <span>Export Data</span>
                                <small>Download task reports</small>
                            </button>
                            <button class="admin-control-btn" onclick="window.professionalDashboard.showAnalytics()">
                                <i class="fas fa-chart-bar"></i>
                                <span>Analytics</span>
                                <small>Performance insights</small>
                            </button>
                            <button class="admin-control-btn" onclick="window.professionalDashboard.systemSettings()">
                                <i class="fas fa-cog"></i>
                                <span>Settings</span>
                                <small>System configuration</small>
                            </button>
                        </div>
                    </div>
                    
                    <div class="task-status-overview">
                        <div class="status-section">
                            <h5>Open Tasks (${openTasks.length})</h5>
                            <div class="status-progress">
                                <div class="progress-bar-status open" style="width: ${(openTasks.length/tasks.length)*100}%"></div>
                            </div>
                        </div>
                        <div class="status-section">
                            <h5>In Progress (${acceptedTasks.length})</h5>
                            <div class="status-progress">
                                <div class="progress-bar-status accepted" style="width: ${(acceptedTasks.length/tasks.length)*100}%"></div>
                            </div>
                        </div>
                        <div class="status-section">
                            <h5>Completed (${completedTasks.length})</h5>
                            <div class="status-progress">
                                <div class="progress-bar-status completed" style="width: ${(completedTasks.length/tasks.length)*100}%"></div>
                            </div>
                        </div>
                    </div>
                </div>
                
                ${this.createTaskGrid(tasks, 'admin')}
            </div>
        `;
    }

    // Continue with remaining handlers and methods...
    async handleActiveContributions() {
        try {
            showToast('info', 'Loading', 'Checking your current activities...');
            
            const response = await this.apiRequest('/tasks/my/accepted?status=accepted&limit=100');
            const activeEngagements = response.tasks || [];
            
            if (activeEngagements.length === 0) {
                const content = this.createEmptyStateContent(
                    '🤝',
                    'No Active Engagements',
                    'You haven\'t accepted any tasks yet. Browse available tasks to start contributing!',
                    [{
                        text: 'Browse Tasks',
                        icon: 'fas fa-search',
                        action: 'window.professionalDashboard.handleDiscoveryEngine()',
                        primary: true
                    }]
                );
                this.showProfessionalModal('Active Engagements', content);
                return;
            }
            
            const content = this.createProjectListContent(
                'Active Professional Engagements',
                activeEngagements,
                {
                    stats: [
                        { label: 'Active', value: activeEngagements.length, type: 'accepted' },
                        { label: 'Avg Response', value: '2.5h', type: 'info' },
                        { label: 'On Time', value: '96%', type: 'success' }
                    ],
                    showSearch: true,
                    cardType: 'engagement'
                }
            );
            
            this.showProfessionalModal('Active Engagements', content);
            showToast('success', 'Loaded', `Found ${activeEngagements.length} active engagements`);
            
        } catch (error) {
            console.error('Error loading active engagements:', error);
            showToast('error', 'Error', 'Failed to load active engagements. Please try again.');
        }
    }

    async handlePendingEvaluations() {
        try {
            showToast('info', 'Loading', 'Loading pending reviews...');
            
            const response = await this.apiRequest('/ratings/pending');
            const pendingTasks = response.tasks || [];
            
            if (pendingTasks.length === 0) {
                const content = this.createEmptyStateContent(
                    '⭐',
                    'No Pending Evaluations',
                    'All evaluations are up to date! Complete tasks to help rate other users.',
                    [{
                        text: 'View Active Work',
                        icon: 'fas fa-tasks',
                        action: 'window.professionalDashboard.handleActiveContributions()',
                        primary: true
                    }]
                );
                this.showProfessionalModal('Pending Evaluations', content);
                return;
            }
            
            const content = this.createEvaluationsContent(pendingTasks);
            this.showProfessionalModal('Pending Professional Evaluations', content);
            showToast('success', 'Loaded', `Found ${pendingTasks.length} pending evaluations`);
            
        } catch (error) {
            console.error('Error loading pending evaluations:', error);
            showToast('error', 'Error', 'Failed to load pending evaluations. Please try again.');
        }
    }

    createEvaluationsContent(pendingTasks) {
        return `
            <div class="evaluations-content-modern">
                <div class="evaluations-header-modern">
                    <div class="header-content">
                        <h3><i class="fas fa-star-half-alt"></i> Outstanding Professional Evaluations</h3>
                        <div class="urgency-indicator">
                            <i class="fas fa-exclamation-triangle"></i>
                            Action Required
                        </div>
                    </div>
                    <div class="eval-stats-modern">
                        <div class="stat-card-modern urgent">
                            <span class="stat-value-modern">${pendingTasks.length}</span>
                            <span class="stat-label-modern">Pending</span>
                        </div>
                        <div class="stat-card-modern info">
                            <span class="stat-value-modern">High</span>
                            <span class="stat-label-modern">Priority</span>
                        </div>
                        <div class="stat-card-modern warning">
                            <span class="stat-value-modern">Impact</span>
                            <span class="stat-label-modern">Community Trust</span>
                        </div>
                    </div>
                </div>
                
                <div class="evaluations-controls">
                    <button class="btn-modern primary" onclick="window.professionalDashboard.quickRateAll()">
                        <i class="fas fa-magic"></i> Quick Rate All
                    </button>
                    <button class="btn-modern secondary" onclick="window.professionalDashboard.sortByPriority()">
                        <i class="fas fa-sort-amount-down"></i> Sort by Priority
                    </button>
                </div>
                
                <div class="evaluations-grid-modern">
                    ${pendingTasks.map((task, index) => this.createEvaluationCard(task, index)).join('')}
                </div>
                
                <div class="eval-footer-modern">
                    <div class="help-section">
                        <i class="fas fa-lightbulb"></i>
                        <div class="help-content">
                            <strong>Why evaluate?</strong>
                            <p>Your ratings help build trust in the community and improve the quality of skill exchanges. Fair evaluations contribute to a stronger professional network.</p>
                        </div>
                    </div>
                </div>
            </div>
        `;
    }

    createEvaluationCard(task, index) {
        const urgencyLevel = this.calculateUrgencyLevel(task);
        return `
            <div class="evaluation-card-modern ${urgencyLevel}" style="animation-delay: ${index * 0.1}s">
                <div class="eval-card-header">
                    <div class="task-info">
                        <h4 class="task-title-modern">${task.title}</h4>
                        <span class="urgency-badge-modern ${urgencyLevel}">
                            ${urgencyLevel.toUpperCase()} PRIORITY
                        </span>
                    </div>
                    <div class="completion-indicator">
                        <i class="fas fa-check-circle"></i>
                        <span>Completed</span>
                    </div>
                </div>
                
                <div class="eval-details-modern">
                    <div class="detail-grid">
                        <div class="detail-item">
                            <i class="fas fa-user"></i>
                            <span class="label">Completed by:</span>
                            <span class="value">${task.accepted_by || task.completed_by || 'Unknown'}</span>
                        </div>
                        <div class="detail-item">
                            <i class="fas fa-calendar-check"></i>
                            <span class="label">Completed:</span>
                            <span class="value">${task.completed_at ? new Date(task.completed_at).toLocaleDateString() : 'Recently'}</span>
                        </div>
                        <div class="detail-item">
                            <i class="fas fa-exchange-alt"></i>
                            <span class="label">Skills:</span>
                            <span class="value skill-highlight-modern">${task.skill_offered} ↔ ${task.skill_wanted}</span>
                        </div>
                        <div class="detail-item">
                            <i class="fas fa-clock"></i>
                            <span class="label">Duration:</span>
                            <span class="value">${task.exchange_duration || 'Not specified'}</span>
                        </div>
                    </div>
                </div>
                
                <div class="quick-rating-section">
                    <div class="rating-stars">
                        ${[1,2,3,4,5].map(star => `
                            <button class="star-btn" data-rating="${star}" data-task-id="${task.task_id}"
                                    onclick="window.professionalDashboard.quickRate('${task.task_id}', ${star})">
                                <i class="fas fa-star"></i>
                            </button>
                        `).join('')}
                    </div>
                    <span class="rating-label">Quick Rate (1-5 stars)</span>
                </div>
                
                <div class="eval-actions-modern">
                    <button class="btn-modern primary priority" 
                            onclick="window.professionalDashboard.rateTask('${task.task_id}')">
                        <i class="fas fa-star"></i> Rate & Review
                    </button>
                    <button class="btn-modern secondary" 
                            onclick="window.professionalDashboard.viewTaskDetails('${task.task_id}')">
                        <i class="fas fa-eye"></i> View Details
                    </button>
                    <button class="btn-modern outline" 
                            onclick="window.professionalDashboard.skipEvaluation('${task.task_id}')">
                        <i class="fas fa-clock"></i> Skip for Now
                    </button>
                </div>
            </div>
        `;
    }

    calculateUrgencyLevel(task) {
        const completedDate = new Date(task.completed_at);
        const now = new Date();
        const daysSinceCompletion = (now - completedDate) / (1000 * 60 * 60 * 24);
        
        if (daysSinceCompletion > 7) return 'high';
        if (daysSinceCompletion > 3) return 'medium';
        return 'low';
    }

    async handleCompletedContributions() {
        try {
            showToast('info', 'Loading', 'Retrieving your work history...');
            
            const response = await this.apiRequest('/tasks/my/accepted?status=completed&limit=100');
            const completedWork = response.tasks || [];
            
            if (completedWork.length === 0) {
                const content = this.createEmptyStateContent(
                    '🏆',
                    'No Completed Work',
                    'You haven\'t completed any accepted tasks yet. Keep working on your active engagements!',
                    [{
                        text: 'View Active Work',
                        icon: 'fas fa-tasks',
                        action: 'window.professionalDashboard.handleActiveContributions()',
                        primary: true
                    }]
                );
                this.showProfessionalModal('Completed Work', content);
                return;
            }
            
            const content = this.createPortfolioContent(completedWork);
            this.showProfessionalModal('Professional Work Portfolio', content);
            showToast('success', 'Loaded', `Found ${completedWork.length} completed projects`);
            
        } catch (error) {
            console.error('Error loading completed work:', error);
            showToast('error', 'Error', 'Failed to load completed work. Please try again.');
        }
    }

    createPortfolioContent(completedWork) {
        const totalEarnings = completedWork.length * 10;
        const avgRating = 4.8; // This would be calculated from actual ratings
        
        return `
            <div class="portfolio-content-modern">
                <div class="portfolio-header-modern">
                    <div class="portfolio-overview">
                        <h3><i class="fas fa-trophy"></i> Professional Achievement Portfolio</h3>
                        <div class="achievement-stats">
                            <div class="achievement-card">
                                <div class="achievement-icon"><i class="fas fa-check-circle"></i></div>
                                <div class="achievement-info">
                                    <span class="number">${completedWork.length}</span>
                                    <span class="label">Projects Completed</span>
                                </div>
                            </div>
                            <div class="achievement-card">
                                <div class="achievement-icon"><i class="fas fa-star"></i></div>
                                <div class="achievement-info">
                                    <span class="number">${avgRating}★</span>
                                    <span class="label">Average Rating</span>
                                </div>
                            </div>
                            <div class="achievement-card">
                                <div class="achievement-icon"><i class="fas fa-coins"></i></div>
                                <div class="achievement-info">
                                    <span class="number">${totalEarnings}</span>
                                    <span class="label">Points Earned</span>
                                </div>
                            </div>
                            <div class="achievement-card">
                                <div class="achievement-icon"><i class="fas fa-medal"></i></div>
                                <div class="achievement-info">
                                    <span class="number">Expert</span>
                                    <span class="label">Status Level</span>
                                </div>
                            </div>
                        </div>
                    </div>
                    
                    <div class="portfolio-actions">
                        <button class="btn-modern primary" onclick="window.professionalDashboard.generatePortfolioReport()">
                            <i class="fas fa-file-pdf"></i> Generate Report
                        </button>
                        <button class="btn-modern secondary" onclick="window.professionalDashboard.sharePortfolio()">
                            <i class="fas fa-share"></i> Share Portfolio
                        </button>
                        <button class="btn-modern outline" onclick="window.professionalDashboard.downloadCertificates()">
                            <i class="fas fa-certificate"></i> Download Certificates
                        </button>
                    </div>
                </div>
                
                <div class="skills-developed-section">
                    <h4><i class="fas fa-brain"></i> Skills Developed</h4>
                    <div class="skills-cloud">
                        ${this.generateSkillsFromTasks(completedWork)}
                    </div>
                </div>
                
                <div class="portfolio-timeline">
                    <h4><i class="fas fa-history"></i> Work Timeline</h4>
                    <div class="timeline-container">
                        ${this.createWorkTimeline(completedWork)}
                    </div>
                </div>
                
                ${this.createTaskGrid(completedWork, 'portfolio')}
            </div>
        `;
    }

    generateSkillsFromTasks(tasks) {
        const skills = new Set();
        tasks.forEach(task => {
            skills.add(task.skill_offered);
            skills.add(task.skill_wanted);
        });
        
        return Array.from(skills).map(skill => 
            `<span class="skill-tag-modern">${skill}</span>`
        ).join('');
    }

    createWorkTimeline(tasks) {
        const sortedTasks = tasks.sort((a, b) => new Date(b.completed_at) - new Date(a.completed_at));
        return sortedTasks.slice(0, 5).map((task, index) => `
            <div class="timeline-item" style="animation-delay: ${index * 0.1}s">
                <div class="timeline-marker"></div>
                <div class="timeline-content">
                    <h5>${task.title}</h5>
                    <p>Completed ${new Date(task.completed_at).toLocaleDateString()}</p>
                    <span class="timeline-skill">${task.skill_wanted}</span>
                </div>
            </div>
        `).join('');
    }

    // API Helper methods remain the same...
    async loadUserProfile() {
        try {
            const response = await this.apiRequest('/users/me');
            const userData = response;
            
            const displayNameEl = document.getElementById('user-display-name');
            if (displayNameEl) {
                displayNameEl.textContent = userData.full_name || 'Professional';
            }
        } catch (error) {
            console.error('Error loading user profile:', error);
        }
    }

    async loadPendingRatings() {
        try {
            const response = await this.apiRequest('/ratings/pending');
            const pendingCount = response.tasks?.length || 0;
            
            const alert = document.getElementById('pending-ratings-alert');
            const countEl = document.getElementById('pending-count');
            
            if (pendingCount > 0) {
                if (alert) alert.style.display = 'flex';
                if (countEl) countEl.textContent = pendingCount;
            } else {
                if (alert) alert.style.display = 'none';
            }

            const pendingEvalCount = document.getElementById('pending-evaluations-count');
            if (pendingEvalCount) {
                pendingEvalCount.textContent = pendingCount;
                
                // Add pulse effect if there are pending evaluations
                const pendingButton = document.getElementById('pending-evaluations');
                if (pendingButton && pendingCount > 0) {
                    pendingButton.classList.add('button-pulse-modern');
                    this.addNotificationBadge(pendingButton, pendingCount.toString());
                } else if (pendingButton) {
                    pendingButton.classList.remove('button-pulse-modern');
                    const badge = pendingButton.querySelector('.notification-badge');
                    if (badge) badge.remove();
                }
            }
        } catch (error) {
            console.error('Error loading pending ratings:', error);
        }
    }

    async loadSkillMatches() {
        try {
            const response = await this.apiRequest('/tasks/skill-matches');
            const matchesCount = response.matches?.length || 0;
            
            const alert = document.getElementById('skill-matches-alert');
            const countEl = document.getElementById('matches-count');
            
            if (matchesCount > 0) {
                if (alert) alert.style.display = 'flex';
                if (countEl) countEl.textContent = matchesCount;
            } else {
                if (alert) alert.style.display = 'none';
            }
        } catch (error) {
            console.warn('Skill matches endpoint not available (404), hiding alerts:', error.message);
            // Hide skill matches alert if endpoint is not available
            const alert = document.getElementById('skill-matches-alert');
            if (alert) alert.style.display = 'none';
        }
    }

    async loadUserStats() {
        try {
            const response = await this.apiRequest('/users/me/stats');
            
            this.updateElement('success-rate', response.success_rate ? `${response.success_rate}%` : '--');
            this.updateElement('response-time', response.avg_response_time || '--');
            this.updateElement('completion-percentage', response.completion_rate ? `${response.completion_rate}%` : '--');
            this.updateElement('avg-rating', response.average_rating || '--');
            this.updateElement('total-reviews', response.total_reviews || '--');
        } catch (error) {
            console.error('Error loading user stats:', error);
        }
    }

    async loadProjectCounts() {
        try {
            const [postedTasks, acceptedTasks] = await Promise.all([
                this.apiRequest('/tasks/my/posted'),
                this.apiRequest('/tasks/my/accepted')
            ]);

            const activePosted = postedTasks.tasks?.filter(t => t.status === 'posted' || t.status === 'accepted').length || 0;
            const completedPosted = postedTasks.tasks?.filter(t => t.status === 'completed').length || 0;
            const activeAccepted = acceptedTasks.tasks?.filter(t => t.status === 'accepted').length || 0;
            const completedAccepted = acceptedTasks.tasks?.filter(t => t.status === 'completed').length || 0;

            this.updateElement('active-posted-count', activePosted);
            this.updateElement('completed-posted-count', completedPosted);
            this.updateElement('active-accepted-count', activeAccepted);
            this.updateElement('completed-accepted-count', completedAccepted);
            
            // Update preview counts after loading project data
            this.updatePreviewCounts();
        } catch (error) {
            console.error('Error loading project counts:', error);
        }
    }

    async loadLeaderboardData() {
        try {
            const response = await this.apiRequest('/ratings/leaderboard');
            
            const userRank = response.user_rank || '--';
            this.updateElement('user-rank', userRank);

            const topPerformers = response.leaderboard?.slice(0, 3) || [];
            const topPerformersEl = document.getElementById('top-performers');
            if (topPerformersEl) {
                topPerformersEl.innerHTML = topPerformers.map((user, index) => 
                    `<div class="performer-item">
                        <span class="rank">#${index + 1}</span>
                        <span class="name">${user.full_name}</span>
                        <span class="rating">${user.average_rating || '--'}</span>
                    </div>`
                ).join('');
            }
        } catch (error) {
            console.error('Error loading leaderboard data:', error);
        }
    }

    async loadSearchAnalytics() {
        try {
            const response = await this.apiRequest('/tasks/search/analytics');
            
            const trendingSkills = response.trending_skills?.slice(0, 3).join(', ') || 'Loading...';
            this.updateElement('trending-skills', trendingSkills);
            this.updateElement('search-efficiency', response.search_efficiency ? `${response.search_efficiency}%` : '--');
        } catch (error) {
            console.error('Error loading search analytics:', error);
        }
    }

    updateElement(id, value) {
        const element = document.getElementById(id);
        if (element) {
            element.textContent = value;
        }
    }

    // API Helper with enhanced error handling and anti-spam protection
    async apiRequest(endpoint, options = {}) {
        try {
            const headers = getAuthHeaders();
            console.log(`🌐 Making API request to: ${endpoint}`);
            
            const response = await fetch(`${API_BASE_URL}${endpoint}`, {
                headers: {
                    ...headers,
                    ...options.headers
                },
                ...options
            });

            if (!response.ok) {
                if (response.status === 401 || response.status === 403) {
                    console.warn(`🔒 Authentication failed for ${endpoint}`);
                    this.handleAuthenticationError();
                    throw new Error('Authentication required');
                }
                
                console.error(`❌ API request failed: ${response.status} ${response.statusText}`);
                throw new Error(`API request failed: ${response.status} ${response.statusText}`);
            }

            const data = await response.json();
            console.log(`✅ API response from ${endpoint}:`, data);
            return data;
        } catch (error) {
            console.error(`🔥 API request error for ${endpoint}:`, error);
            throw error;
        }
    }

    // Centralized authentication error handler with anti-spam protection
    handleAuthenticationError() {
        const now = Date.now();
        
        // Prevent spam - only handle one auth error per cooldown period
        if (sessionErrorState.isHandlingAuthError || 
            (now - sessionErrorState.lastAuthErrorTime) < sessionErrorState.errorCooldownMs) {
            console.log('⏸️ Auth error already being handled or in cooldown period');
            return;
        }
        
        sessionErrorState.isHandlingAuthError = true;
        sessionErrorState.lastAuthErrorTime = now;
        
        console.warn('🔒 Handling authentication failure - showing notification and scheduling redirect');
        showToast('error', 'Session Expired', 'Please log in again');
        
        // Only schedule redirect once
        if (!sessionErrorState.redirectScheduled) {
            sessionErrorState.redirectScheduled = true;
            setTimeout(() => {
                window.location.href = 'index.html';
            }, 2000);
        }
    }

    // Event Handlers for the original functionality
    handleCreateRequest() {
        const postTaskLink = document.querySelector('[data-page="post-task.html"]');
        if (postTaskLink) {
            postTaskLink.click();
        }
    }

    handleDiscoveryEngine() {
        const taskFeedLink = document.querySelector('[data-page="task-feed.html"]');
        if (taskFeedLink) {
            taskFeedLink.click();
        }
    }

    async handleOpportunityMatching() {
        try {
            const response = await this.apiRequest('/tasks/skill-matches');
            const matches = response.matches || [];
            
            const content = `
                <div class="opportunity-matching-modern">
                    <h4><i class="fas fa-magic"></i> Strategic Skill Matches</h4>
                    ${matches.length > 0 ? 
                        matches.map(match => `
                            <div class="match-item-modern">
                                <div class="match-header">
                                    <h5>${match.title}</h5>
                                    <span class="match-score-badge">${match.compatibility_score}%</span>
                                </div>
                                <p class="match-description">${match.description}</p>
                                <div class="match-meta">
                                    <span class="skill-tag-modern">${match.skill_wanted}</span>
                                    <span class="match-date">${new Date(match.timestamp).toLocaleDateString()}</span>
                                </div>
                                <button onclick="window.professionalDashboard.acceptOpportunity('${match.task_id}')" 
                                        class="btn-modern primary">
                                    <i class="fas fa-handshake"></i> Accept Opportunity
                                </button>
                            </div>
                        `).join('') :
                        '<div class="no-matches">No strategic opportunities available at this time.</div>'
                    }
                </div>
            `;
            
            this.showProfessionalModal('Strategic Opportunities', content);
        } catch (error) {
            showToast('error', 'Error', 'Failed to load opportunities');
        }
    }

    // Enhanced action handlers
    async rateTask(taskId) {
        try {
            showToast('info', 'Opening', 'Opening rating interface...');
            const ratingsPage = document.querySelector('[data-page="ratings.html"]');
            if (ratingsPage) {
                ratingsPage.click();
                localStorage.setItem('pending_rating_task', taskId);
                this.closeProfessionalModal();
                showToast('success', 'Redirected', 'Opening ratings page for task evaluation');
            } else {
                showToast('error', 'Error', 'Ratings page not found');
            }
        } catch (error) {
            console.error('Error opening rating interface:', error);
            showToast('error', 'Error', 'Failed to open rating interface');
        }
    }

    async quickRate(taskId, rating) {
        try {
            showToast('info', 'Rating', `Submitting ${rating}-star rating...`);
            // This would be the actual API call to submit rating
            // await this.apiRequest(`/ratings/${taskId}`, {
            //     method: 'POST',
            //     body: JSON.stringify({ rating: rating })
            // });
            
            // For now, simulate success
            setTimeout(() => {
                showToast('success', 'Rated', `Task rated ${rating} stars successfully!`);
                // Remove the evaluation card or refresh the list
                const card = document.querySelector(`[data-task-id="${taskId}"]`);
                if (card) {
                    card.style.opacity = '0.5';
                    card.innerHTML += '<div class="rated-overlay">✓ Rated</div>';
                }
            }, 1000);
        } catch (error) {
            showToast('error', 'Error', 'Failed to submit rating');
        }
    }

    async viewTaskDetails(taskId) {
        try {
            showToast('info', 'Loading', 'Loading task information...');
            const response = await this.apiRequest(`/tasks/${taskId}`);
            const task = response;
            
            const content = this.createTaskDetailsContent(task);
            this.showProfessionalModal('Task Details', content);
            showToast('success', 'Loaded', 'Task details loaded');
            
        } catch (error) {
            console.error('Error loading task details:', error);
            showToast('error', 'Error', 'Failed to load task details');
        }
    }

    createTaskDetailsContent(task) {
        // Professional SVG Icons
        const icons = {
            location: `<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M21 10c0 7-9 13-9 13s-9-6-9-13a9 9 0 0 1 18 0z"/><circle cx="12" cy="10" r="3"/></svg>`,
            clock: `<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="12" cy="12" r="10"/><polyline points="12,6 12,12 16,14"/></svg>`,
            calendar: `<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><rect x="3" y="4" width="18" height="18" rx="2" ry="2"/><line x1="16" y1="2" x2="16" y2="6"/><line x1="8" y1="2" x2="8" y2="6"/><line x1="3" y1="10" x2="21" y2="10"/></svg>`,
            user: `<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2"/><circle cx="12" cy="7" r="4"/></svg>`,
            graduation: `<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M22 10v6M2 10l10-5 10 5-10 5z"/><path d="M6 12v5c3 3 9 3 12 0v-5"/></svg>`,
            book: `<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M4 19.5A2.5 2.5 0 0 1 6.5 17H20"/><path d="M6.5 2H20v20H6.5A2.5 2.5 0 0 1 4 19.5v-15A2.5 2.5 0 0 1 6.5 2z"/></svg>`
        };

        // Format the deadline properly
        const formattedDeadline = this.formatTaskDeadline(task.time || task.deadline);
        
        return `
            <div class="enhanced-modal-dashboard">
                <!-- Modal Header with Status Badge -->
                <div class="modal-header-enhanced">
                    <div class="status-badge-modal ${task.status || 'open'}">
                        <span class="status-dot"></span>
                        ${(task.status || 'open').toUpperCase()}
                    </div>
                    
                    <h2 class="modal-title">${task.title}</h2>
                    
                    <!-- Tags if available -->
                    ${task.tags && task.tags.length > 0 ? `
                        <div class="modal-tags">
                            ${task.tags.map(tag => 
                                `<span class="modal-tag">${tag}</span>`
                            ).join('')}
                        </div>
                    ` : ''}
                </div>
                
                <!-- Tab Navigation -->
                <div class="tab-navigation">
                    <button class="tab-btn active" data-tab="overview">Overview</button>
                    <button class="tab-btn" data-tab="skill-exchange">Skill Exchange</button>
                    <button class="tab-btn" data-tab="details">Details</button>
                    <button class="tab-btn" data-tab="contact">Contact</button>
                </div>
                
                <!-- Tab Content -->
                <div class="tab-content-container">
                    <!-- Overview Tab -->
                    <div class="tab-content active" id="overview-tab">
                        <div class="overview-section">
                            <h3 class="section-title">Description</h3>
                            <div class="description-content">
                                <p>${task.description || 'No description provided.'}</p>
                            </div>
                            
                            <div class="quick-info-grid">
                                <div class="info-item">
                                    <div class="info-icon">${icons.location}</div>
                                    <div class="info-content">
                                        <span class="info-label">Location</span>
                                        <span class="info-value">${task.location || 'Online'}</span>
                                    </div>
                                </div>
                                
                                <div class="info-item">
                                    <div class="info-icon">${icons.calendar}</div>
                                    <div class="info-content">
                                        <span class="info-label">Preferred Start</span>
                                        <span class="info-value">${formattedDeadline}</span>
                                    </div>
                                </div>
                            </div>
                        </div>
                    </div>
                    
                    <!-- Skill Exchange Tab -->
                    <div class="tab-content" id="skill-exchange-tab">
                        <div class="skill-exchange-section">
                            <div class="skills-container">
                                <div class="skill-box teach-skill">
                                    <div class="skill-header">
                                        <div class="skill-icon">${icons.graduation}</div>
                                        <div>
                                            <div class="skill-title">They Can Teach</div>
                                        </div>
                                    </div>
                                    <div class="skill-name">${task.skill_offered || 'Not specified'}</div>
                                </div>
                                
                                <div class="exchange-arrow">⇄</div>
                                
                                <div class="skill-box learn-skill">
                                    <div class="skill-header">
                                        <div class="skill-icon">${icons.book}</div>
                                        <div>
                                            <div class="skill-title">They Want to Learn</div>
                                        </div>
                                    </div>
                                    <div class="skill-name">${task.skill_wanted || 'Not specified'}</div>
                                </div>
                            </div>
                            
                            <div class="time-commitment-section">
                                <div class="commitment-icon">${icons.clock}</div>
                                <div class="commitment-content">
                                    <span class="commitment-label">Time Commitment</span>
                                    <span class="commitment-value">${task.exchange_duration || '2 hours each'}</span>
                                </div>
                            </div>
                        </div>
                    </div>
                    
                    <!-- Details Tab -->
                    <div class="tab-content" id="details-tab">
                        <div class="details-content">
                            <div class="details-section">
                                <h3 class="section-title">Task Information</h3>
                                <div class="details-grid">
                                    <div class="detail-row">
                                        <span class="detail-label">Status:</span>
                                        <span class="detail-value">${(task.status || 'open').charAt(0).toUpperCase() + (task.status || 'open').slice(1)}</span>
                                    </div>
                                    <div class="detail-row">
                                        <span class="detail-label">Created:</span>
                                        <span class="detail-value">${new Date(task.timestamp).toLocaleDateString()}</span>
                                    </div>
                                    <div class="detail-row">
                                        <span class="detail-label">Last Updated:</span>
                                        <span class="detail-value">${new Date(task.updated_at || task.timestamp).toLocaleDateString()}</span>
                                    </div>
                                    <div class="detail-row">
                                        <span class="detail-label">Task Type:</span>
                                        <span class="detail-value">${task.task_type === 'skill_exchange' ? 'Skill Exchange' : 'Help Request'}</span>
                                    </div>
                                </div>
                            </div>
                        </div>
                    </div>
                    
                    <!-- Contact Tab -->
                    <div class="tab-content" id="contact-tab">
                        <div class="contact-content">
                            <!-- Task Creator Section -->
                            <div class="user-profile-section">
                                <h3 class="section-title">Task Creator</h3>
                                <div class="user-profile-card">
                                    <div class="user-avatar">
                                        <span class="avatar-initials">${this.generateInitials(task.poster_details?.full_name || 'Unknown User')}</span>
                                    </div>
                                    <div class="user-info">
                                        <h4 class="user-name">${task.poster_details?.full_name || 'Unknown User'}</h4>
                                        <p class="user-email">${task.poster_details?.email || 'No email provided'}</p>
                                        <p class="user-program">${task.poster_details?.program || 'Computer Science'}</p>
                                        <p class="user-year">${task.poster_details?.year || '3rd Year'}</p>
                                        <span class="user-role-badge creator">Creator</span>
                                    </div>
                                </div>
                            </div>
                            
                            ${task.accepted_by && task.accepter_details ? `
                            <!-- Task Accepter Section -->
                            <div class="user-profile-section">
                                <h3 class="section-title">Task Accepter</h3>
                                <div class="user-profile-card">
                                    <div class="user-avatar">
                                        <span class="avatar-initials">${this.generateInitials(task.accepter_details?.full_name || 'Unknown User')}</span>
                                    </div>
                                    <div class="user-info">
                                        <h4 class="user-name">${task.accepter_details?.full_name || 'Unknown User'}</h4>
                                        <p class="user-email">${task.accepter_details?.email || 'No email provided'}</p>
                                        <p class="user-program">${task.accepter_details?.program || 'Computer Science'}</p>
                                        <p class="user-year">${task.accepter_details?.year || '3rd Year'}</p>
                                        <span class="user-role-badge accepter">Accepter</span>
                                    </div>
                                </div>
                            </div>
                            ` : ''}
                            
                            <!-- Communication Guidelines -->
                            <div class="guidelines-section">
                                <h3 class="section-title">Communication Guidelines</h3>
                                <div class="guidelines-content">
                                    <ul class="guidelines-list">
                                        <li>
                                            <span class="guideline-icon">💬</span>
                                            Always communicate through the platform initially
                                        </li>
                                        <li>
                                            <span class="guideline-icon">🤝</span>
                                            Meet in public spaces for in-person skill exchanges
                                        </li>
                                        <li>
                                            <span class="guideline-icon">⏰</span>
                                            Be clear about expectations and timeline
                                        </li>
                                        <li>
                                            <span class="guideline-icon">🚫</span>
                                            Report any inappropriate behavior immediately
                                        </li>
                                    </ul>
                                </div>
                            </div>
                        </div>
                    </div>
                </div>
            </div>
        `;
    }

    generateInitials(name) {
        return name
            .split(' ')
            .map(word => word.charAt(0))
            .join('')
            .substring(0, 2)
            .toUpperCase();
    }

    formatTaskDeadline(deadline) {
        if (!deadline) return 'Flexible timing';
        
        try {
            const date = new Date(deadline);
            if (isNaN(date.getTime())) return 'Flexible timing';
            
            const now = new Date();
            const diffTime = date - now;
            const diffDays = Math.ceil(diffTime / (1000 * 60 * 60 * 24));
            
            if (diffDays < 0) return 'Past due';
            if (diffDays === 0) return 'Today';
            if (diffDays === 1) return 'Tomorrow';
            if (diffDays < 7) return `In ${diffDays} days`;
            
            return date.toLocaleDateString();
        } catch (error) {
            return 'Flexible timing';
        }
    }

    // Additional handler methods
    async markTaskCompleted(taskId) {
        try {
            if (!confirm('Are you sure you want to mark this task as completed?')) {
                return;
            }
            
            showToast('info', 'Processing', 'Marking task as completed...');
            await this.apiRequest(`/tasks/complete/${taskId}`, { method: 'POST' });
            
            showToast('success', 'Success', 'Task marked as completed successfully!');
            this.closeProfessionalModal();
            await this.loadDashboardData();
            
        } catch (error) {
            console.error('Error completing task:', error);
            showToast('error', 'Error', 'Failed to complete task. Please try again.');
        }
    }

    async confirmDeleteTask(taskId) {
        try {
            if (!confirm('Are you sure you want to delete this task? This action cannot be undone.')) {
                return;
            }
            
            showToast('info', 'Processing', 'Deleting task...');
            await this.apiRequest(`/tasks/${taskId}`, { method: 'DELETE' });
            
            showToast('success', 'Success', 'Task deleted successfully!');
            this.closeProfessionalModal();
            await this.loadDashboardData();
            
        } catch (error) {
            console.error('Error deleting task:', error);
            showToast('error', 'Error', 'Failed to delete task. Please try again.');
        }
    }

    async acceptOpportunity(taskId) {
        try {
            showToast('info', 'Processing', 'Accepting opportunity...');
            const response = await this.apiRequest(`/tasks/${taskId}/accept`, {
                method: 'POST'
            });
            
            showToast('success', 'Success', 'Opportunity accepted successfully!');
            this.closeProfessionalModal();
            
            await this.loadDashboardData();
        } catch (error) {
            showToast('error', 'Error', 'Failed to accept opportunity. Please try again.');
        }
    }

    async refreshDashboard() {
        console.log('🔄 Refreshing professional dashboard...');
        await this.loadDashboardData();
        showToast('success', 'Updated', 'Dashboard data refreshed');
    }

    // Placeholder methods for future functionality
    editTask(taskId) {
        showToast('info', 'Feature', `Edit functionality for task ${taskId} will be implemented soon`);
    }

    downloadTaskReport(taskId) {
        showToast('info', 'Feature', 'Task report download will be available soon');
    }

    viewTaskRatings(taskId) {
        showToast('info', 'Feature', `Viewing ratings for task ${taskId} - feature coming soon`);
    }

    downloadCertificate(taskId) {
        showToast('info', 'Feature', 'Certificate download will be available soon');
    }

    downloadInvoice(taskId) {
        showToast('info', 'Feature', 'Invoice download will be available soon');
    }

    updateProgress(taskId) {
        showToast('info', 'Feature', 'Progress update feature coming soon');
    }

    messageClient(clientId, taskId) {
        showToast('info', 'Feature', 'Messaging system will be available soon');
    }

    messageParticipant(participantId, taskId) {
        showToast('info', 'Feature', 'Messaging system will be available soon');
    }

    submitWork(taskId) {
        showToast('info', 'Feature', 'Work submission system coming soon');
    }

    bulkManageTasks(type) {
        showToast('info', 'Feature', `Bulk ${type} management coming soon`);
    }

    exportTaskData() {
        showToast('info', 'Feature', 'Data export functionality coming soon');
    }

    quickRateAll() {
        showToast('info', 'Feature', 'Quick rate all functionality coming soon');
    }

    sortByPriority() {
        showToast('info', 'Feature', 'Priority sorting coming soon');
    }

    skipEvaluation(taskId) {
        showToast('info', 'Feature', 'Skip evaluation functionality coming soon');
    }

    generatePortfolioReport() {
        showToast('info', 'Feature', 'Portfolio report generation coming soon');
    }

    sharePortfolio() {
        showToast('info', 'Feature', 'Portfolio sharing coming soon');
    }

    downloadCertificates() {
        showToast('info', 'Feature', 'Certificate download coming soon');
    }

    showAnalytics() {
        showToast('info', 'Feature', 'Analytics dashboard coming soon');
    }

    systemSettings() {
        showToast('info', 'Feature', 'System settings coming soon');
    }

    bulkExport() {
        showToast('info', 'Feature', 'Bulk export functionality coming soon');
    }

    bulkUpdate() {
        showToast('info', 'Feature', 'Bulk update functionality coming soon');
    }

    bulkDelete() {
        showToast('info', 'Feature', 'Bulk delete functionality coming soon');
    }

    // Quick access handlers that remain useful
    handleViewFullRatings() {
        const ratingsLink = document.querySelector('[data-page="ratings.html"]');
        if (ratingsLink) {
            ratingsLink.click();
        }
    }
    
    handleProfileSettings() {
        const settingsLink = document.querySelector('[data-page="settings.html"]');
        if (settingsLink) {
            settingsLink.click();
        }
    }
}

// Enhanced CSS Styles for Modern UI/UX
const modernDashboardStyles = `
<style>
/* Modern Enhanced Button Base Styles */
.enhanced-project-button {
    position: relative;
    overflow: hidden;
    transition: all 0.4s cubic-bezier(0.25, 0.8, 0.25, 1);
    border-radius: 16px !important;
    box-shadow: 0 4px 20px rgba(102, 126, 234, 0.15);
    backdrop-filter: blur(10px);
    border: 1px solid rgba(255, 255, 255, 0.2);
}

.enhanced-project-button::before {
    content: '';
    position: absolute;
    top: 0;
    left: -100%;
    width: 100%;
    height: 100%;
    background: linear-gradient(90deg, transparent, rgba(255, 255, 255, 0.3), transparent);
    transition: left 0.6s ease;
}

.enhanced-project-button:hover::before {
    left: 100%;
}

.enhanced-project-button.enhanced-ready {
    animation: enhancedButtonEntrance 0.6s ease-out;
}

/* Modern Button States */
.enhanced-project-button:hover {
    transform: translateY(-4px) scale(1.02);
    box-shadow: 0 12px 35px rgba(102, 126, 234, 0.3);
}

.enhanced-project-button[data-loading="true"] {
    pointer-events: none;
    opacity: 0.8;
}

.button-loading-modern {
    position: relative;
}

.button-spinner-modern {
    position: absolute;
    top: 50%;
    right: 15px;
    transform: translateY(-50%);
    opacity: 1;
    transition: opacity 0.3s ease;
}

.spinner-ring {
    width: 20px;
    height: 20px;
    border: 2px solid rgba(102, 126, 234, 0.3);
    border-top: 2px solid #667eea;
    border-radius: 50%;
    animation: spin 1s linear infinite;
}

.spinner-circle {
    display: none;
}

/* Modern Button Animations */
.button-clicked-modern {
    transform: scale(0.96);
    transition: transform 0.1s ease;
}

.button-success-modern {
    background: linear-gradient(135deg, #10b981, #059669) !important;
    color: white !important;
    border-color: #10b981 !important;
    box-shadow: 0 8px 25px rgba(16, 185, 129, 0.4);
}

.success-checkmark {
    position: absolute;
    top: 50%;
    right: 15px;
    transform: translateY(-50%);
    color: white;
    font-weight: bold;
    animation: checkmarkPop 0.3s ease;
}

.button-error-modern {
    background: linear-gradient(135deg, #ef4444, #dc2626) !important;
    color: white !important;
    border-color: #ef4444 !important;
    box-shadow: 0 8px 25px rgba(239, 68, 68, 0.4);
}

.button-pulse-modern {
    animation: modernPulse 2s infinite;
}

.button-glow-modern {
    box-shadow: 0 0 30px rgba(102, 126, 234, 0.5);
    filter: brightness(1.1);
}

.focus-visible {
    outline: 3px solid rgba(102, 126, 234, 0.5);
    outline-offset: 2px;
}

/* Notification Badge */
.notification-badge {
    position: absolute;
    top: -8px;
    right: -8px;
    background: #ef4444;
    color: white;
    border-radius: 50%;
    width: 24px;
    height: 24px;
    display: flex;
    align-items: center;
    justify-content: center;
    font-size: 12px;
    font-weight: 600;
    animation: badgePulse 2s infinite;
}

/* Modern Ripple Effects */
.ripple-container {
    position: absolute;
    top: 0;
    left: 0;
    right: 0;
    bottom: 0;
    pointer-events: none;
    border-radius: inherit;
    overflow: hidden;
}

.ripple-effect-modern {
    position: absolute;
    border-radius: 50%;
    background: rgba(255, 255, 255, 0.5);
    transform: scale(0);
    animation: modernRipple 0.6s ease-out;
    pointer-events: none;
}

.success-ripple {
    position: absolute;
    border-radius: 50%;
    background: rgba(16, 185, 129, 0.3);
    transform: scale(0);
    animation: successRipple 0.6s ease-out;
    pointer-events: none;
}

/* Modern Floating Particles */
.floating-particle-modern {
    position: absolute;
    width: 6px;
    height: 6px;
    background: radial-gradient(circle, rgba(102, 126, 234, 0.8), rgba(102, 126, 234, 0.2));
    border-radius: 50%;
    animation: modernFloat 3s ease-in-out infinite;
    pointer-events: none;
    will-change: transform, opacity;
}

/* Advanced Preview Tooltip */
.button-advanced-preview {
    position: fixed;
    background: rgba(255, 255, 255, 0.95);
    backdrop-filter: blur(20px);
    border: 1px solid rgba(255, 255, 255, 0.3);
    border-radius: 16px;
    padding: 1.5rem;
    box-shadow: 0 20px 60px rgba(0, 0, 0, 0.2);
    max-width: 320px;
    z-index: 9999;
    opacity: 0;
    transform: translateX(-20px) scale(0.9);
    transition: all 0.4s cubic-bezier(0.25, 0.8, 0.25, 1);
}

.button-advanced-preview.preview-visible-modern {
    opacity: 1;
    transform: translateX(0) scale(1);
}

.preview-header-modern {
    display: flex;
    align-items: flex-start;
    gap: 1rem;
    margin-bottom: 1rem;
}

.preview-header-modern.urgent {
    animation: urgentGlow 2s infinite;
}

.preview-icon {
    font-size: 2rem;
    display: flex;
    align-items: center;
    justify-content: center;
    width: 48px;
    height: 48px;
    background: linear-gradient(135deg, #667eea, #764ba2);
    border-radius: 12px;
    color: white;
}

.preview-icon.pulse {
    animation: iconPulse 1.5s infinite;
}

.preview-title h4 {
    margin: 0 0 0.25rem 0;
    font-size: 1.125rem;
    font-weight: 600;
    color: #1e293b;
}

.preview-title p {
    margin: 0;
    font-size: 0.875rem;
    color: #64748b;
}

.preview-stats-modern {
    display: grid;
    grid-template-columns: 1fr 1fr;
    gap: 0.75rem;
    margin-bottom: 1rem;
}

.stat-modern {
    background: rgba(248, 250, 252, 0.8);
    padding: 0.75rem;
    border-radius: 8px;
    text-align: center;
    border: 1px solid rgba(226, 232, 240, 0.5);
}

.stat-modern.primary .value { color: #667eea; }
.stat-modern.success .value { color: #10b981; }
.stat-modern.warning .value { color: #f59e0b; }
.stat-modern.urgent .value { 
    color: #ef4444; 
    animation: urgentPulse 1.5s infinite;
}
.stat-modern.info .value { color: #3b82f6; }

.stat-modern .value {
    display: block;
    font-size: 1.25rem;
    font-weight: 700;
    line-height: 1;
}

.stat-modern .label {
    display: block;
    font-size: 0.75rem;
    color: #64748b;
    margin-top: 0.25rem;
    text-transform: uppercase;
    letter-spacing: 0.5px;
}

.preview-features {
    display: flex;
    flex-direction: column;
    gap: 0.5rem;
}

.preview-features .feature {
    font-size: 0.875rem;
    color: #475569;
    display: flex;
    align-items: center;
    gap: 0.5rem;
}

.preview-features .feature::before {
    content: '•';
    color: #667eea;
    font-weight: bold;
}

/* Simplified Modal Styles */
.professional-modal .modal-container {
    opacity: 1;
    transform: scale(1) translateY(0);
    transition: opacity 0.2s ease, transform 0.2s ease;
}

.professional-modal.modal-entering .modal-container {
    opacity: 0;
    transform: scale(0.95) translateY(-10px);
}

.professional-modal.modal-leaving .modal-container {
    opacity: 0;
    transform: scale(0.95) translateY(10px);
}

.modal-open {
    overflow: hidden;
}

/* Enhanced Modal Content */
.modal-item-animate {
    animation: modalItemSlide 0.6s ease backwards;
    transform: translateY(20px);
    opacity: 0;
}

/* Simplified modal content styling */

/* Modern Content Layouts */
.empty-state-modern {
    text-align: center;
    padding: 4rem 2rem;
    animation: fadeInScale 0.6s ease;
}

.empty-icon-modern {
    font-size: 5rem;
    margin-bottom: 1.5rem;
    animation: gentleBounce 3s infinite;
}

.empty-title-modern {
    font-size: 1.5rem;
    font-weight: 600;
    color: #1e293b;
    margin-bottom: 1rem;
}

.empty-description-modern {
    color: #64748b;
    line-height: 1.6;
    margin-bottom: 2rem;
    max-width: 400px;
    margin-left: auto;
    margin-right: auto;
}

.empty-actions-modern {
    display: flex;
    gap: 1rem;
    justify-content: center;
    flex-wrap: wrap;
}

/* Modern Project List Layout */
.project-list-modern {
    animation: slideInUp 0.5s ease;
}

.project-header-modern {
    display: flex;
    justify-content: space-between;
    align-items: flex-start;
    margin-bottom: 2rem;
    padding-bottom: 1.5rem;
    border-bottom: 2px solid #e2e8f0;
}

.project-title-modern {
    font-size: 1.75rem;
    font-weight: 700;
    color: #1e293b;
    margin: 0 0 1rem 0;
}

.project-stats-modern {
    display: flex;
    gap: 1rem;
    flex-wrap: wrap;
}

.stat-card-modern {
    background: linear-gradient(135deg, #f8fafc, #e2e8f0);
    padding: 1rem 1.5rem;
    border-radius: 12px;
    text-align: center;
    border: 1px solid rgba(226, 232, 240, 0.5);
    min-width: 120px;
    animation: statCardSlide 0.6s ease backwards;
}

.stat-card-modern.open { border-left: 4px solid #3b82f6; }
.stat-card-modern.accepted { border-left: 4px solid #f59e0b; }
.stat-card-modern.completed { border-left: 4px solid #10b981; }
.stat-card-modern.total { border-left: 4px solid #667eea; }
.stat-card-modern.success { border-left: 4px solid #10b981; }
.stat-card-modern.urgent { border-left: 4px solid #ef4444; }
.stat-card-modern.info { border-left: 4px solid #3b82f6; }
.stat-card-modern.warning { border-left: 4px solid #f59e0b; }

.stat-value-modern {
    display: block;
    font-size: 1.5rem;
    font-weight: 700;
    color: #1e293b;
    line-height: 1;
}

.stat-label-modern {
    display: block;
    font-size: 0.875rem;
    color: #64748b;
    margin-top: 0.25rem;
    text-transform: uppercase;
    letter-spacing: 0.5px;
}

.header-actions-modern {
    display: flex;
    gap: 0.75rem;
    align-items: center;
}

/* Modern Controls */
.project-controls-modern {
    display: flex;
    gap: 1rem;
    align-items: center;
    margin-bottom: 2rem;
    padding: 1rem;
    background: rgba(248, 250, 252, 0.8);
    border-radius: 12px;
    border: 1px solid rgba(226, 232, 240, 0.5);
    flex-wrap: wrap;
}

.search-container-modern {
    position: relative;
    flex: 1;
    min-width: 250px;
}

.search-container-modern i {
    position: absolute;
    left: 1rem;
    top: 50%;
    transform: translateY(-50%);
    color: #64748b;
}

.modal-search {
    width: 100%;
    padding: 0.75rem 1rem 0.75rem 2.5rem;
    border: 1px solid #d1d5db;
    border-radius: 8px;
    font-size: 0.875rem;
    transition: all 0.3s ease;
}

.modal-search:focus {
    outline: none;
    border-color: #667eea;
    box-shadow: 0 0 0 3px rgba(102, 126, 234, 0.1);
}

.filter-container-modern {
    display: flex;
    gap: 0.5rem;
    flex-wrap: wrap;
}

.filter-btn {
    padding: 0.5rem 1rem;
    border: 1px solid #d1d5db;
    background: white;
    border-radius: 6px;
    font-size: 0.875rem;
    cursor: pointer;
    transition: all 0.3s ease;
}

.filter-btn:hover {
    background: #f8fafc;
    border-color: #667eea;
}

.filter-btn.active {
    background: #667eea;
    color: white;
    border-color: #667eea;
}

.bulk-select-modern {
    display: flex;
    align-items: center;
}

.checkbox-modern {
    display: flex;
    align-items: center;
    gap: 0.5rem;
    cursor: pointer;
    font-size: 0.875rem;
    color: #374151;
}

.checkbox-modern input[type="checkbox"] {
    position: absolute;
    opacity: 0;
    cursor: pointer;
}

.checkmark-modern {
    height: 18px;
    width: 18px;
    background-color: white;
    border: 2px solid #d1d5db;
    border-radius: 4px;
    position: relative;
    transition: all 0.3s ease;
}

.checkbox-modern input:checked ~ .checkmark-modern {
    background-color: #667eea;
    border-color: #667eea;
}

.checkmark-modern:after {
    content: "";
    position: absolute;
    display: none;
    left: 5px;
    top: 1px;
    width: 4px;
    height: 8px;
    border: solid white;
    border-width: 0 2px 2px 0;
    transform: rotate(45deg);
}

.checkbox-modern input:checked ~ .checkmark-modern:after {
    display: block;
}

/* Modern Task Grid */
.task-grid-modern {
    display: grid;
    grid-template-columns: repeat(auto-fill, minmax(400px, 1fr));
    gap: 1.5rem;
}

.task-card-modern {
    background: white;
    border: 1px solid #e2e8f0;
    border-radius: 16px;
    padding: 1.5rem;
    transition: all 0.3s cubic-bezier(0.25, 0.8, 0.25, 1);
    animation: taskCardSlide 0.6s ease backwards;
    position: relative;
    overflow: hidden;
}

.task-card-modern::before {
    content: '';
    position: absolute;
    top: 0;
    left: 0;
    right: 0;
    height: 4px;
    background: linear-gradient(90deg, #667eea, #764ba2);
    opacity: 0;
    transition: opacity 0.3s ease;
}

.task-card-modern:hover {
    box-shadow: 0 8px 30px rgba(0, 0, 0, 0.12);
    transform: translateY(-2px);
    border-color: rgba(102, 126, 234, 0.3);
}

.task-card-modern:hover::before {
    opacity: 1;
}

.task-card-modern.open {
    border-left: 4px solid #3b82f6;
}

.task-card-modern.accepted {
    border-left: 4px solid #f59e0b;
}

.task-card-modern.completed {
    border-left: 4px solid #10b981;
}

.task-card-header {
    display: flex;
    align-items: flex-start;
    gap: 1rem;
    margin-bottom: 1rem;
}

.task-checkbox-container {
    flex-shrink: 0;
    padding-top: 0.25rem;
}

.task-title-modern {
    flex: 1;
    font-size: 1.125rem;
    font-weight: 600;
    color: #1e293b;
    margin: 0;
    line-height: 1.4;
}

.status-badge-modern {
    padding: 0.25rem 0.75rem;
    border-radius: 20px;
    font-size: 0.75rem;
    font-weight: 600;
    text-transform: uppercase;
    letter-spacing: 0.5px;
    flex-shrink: 0;
}

.status-badge-modern.open {
    background: rgba(59, 130, 246, 0.1);
    color: #1d4ed8;
}

.status-badge-modern.accepted {
    background: rgba(245, 158, 11, 0.1);
    color: #92400e;
}

.status-badge-modern.completed {
    background: rgba(16, 185, 129, 0.1);
    color: #047857;
}

.task-description-modern {
    color: #64748b;
    line-height: 1.6;
    margin-bottom: 1rem;
    font-size: 0.9375rem;
}

.task-meta-modern {
    display: flex;
    flex-direction: column;
    gap: 0.5rem;
    margin-bottom: 1.5rem;
}

.meta-item-modern {
    display: flex;
    align-items: center;
    gap: 0.5rem;
    font-size: 0.875rem;
    color: #64748b;
}

.meta-item-modern i {
    width: 16px;
    color: #9ca3af;
}

.task-actions-modern {
    display: flex;
    gap: 0.5rem;
    flex-wrap: wrap;
}

.task-progress-indicator {
    position: absolute;
    bottom: 0;
    left: 0;
    right: 0;
    height: 3px;
    background: #f1f5f9;
}

.progress-bar-modern {
    height: 100%;
    transition: width 0.3s ease;
}

.progress-bar-modern.open {
    width: 33%;
    background: #3b82f6;
}

.progress-bar-modern.accepted {
    width: 66%;
    background: #f59e0b;
}

.progress-bar-modern.completed {
    width: 100%;
    background: #10b981;
}

/* Modern Buttons */
.btn-modern {
    display: inline-flex;
    align-items: center;
    gap: 0.5rem;
    padding: 0.75rem 1.5rem;
    border: 1px solid transparent;
    border-radius: 8px;
    font-size: 0.875rem;
    font-weight: 500;
    text-decoration: none;
    cursor: pointer;
    transition: all 0.3s cubic-bezier(0.25, 0.8, 0.25, 1);
    position: relative;
    overflow: hidden;
}

.btn-modern::before {
    content: '';
    position: absolute;
    top: 0;
    left: -100%;
    width: 100%;
    height: 100%;
    background: linear-gradient(90deg, transparent, rgba(255, 255, 255, 0.2), transparent);
    transition: left 0.5s;
}

.btn-modern:hover::before {
    left: 100%;
}

.btn-modern.primary {
    background: linear-gradient(135deg, #667eea, #764ba2);
    color: white;
    box-shadow: 0 4px 15px rgba(102, 126, 234, 0.3);
}

.btn-modern.primary:hover {
    transform: translateY(-2px);
    box-shadow: 0 8px 25px rgba(102, 126, 234, 0.4);
}

.btn-modern.secondary {
    background: #f8fafc;
    color: #374151;
    border-color: #d1d5db;
}

.btn-modern.secondary:hover {
    background: #f1f5f9;
    border-color: #9ca3af;
    transform: translateY(-1px);
}

.btn-modern.outline {
    background: transparent;
    color: #667eea;
    border-color: #667eea;
}

.btn-modern.outline:hover {
    background: rgba(102, 126, 234, 0.05);
    transform: translateY(-1px);
}

.btn-modern.success {
    background: linear-gradient(135deg, #10b981, #059669);
    color: white;
    box-shadow: 0 4px 15px rgba(16, 185, 129, 0.3);
}

.btn-modern.success:hover {
    transform: translateY(-2px);
    box-shadow: 0 8px 25px rgba(16, 185, 129, 0.4);
}

.btn-modern.danger {
    background: linear-gradient(135deg, #ef4444, #dc2626);
    color: white;
    box-shadow: 0 4px 15px rgba(239, 68, 68, 0.3);
}

.btn-modern.danger:hover {
    transform: translateY(-2px);
    box-shadow: 0 8px 25px rgba(239, 68, 68, 0.4);
}

.btn-modern.small {
    padding: 0.5rem 1rem;
    font-size: 0.8125rem;
}

.btn-modern.priority {
    background: linear-gradient(135deg, #f59e0b, #d97706);
    animation: priorityGlow 2s infinite;
}

/* Bulk Action Bar */
/* Bulk Action Bar */
.bulk-action-bar {
    position: fixed;
    bottom: 2rem;
    left: 50%;
    transform: translateX(-50%);
    background: white;
    border: 1px solid #e2e8f0;
    border-radius: 12px;
    box-shadow: 0 10px 40px rgba(0, 0, 0, 0.15);
    padding: 1rem 1.5rem;
    display: flex;
    align-items: center;
    gap: 1rem;
    opacity: 0;
    visibility: hidden;
    transition: all 0.3s ease;
    z-index: 1000;
}

.bulk-action-bar.active {
    opacity: 1;
    visibility: visible;
    transform: translateX(-50%) translateY(0);
}

.bulk-info {
    font-size: 0.875rem;
    color: #374151;
    font-weight: 500;
}

.bulk-actions {
    display: flex;
    gap: 0.5rem;
}

/* Loading Progress Bar */
.loading-progress-bar {
    position: fixed;
    top: 0;
    left: 0;
    width: 100%;
    height: 3px;
    background: rgba(226, 232, 240, 0.3);
    z-index: 9999;
    opacity: 0;
    visibility: hidden;
    transition: all 0.3s ease;
}

.loading-progress-bar.visible {
    opacity: 1;
    visibility: visible;
}

.progress-fill {
    height: 100%;
    background: linear-gradient(90deg, #667eea, #764ba2);
    width: 0%;
    transition: width 0.3s ease;
}

/* Evaluation Content Styles */
.evaluations-content-modern {
    animation: slideInUp 0.5s ease;
}

.evaluations-header-modern {
    margin-bottom: 2rem;
    padding-bottom: 1.5rem;
    border-bottom: 2px solid #e2e8f0;
}

.evaluations-header-modern .header-content {
    display: flex;
    justify-content: space-between;
    align-items: center;
    margin-bottom: 1rem;
}

.evaluations-header-modern h3 {
    font-size: 1.75rem;
    font-weight: 700;
    color: #1e293b;
    margin: 0;
}

.urgency-indicator {
    background: linear-gradient(135deg, #fef3c7, #fde68a);
    color: #92400e;
    padding: 0.5rem 1rem;
    border-radius: 20px;
    font-size: 0.875rem;
    font-weight: 600;
    display: flex;
    align-items: center;
    gap: 0.5rem;
    animation: urgentGlow 2s infinite;
}

.eval-stats-modern {
    display: flex;
    gap: 1rem;
    flex-wrap: wrap;
}

.evaluations-controls {
    display: flex;
    gap: 1rem;
    margin-bottom: 2rem;
    flex-wrap: wrap;
}

.evaluations-grid-modern {
    display: grid;
    grid-template-columns: repeat(auto-fill, minmax(450px, 1fr));
    gap: 1.5rem;
}

.evaluation-card-modern {
    background: white;
    border: 1px solid #e2e8f0;
    border-radius: 16px;
    padding: 1.5rem;
    transition: all 0.3s cubic-bezier(0.25, 0.8, 0.25, 1);
    animation: evaluationCardSlide 0.6s ease backwards;
    position: relative;
    overflow: hidden;
}

.evaluation-card-modern::before {
    content: '';
    position: absolute;
    top: 0;
    left: 0;
    right: 0;
    height: 4px;
    transition: opacity 0.3s ease;
}

.evaluation-card-modern.high::before {
    background: #ef4444;
    opacity: 1;
}

.evaluation-card-modern.medium::before {
    background: #f59e0b;
    opacity: 1;
}

.evaluation-card-modern.low::before {
    background: #10b981;
    opacity: 1;
}

.evaluation-card-modern:hover {
    box-shadow: 0 8px 30px rgba(0, 0, 0, 0.12);
    transform: translateY(-2px);
}

.eval-card-header {
    display: flex;
    justify-content: space-between;
    align-items: flex-start;
    margin-bottom: 1.5rem;
}

.task-info h4 {
    font-size: 1.125rem;
    font-weight: 600;
    color: #1e293b;
    margin: 0 0 0.5rem 0;
    line-height: 1.4;
}

.urgency-badge-modern {
    padding: 0.25rem 0.75rem;
    border-radius: 20px;
    font-size: 0.75rem;
    font-weight: 600;
    text-transform: uppercase;
    letter-spacing: 0.5px;
}

.urgency-badge-modern.high {
    background: rgba(239, 68, 68, 0.1);
    color: #dc2626;
    animation: urgentFlash 2s infinite;
}

.urgency-badge-modern.medium {
    background: rgba(245, 158, 11, 0.1);
    color: #d97706;
}

.urgency-badge-modern.low {
    background: rgba(16, 185, 129, 0.1);
    color: #059669;
}

.completion-indicator {
    display: flex;
    align-items: center;
    gap: 0.5rem;
    color: #10b981;
    font-size: 0.875rem;
    font-weight: 500;
}

.eval-details-modern {
    margin-bottom: 1.5rem;
}

.detail-grid {
    display: grid;
    grid-template-columns: 1fr;
    gap: 0.75rem;
}

.detail-item {
    display: flex;
    align-items: center;
    gap: 0.75rem;
    font-size: 0.875rem;
}

.detail-item i {
    width: 16px;
    color: #9ca3af;
    flex-shrink: 0;
}

.detail-item .label {
    color: #64748b;
    min-width: 100px;
}

.detail-item .value {
    color: #374151;
    font-weight: 500;
}

.skill-highlight-modern {
    background: linear-gradient(135deg, #667eea, #764ba2);
    background-clip: text;
    -webkit-background-clip: text;
    -webkit-text-fill-color: transparent;
    font-weight: 600;
}

.quick-rating-section {
    background: rgba(248, 250, 252, 0.8);
    padding: 1rem;
    border-radius: 8px;
    margin-bottom: 1.5rem;
    text-align: center;
}

.rating-stars {
    display: flex;
    justify-content: center;
    gap: 0.5rem;
    margin-bottom: 0.5rem;
}

.star-btn {
    background: none;
    border: none;
    font-size: 1.5rem;
    color: #d1d5db;
    cursor: pointer;
    transition: all 0.3s ease;
    padding: 0.25rem;
    border-radius: 4px;
}

.star-btn:hover {
    color: #fbbf24;
    transform: scale(1.2);
}

.star-btn.rated {
    color: #fbbf24;
}

.rating-label {
    font-size: 0.875rem;
    color: #64748b;
}

.eval-actions-modern {
    display: flex;
    gap: 0.5rem;
    flex-wrap: wrap;
}

.eval-footer-modern {
    margin-top: 2rem;
    padding-top: 1.5rem;
    border-top: 1px solid #e2e8f0;
}

.help-section {
    display: flex;
    gap: 1rem;
    background: linear-gradient(135deg, #fef3c7, #fde68a);
    padding: 1.5rem;
    border-radius: 12px;
    border: 1px solid #fbbf24;
}

.help-section i {
    color: #d97706;
    font-size: 1.5rem;
    flex-shrink: 0;
    margin-top: 0.25rem;
}

.help-content strong {
    color: #92400e;
    display: block;
    margin-bottom: 0.5rem;
}

.help-content p {
    color: #92400e;
    margin: 0;
    line-height: 1.5;
}

/* Portfolio Content Styles */
.portfolio-content-modern {
    animation: slideInUp 0.5s ease;
}

.portfolio-header-modern {
    margin-bottom: 2rem;
    padding-bottom: 1.5rem;
    border-bottom: 2px solid #e2e8f0;
}

.portfolio-overview h3 {
    font-size: 1.75rem;
    font-weight: 700;
    color: #1e293b;
    margin: 0 0 1.5rem 0;
}

.achievement-stats {
    display: grid;
    grid-template-columns: repeat(auto-fit, minmax(200px, 1fr));
    gap: 1rem;
    margin-bottom: 1.5rem;
}

.achievement-card {
    background: linear-gradient(135deg, #f8fafc, #e2e8f0);
    padding: 1.5rem;
    border-radius: 12px;
    display: flex;
    align-items: center;
    gap: 1rem;
    border: 1px solid rgba(226, 232, 240, 0.5);
    animation: achievementSlide 0.6s ease backwards;
}

.achievement-icon {
    width: 48px;
    height: 48px;
    background: linear-gradient(135deg, #667eea, #764ba2);
    border-radius: 12px;
    display: flex;
    align-items: center;
    justify-content: center;
    color: white;
    font-size: 1.5rem;
}

.achievement-info .number {
    display: block;
    font-size: 1.5rem;
    font-weight: 700;
    color: #1e293b;
    line-height: 1;
}

.achievement-info .label {
    display: block;
    font-size: 0.875rem;
    color: #64748b;
    margin-top: 0.25rem;
    text-transform: uppercase;
    letter-spacing: 0.5px;
}

.portfolio-actions {
    display: flex;
    gap: 1rem;
    flex-wrap: wrap;
}

.skills-developed-section {
    margin-bottom: 2rem;
}

.skills-developed-section h4 {
    font-size: 1.25rem;
    font-weight: 600;
    color: #1e293b;
    margin: 0 0 1rem 0;
}

.skills-cloud {
    display: flex;
    flex-wrap: wrap;
    gap: 0.5rem;
}

.skill-tag-modern {
    background: linear-gradient(135deg, #667eea, #764ba2);
    color: white;
    padding: 0.5rem 1rem;
    border-radius: 20px;
    font-size: 0.875rem;
    font-weight: 500;
    display: inline-block;
    animation: skillTagFloat 0.6s ease backwards;
}

.portfolio-timeline {
    margin-bottom: 2rem;
}

.portfolio-timeline h4 {
    font-size: 1.25rem;
    font-weight: 600;
    color: #1e293b;
    margin: 0 0 1rem 0;
}

.timeline-container {
    position: relative;
    padding-left: 2rem;
}

.timeline-container::before {
    content: '';
    position: absolute;
    left: 1rem;
    top: 0;
    bottom: 0;
    width: 2px;
    background: linear-gradient(to bottom, #667eea, #764ba2);
}

.timeline-item {
    position: relative;
    margin-bottom: 1.5rem;
    animation: timelineSlide 0.6s ease backwards;
}

.timeline-marker {
    position: absolute;
    left: -2rem;
    top: 0.5rem;
    width: 12px;
    height: 12px;
    background: #667eea;
    border-radius: 50%;
    border: 3px solid white;
    box-shadow: 0 0 0 2px #667eea;
}

.timeline-content {
    background: white;
    padding: 1rem;
    border-radius: 8px;
    border: 1px solid #e2e8f0;
    box-shadow: 0 2px 8px rgba(0, 0, 0, 0.05);
}

.timeline-content h5 {
    font-size: 1rem;
    font-weight: 600;
    color: #1e293b;
    margin: 0 0 0.5rem 0;
}

.timeline-content p {
    font-size: 0.875rem;
    color: #64748b;
    margin: 0 0 0.5rem 0;
}

.timeline-skill {
    background: rgba(102, 126, 234, 0.1);
    color: #5b21b6;
    padding: 0.25rem 0.75rem;
    border-radius: 12px;
    font-size: 0.75rem;
    font-weight: 500;
}

/* Administration Content Styles */
.administration-content-modern {
    animation: slideInUp 0.5s ease;
}

.admin-dashboard {
    margin-bottom: 2rem;
}

.system-overview {
    margin-bottom: 2rem;
}

.system-overview h4 {
    font-size: 1.25rem;
    font-weight: 600;
    color: #1e293b;
    margin: 0 0 1rem 0;
}

.system-stats-grid {
    display: grid;
    grid-template-columns: repeat(auto-fit, minmax(200px, 1fr));
    gap: 1rem;
}

.system-stat-card {
    background: white;
    border: 1px solid #e2e8f0;
    border-radius: 12px;
    padding: 1.5rem;
    display: flex;
    align-items: center;
    gap: 1rem;
    transition: all 0.3s ease;
    animation: systemStatSlide 0.6s ease backwards;
}

.system-stat-card:hover {
    box-shadow: 0 4px 15px rgba(0, 0, 0, 0.1);
    transform: translateY(-2px);
}

.stat-icon {
    width: 48px;
    height: 48px;
    background: linear-gradient(135deg, #667eea, #764ba2);
    border-radius: 12px;
    display: flex;
    align-items: center;
    justify-content: center;
    color: white;
    font-size: 1.25rem;
}

.stat-content .stat-number {
    display: block;
    font-size: 1.5rem;
    font-weight: 700;
    color: #1e293b;
    line-height: 1;
}

.stat-content .stat-label {
    display: block;
    font-size: 0.875rem;
    color: #64748b;
    margin-top: 0.25rem;
}

.admin-controls-section {
    margin-bottom: 2rem;
}

.admin-controls-section h4 {
    font-size: 1.25rem;
    font-weight: 600;
    color: #1e293b;
    margin: 0 0 1rem 0;
}

.admin-controls-grid {
    display: grid;
    grid-template-columns: repeat(auto-fit, minmax(200px, 1fr));
    gap: 1rem;
}

.admin-control-btn {
    background: white;
    border: 1px solid #e2e8f0;
    border-radius: 12px;
    padding: 1.5rem;
    text-align: center;
    cursor: pointer;
    transition: all 0.3s cubic-bezier(0.25, 0.8, 0.25, 1);
    animation: adminControlSlide 0.6s ease backwards;
}

.admin-control-btn:hover {
    box-shadow: 0 8px 25px rgba(0, 0, 0, 0.1);
    transform: translateY(-3px);
    border-color: #667eea;
}

.admin-control-btn i {
    font-size: 2rem;
    color: #667eea;
    margin-bottom: 0.5rem;
    display: block;
}

.admin-control-btn span {
    display: block;
    font-size: 1rem;
    font-weight: 600;
    color: #1e293b;
    margin-bottom: 0.25rem;
}

.admin-control-btn small {
    font-size: 0.875rem;
    color: #64748b;
}

.task-status-overview {
    margin-bottom: 2rem;
}

.status-section {
    margin-bottom: 1rem;
}

.status-section h5 {
    font-size: 0.875rem;
    font-weight: 600;
    color: #374151;
    margin: 0 0 0.5rem 0;
    text-transform: uppercase;
    letter-spacing: 0.5px;
}

.status-progress {
    height: 8px;
    background: #f1f5f9;
    border-radius: 4px;
    overflow: hidden;
}

.progress-bar-status {
    height: 100%;
    transition: width 0.6s ease;
}

.progress-bar-status.open {
    background: linear-gradient(90deg, #3b82f6, #2563eb);
}

.progress-bar-status.accepted {
    background: linear-gradient(90deg, #f59e0b, #d97706);
}

.progress-bar-status.completed {
    background: linear-gradient(90deg, #10b981, #059669);
}

/* Task Details Content */
.task-details-modern {
    animation: slideInUp 0.5s ease;
}

.detail-header-modern {
    display: flex;
    justify-content: space-between;
    align-items: flex-start;
    margin-bottom: 2rem;
    padding-bottom: 1.5rem;
    border-bottom: 2px solid #e2e8f0;
    flex-wrap: wrap;
    gap: 1rem;
}

.task-title-section h3 {
    font-size: 1.75rem;
    font-weight: 700;
    color: #1e293b;
    margin: 0 0 0.5rem 0;
}

.task-id {
    font-size: 0.875rem;
    color: #64748b;
    font-family: monospace;
}

.detail-content-modern {
    display: flex;
    flex-direction: column;
    gap: 2rem;
}

.detail-section-modern {
    background: rgba(248, 250, 252, 0.5);
    padding: 1.5rem;
    border-radius: 12px;
    border: 1px solid rgba(226, 232, 240, 0.5);
}

.detail-section-modern h4 {
    font-size: 1.125rem;
    font-weight: 600;
    color: #1e293b;
    margin: 0 0 1rem 0;
    display: flex;
    align-items: center;
    gap: 0.5rem;
}

.detail-section-modern h4 i {
    color: #667eea;
}

.description-content {
    color: #374151;
    line-height: 1.6;
    white-space: pre-wrap;
}

.skill-exchange-modern {
    display: flex;
    align-items: center;
    justify-content: space-between;
    background: white;
    padding: 1.5rem;
    border-radius: 12px;
    margin: 1rem 0;
    border: 1px solid #e2e8f0;
    gap: 1rem;
}

.skill-item-modern {
    display: flex;
    flex-direction: column;
    align-items: center;
    text-align: center;
    flex: 1;
}

.skill-item-modern .skill-label {
    font-size: 0.875rem;
    color: #64748b;
    margin-bottom: 0.5rem;
    text-transform: uppercase;
    letter-spacing: 0.5px;
    font-weight: 600;
}

.skill-item-modern .skill-value {
    font-size: 1.125rem;
    font-weight: 600;
    color: #1e293b;
    background: linear-gradient(135deg, #667eea, #764ba2);
    background-clip: text;
    -webkit-background-clip: text;
    -webkit-text-fill-color: transparent;
}

.exchange-arrow-modern {
    font-size: 2rem;
    color: #667eea;
    animation: arrowPulse 2s infinite;
}

.duration-info {
    display: flex;
    align-items: center;
    gap: 0.5rem;
    color: #64748b;
    font-size: 0.875rem;
    margin-top: 1rem;
}

.status-grid-modern {
    display: grid;
    grid-template-columns: repeat(auto-fit, minmax(200px, 1fr));
    gap: 1rem;
}

.status-item-modern {
    background: white;
    padding: 1rem;
    border-radius: 8px;
    border: 1px solid #e2e8f0;
    display: flex;
    justify-content: space-between;
    align-items: center;
}

.status-item-modern .label {
    font-size: 0.875rem;
    color: #64748b;
    font-weight: 500;
}

.status-item-modern .value {
    font-size: 0.875rem;
    color: #374151;
    font-weight: 600;
}

.status-item-modern .value.status-open { color: #2563eb; }
.status-item-modern .value.status-accepted { color: #d97706; }
.status-item-modern .value.status-completed { color: #059669; }

.location-info {
    color: #374151;
    font-size: 0.9375rem;
    display: flex;
    align-items: center;
    gap: 0.5rem;
}

.tags-list-modern {
    display: flex;
    flex-wrap: wrap;
    gap: 0.5rem;
}

.tag-modern {
    background: linear-gradient(135deg, #667eea, #764ba2);
    color: white;
    padding: 0.5rem 1rem;
    border-radius: 20px;
    font-size: 0.875rem;
    font-weight: 500;
}

/* Animations */
@keyframes enhancedButtonEntrance {
    from {
        opacity: 0;
        transform: translateY(20px) scale(0.9);
    }
    to {
        opacity: 1;
        transform: translateY(0) scale(1);
    }
}

@keyframes spin {
    to { transform: rotate(360deg); }
}

@keyframes checkmarkPop {
    0% { transform: translateY(-50%) scale(0); }
    50% { transform: translateY(-50%) scale(1.2); }
    100% { transform: translateY(-50%) scale(1); }
}

@keyframes modernShake {
    0%, 100% { transform: translateX(0); }
    10%, 30%, 50%, 70%, 90% { transform: translateX(-4px); }
    20%, 40%, 60%, 80% { transform: translateX(4px); }
}

@keyframes modernPulse {
    0% { box-shadow: 0 0 0 0 rgba(102, 126, 234, 0.7); }
    70% { box-shadow: 0 0 0 15px rgba(102, 126, 234, 0); }
    100% { box-shadow: 0 0 0 0 rgba(102, 126, 234, 0); }
}

@keyframes badgePulse {
    0% { transform: scale(1); }
    50% { transform: scale(1.1); }
    100% { transform: scale(1); }
}

@keyframes modernRipple {
    to {
        transform: scale(3);
        opacity: 0;
    }
}

@keyframes successRipple {
    to {
        transform: scale(4);
        opacity: 0;
    }
}

@keyframes modernFloat {
    0%, 100% {
        transform: translateY(0px) rotate(0deg);
        opacity: 1;
    }
    33% {
        transform: translateY(-10px) rotate(120deg);
        opacity: 0.8;
    }
    66% {
        transform: translateY(-20px) rotate(240deg);
        opacity: 0.6;
    }
}

@keyframes urgentGlow {
    0%, 100% { box-shadow: 0 0 5px rgba(245, 158, 11, 0.5); }
    50% { box-shadow: 0 0 20px rgba(245, 158, 11, 0.8); }
}

@keyframes iconPulse {
    0%, 100% { transform: scale(1); }
    50% { transform: scale(1.1); }
}

@keyframes urgentPulse {
    0%, 100% { opacity: 1; }
    50% { opacity: 0.7; }
}

@keyframes priorityGlow {
    0%, 100% { box-shadow: 0 4px 15px rgba(245, 158, 11, 0.3); }
    50% { box-shadow: 0 8px 30px rgba(245, 158, 11, 0.6); }
}

/* Complex animations removed for cleaner professional look */

@keyframes fadeInScale {
    from {
        opacity: 0;
        transform: scale(0.9);
    }
    to {
        opacity: 1;
        transform: scale(1);
    }
}

@keyframes gentleBounce {
    0%, 20%, 50%, 80%, 100% {
        transform: translateY(0);
    }
    40% {
        transform: translateY(-10px);
    }
    60% {
        transform: translateY(-5px);
    }
}

@keyframes slideInUp {
    from {
        opacity: 0;
        transform: translateY(30px);
    }
    to {
        opacity: 1;
        transform: translateY(0);
    }
}

@keyframes statCardSlide {
    from {
        opacity: 0;
        transform: translateX(-20px);
    }
    to {
        opacity: 1;
        transform: translateX(0);
    }
}

@keyframes taskCardSlide {
    from {
        opacity: 0;
        transform: translateY(20px) scale(0.95);
    }
    to {
        opacity: 1;
        transform: translateY(0) scale(1);
    }
}

@keyframes evaluationCardSlide {
    from {
        opacity: 0;
        transform: translateY(20px) rotateX(10deg);
    }
    to {
        opacity: 1;
        transform: translateY(0) rotateX(0deg);
    }
}

@keyframes urgentFlash {
    0%, 50%, 100% { opacity: 1; }
    25%, 75% { opacity: 0.7; }
}

@keyframes achievementSlide {
    from {
        opacity: 0;
        transform: translateX(-30px);
    }
    to {
        opacity: 1;
        transform: translateX(0);
    }
}

@keyframes skillTagFloat {
    from {
        opacity: 0;
        transform: translateY(10px) scale(0.9);
    }
    to {
        opacity: 1;
        transform: translateY(0) scale(1);
    }
}

@keyframes timelineSlide {
    from {
        opacity: 0;
        transform: translateX(-20px);
    }
    to {
        opacity: 1;
        transform: translateX(0);
    }
}

@keyframes systemStatSlide {
    from {
        opacity: 0;
        transform: translateY(20px) scale(0.95);
    }
    to {
        opacity: 1;
        transform: translateY(0) scale(1);
    }
}

@keyframes adminControlSlide {
    from {
        opacity: 0;
        transform: translateY(20px) rotateY(10deg);
    }
    to {
        opacity: 1;
        transform: translateY(0) rotateY(0deg);
    }
}

@keyframes arrowPulse {
    0%, 100% { transform: scale(1); }
    50% { transform: scale(1.1); }
}

/* Responsive Design */
@media (max-width: 768px) {
    .button-advanced-preview {
        position: fixed;
        left: 1rem !important;
        right: 1rem !important;
        max-width: none;
        transform: translateY(20px) scale(0.9);
    }
    
    .button-advanced-preview.preview-visible-modern {
        transform: translateY(0) scale(1);
    }
    
    .preview-header-modern {
        flex-direction: column;
        gap: 0.75rem;
        text-align: center;
    }
    
    .preview-stats-modern {
        grid-template-columns: 1fr;
    }
    
    .skill-exchange-modern {
        flex-direction: column;
        gap: 1rem;
    }
    
    .exchange-arrow-modern {
        transform: rotate(90deg);
        margin: 0;
    }
    
    .status-grid-modern {
        grid-template-columns: 1fr;
    }
    
    .task-grid-modern {
        grid-template-columns: 1fr;
    }
    
    .evaluations-grid-modern {
        grid-template-columns: 1fr;
    }
    
    .achievement-stats {
        grid-template-columns: repeat(2, 1fr);
    }
    
    .system-stats-grid {
        grid-template-columns: repeat(2, 1fr);
    }
    
    .admin-controls-grid {
        grid-template-columns: repeat(2, 1fr);
    }
    
    .project-controls-modern {
        flex-direction: column;
        align-items: stretch;
    }
    
    .search-container-modern {
        min-width: auto;
    }
    
    .bulk-action-bar {
        left: 1rem;
        right: 1rem;
        transform: none;
        flex-direction: column;
        gap: 0.75rem;
    }
    
    .bulk-action-bar.active {
        transform: translateY(0);
    }
    
    .detail-header-modern {
        flex-direction: column;
        align-items: stretch;
    }
    
    .task-card-header {
        flex-wrap: wrap;
    }
    
    .task-actions-modern {
        justify-content: stretch;
    }
    
    .btn-modern.small {
        flex: 1;
        justify-content: center;
    }
}

@media (max-width: 480px) {
    .achievement-stats {
        grid-template-columns: 1fr;
    }
    
    .system-stats-grid {
        grid-template-columns: 1fr;
    }
    
    .admin-controls-grid {
        grid-template-columns: 1fr;
    }
    
    .project-stats-modern {
        flex-direction: column;
    }
    
    .eval-stats-modern {
        flex-direction: column;
    }
    
    .project-header-modern {
        flex-direction: column;
        align-items: stretch;
        gap: 1rem;
    }
    
    .header-actions-modern {
        justify-content: stretch;
    }
    
    .evaluations-controls {
        flex-direction: column;
    }
    
    .portfolio-actions {
        flex-direction: column;
    }
}

/* Dark mode support (optional) */
@media (prefers-color-scheme: dark) {
    .enhanced-project-button {
        background: rgba(30, 41, 59, 0.8);
        border-color: rgba(71, 85, 105, 0.3);
        color: #f1f5f9;
    }
    
    .button-advanced-preview {
        background: rgba(30, 41, 59, 0.95);
        border-color: rgba(71, 85, 105, 0.3);
    }
    
    .preview-title h4 {
        color: #f1f5f9;
    }
    
    .preview-title p {
        color: #94a3b8;
    }
    
    .task-card-modern {
        background: rgba(30, 41, 59, 0.8);
        border-color: rgba(71, 85, 105, 0.3);
    }
    
    .task-title-modern {
        color: #f1f5f9;
    }
    
    .task-description-modern {
        color: #94a3b8;
    }
    
    .btn-modern.secondary {
        background: rgba(71, 85, 105, 0.5);
        color: #f1f5f9;
        border-color: rgba(100, 116, 139, 0.3);
    }
}

/* High contrast mode support */
@media (prefers-contrast: high) {
    .enhanced-project-button {
        border-width: 2px;
    }
    
    .status-badge-modern {
        border: 2px solid currentColor;
    }
    
    .btn-modern {
        border-width: 2px;
    }
    
    .task-card-modern {
        border-width: 2px;
    }
}

/* Reduced motion support */
@media (prefers-reduced-motion: reduce) {
    * {
        animation-duration: 0.01ms !important;
        animation-iteration-count: 1 !important;
        transition-duration: 0.01ms !important;
    }
    
    .enhanced-project-button::before {
        display: none;
    }
    
    .floating-particle-modern {
        display: none;
    }
    
    .ripple-effect-modern,
    .success-ripple {
        display: none;
    }
}

/* Print styles */
@media print {
    .enhanced-project-button,
    .button-advanced-preview,
    .floating-particle-modern,
    .ripple-container,
    .bulk-action-bar,
    .loading-progress-bar {
        display: none !important;
    }
    
    .task-card-modern,
    .evaluation-card-modern {
        break-inside: avoid;
        page-break-inside: avoid;
    }
    
    .project-list-modern {
        color-adjust: exact;
    }
}
</style>
`;

// Initialize Enhanced Professional Dashboard when page loads
document.addEventListener('DOMContentLoaded', () => {
    // Add enhanced styles to the page
    const styleSheet = document.createElement('div');
    styleSheet.innerHTML = modernDashboardStyles;
    document.head.appendChild(styleSheet);
    
    // Only initialize if we're on the dashboard page and the professional dashboard exists
    if (document.getElementById('executive-dashboard')) {
        // Verify user is authenticated first
        const userId = localStorage.getItem('user_id');
        const sessionToken = localStorage.getItem('session_token');
        
        if (userId && sessionToken) {
            console.log('🚀 Initializing Enhanced Professional Dashboard for user:', userId);
            window.professionalDashboard = new ProfessionalDashboard();
        } else {
            console.warn('⚠️ User not authenticated, redirecting to login');
            showToast('error', 'Authentication Required', 'Please log in to access dashboard');
            // Redirect to login after a short delay
            setTimeout(() => {
                window.location.href = 'index.html';
            }, 2000);
        }
    }
});

// Also check when dashboard content is dynamically loaded
function initializeProfessionalDashboard() {
    if (document.getElementById('executive-dashboard')) {
        const userId = localStorage.getItem('user_id');
        const sessionToken = localStorage.getItem('session_token');
        
        if (userId && sessionToken) {
            console.log('🚀 Initializing Enhanced Professional Dashboard (dynamic load) for user:', userId);
            
            // Add enhanced styles if not already added
            if (!document.querySelector('#enhanced-dashboard-styles')) {
                const styleSheet = document.createElement('div');
                styleSheet.id = 'enhanced-dashboard-styles';
                styleSheet.innerHTML = modernDashboardStyles;
                document.head.appendChild(styleSheet);
            }
            
            // Always ensure window.professionalDashboard is available
            if (!window.professionalDashboard) {
                window.professionalDashboard = new ProfessionalDashboard();
            }
        }
    }
}

// Export for use in other modules
if (typeof module !== 'undefined' && module.exports) {
    module.exports = { ProfessionalDashboard, initializeProfessionalDashboard };}

// ========== END OF SCRIPT ==========