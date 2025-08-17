// ========== MISSING CORE FUNCTIONS FOR RATINGS SYSTEM ==========
// Add these functions to your main script.js file

// API Configuration - Use global API URL set by main script.js
const API_BASE_URL = window.API_BASE_URL || "https://alovnqyphwfh7sgab3xugdxpqm0birbo.lambda-url.ap-northeast-1.on.aws"; // Use global API URL with fallback

// ========== AUTHENTICATION FUNCTIONS ==========

function getSessionToken() {
  // Get session token from localStorage, sessionStorage, or cookies
  return localStorage.getItem('session_token') || 
         sessionStorage.getItem('session_token') ||
         getCookie('session_token') || 
         null;
}

function getUserId() {
  // Get user ID from localStorage, sessionStorage, or cookies
  return localStorage.getItem('user_id') || 
         sessionStorage.getItem('user_id') ||
         getCookie('user_id') || 
         null;
}

function getCookie(name) {
  const value = `; ${document.cookie}`;
  const parts = value.split(`; ${name}=`);
  if (parts.length === 2) return parts.pop().split(';').shift();
  return null;
}

// ========== API REQUEST FUNCTION ==========

async function apiRequest(endpoint, options = {}) {
  try {
    const sessionToken = getSessionToken();
    const userId = getUserId();
    
    // Default headers
    const headers = {
      "Content-Type": "application/json",
      ...options.headers
    };
    
    // Add authentication headers if available
    if (sessionToken) {
      headers["Authorization"] = `Bearer ${sessionToken}`;
      headers["x-session-token"] = sessionToken;
    }
    
    if (userId) {
      headers["x-user-id"] = userId;
    }
    
    // Make the request
    const response = await fetch(`${API_BASE_URL}${endpoint}`, {
      method: options.method || "GET",
      headers: headers,
      body: options.body || null,
      ...options
    });
    
    // Handle response
    if (!response.ok) {
      let errorMessage = `Request failed with status ${response.status}`;
      
      try {
        const errorData = await response.json();
        errorMessage = errorData.detail || errorData.message || errorMessage;
      } catch (e) {
        // If response is not JSON, use status text
        errorMessage = response.statusText || errorMessage;
      }
      
      throw new Error(errorMessage);
    }
    
    // Return JSON response
    return await response.json();
    
  } catch (error) {
    console.error(`API Request failed for ${endpoint}:`, error);
    throw error;
  }
}

// ========== TOAST NOTIFICATION FUNCTION ==========

function showToast(type, title, message, duration = 5000) {
  console.log(`Toast [${type.toUpperCase()}]: ${title} - ${message}`);
  
  // Check if there's already a toast container
  let toastContainer = document.getElementById('toast-container');
  
  if (!toastContainer) {
    // Create toast container if it doesn't exist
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
      pointer-events: none;
    `;
    document.body.appendChild(toastContainer);
  }
  
  // Create toast element
  const toast = document.createElement('div');
  toast.className = `toast toast-${type}`;
  
  // Toast styles
  const bgColor = type === 'success' ? '#10b981' : 
                  type === 'error' ? '#ef4444' : 
                  type === 'warning' ? '#f59e0b' : '#3b82f6';
  
  toast.style.cssText = `
    background: ${bgColor};
    color: white;
    padding: 16px 20px;
    border-radius: 8px;
    box-shadow: 0 4px 12px rgba(0, 0, 0, 0.15);
    max-width: 400px;
    min-width: 300px;
    pointer-events: auto;
    transform: translateX(100%);
    transition: transform 0.3s ease;
    cursor: pointer;
  `;
  
  toast.innerHTML = `
    <div style="display: flex; justify-content: space-between; align-items: flex-start; gap: 12px;">
      <div>
        <div style="font-weight: 600; margin-bottom: 4px;">${title}</div>
        <div style="font-size: 14px; opacity: 0.9;">${message}</div>
      </div>
      <button style="background: none; border: none; color: white; font-size: 18px; cursor: pointer; opacity: 0.7; line-height: 1;" onclick="this.parentElement.parentElement.remove()">×</button>
    </div>
  `;
  
  // Add to container
  toastContainer.appendChild(toast);
  
  // Animate in
  setTimeout(() => {
    toast.style.transform = 'translateX(0)';
  }, 10);
  
  // Auto remove
  setTimeout(() => {
    toast.style.transform = 'translateX(100%)';
    setTimeout(() => {
      if (toast.parentElement) {
        toast.remove();
      }
    }, 300);
  }, duration);
  
  // Remove on click
  toast.addEventListener('click', () => {
    toast.style.transform = 'translateX(100%)';
    setTimeout(() => {
      if (toast.parentElement) {
        toast.remove();
      }
    }, 300);
  });
}

// ========== NAVIGATION FUNCTIONS ==========

// Function to handle page navigation (if you have SPA routing)
function navigateToPage(pageName) {
  // This depends on your navigation system
  // For a simple implementation:
  
  // Hide all pages
  document.querySelectorAll('.page-content').forEach(page => {
    page.style.display = 'none';
  });
  
  // Show target page
  const targetPage = document.getElementById(`${pageName}-content`);
  if (targetPage) {
    targetPage.style.display = 'block';
  }
  
  // Update active navigation
  document.querySelectorAll('.nav-link').forEach(link => {
    link.classList.remove('active');
  });
  
  const activeLink = document.querySelector(`[data-page="${pageName}"]`);
  if (activeLink) {
    activeLink.classList.add('active');
  }
  
  // Load page-specific content
  switch(pageName) {
    case 'ratings':
      if (typeof loadRatingsPageSafe === 'function') {
        loadRatingsPageSafe();
      }
      break;
    case 'dashboard':
      if (typeof loadDashboard === 'function') {
        loadDashboard();
      }
      break;
    // Add other pages as needed
  }
}

// ========== UTILITY FUNCTIONS ==========

// Function to format currency (if needed)
function formatCurrency(amount) {
  return new Intl.NumberFormat('en-PH', {
    style: 'currency',
    currency: 'PHP'
  }).format(amount);
}

// Function to debounce API calls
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

// Function to check if user is authenticated
function isAuthenticated() {
  return !!(getSessionToken() && getUserId());
}

// Global session error state for anti-spam protection
let globalSessionErrorState = {
  isHandlingAuthError: false,
  lastAuthErrorTime: 0,
  errorCooldownMs: 5000, // 5 seconds cooldown
  redirectScheduled: false
};

// Function to handle authentication errors with anti-spam protection
function handleAuthError() {
  const now = Date.now();
  
  // Prevent spam - only handle one auth error per cooldown period
  if (globalSessionErrorState.isHandlingAuthError || 
      (now - globalSessionErrorState.lastAuthErrorTime) < globalSessionErrorState.errorCooldownMs) {
    console.log('⏸️ Auth error already being handled or in cooldown period (core.js)');
    return;
  }
  
  globalSessionErrorState.isHandlingAuthError = true;
  globalSessionErrorState.lastAuthErrorTime = now;
  
  console.warn('🔒 Handling authentication failure (core.js) - clearing data and redirecting');
  
  // Clear stored auth data
  localStorage.removeItem('session_token');
  localStorage.removeItem('user_id');
  sessionStorage.removeItem('session_token');
  sessionStorage.removeItem('user_id');
  
  // Show login prompt
  showToast('error', 'Session Expired', 'Please log in again to continue.');
  
  // Only schedule redirect once
  if (!globalSessionErrorState.redirectScheduled) {
    globalSessionErrorState.redirectScheduled = true;
    setTimeout(() => {
      window.location.href = 'index.html';
    }, 2000);
  }
}

// ========== GLOBAL EVENT LISTENERS ==========

// Handle authentication errors globally - DISABLED to prevent conflict with centralized handling
// window.addEventListener('unhandledrejection', (event) => {
//   if (event.reason?.message?.includes('401') || 
//       event.reason?.message?.includes('unauthorized')) {
//     handleAuthError();
//   }
// });

// Handle network errors
window.addEventListener('online', () => {
  showToast('success', 'Connection Restored', 'You are back online.');
});

window.addEventListener('offline', () => {
  showToast('warning', 'Connection Lost', 'You are currently offline.');
});

// ========== EXPORT FUNCTIONS ==========

// Make functions globally available
window.apiRequest = apiRequest;
window.showToast = showToast;
window.getSessionToken = getSessionToken;
window.getUserId = getUserId;
window.navigateToPage = navigateToPage;
window.isAuthenticated = isAuthenticated;
window.handleAuthError = handleAuthError;
window.debounce = debounce;
window.formatCurrency = formatCurrency;

// ========== INITIALIZATION ==========

// Initialize when DOM is ready
document.addEventListener('DOMContentLoaded', () => {
  console.log('🚀 Core functions initialized');
  
  // Check authentication status
  if (isAuthenticated()) {
    console.log('✅ User is authenticated');
  } else {
    console.log('❌ User is not authenticated');
  }
  
  // Initialize navigation if elements exist
  const navLinks = document.querySelectorAll('.nav-link[data-page]');
  navLinks.forEach(link => {
    link.addEventListener('click', (e) => {
      e.preventDefault();
      const pageName = link.getAttribute('data-page');
      navigateToPage(pageName);
    });
  });
});

console.log('📦 Core functions loaded');