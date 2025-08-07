// ========== TASK FEED PAGE SPECIFIC JAVASCRIPT ==========

// Initialize task feed page when DOM is ready
document.addEventListener('DOMContentLoaded', function() {
  console.log('📋 Task Feed page loaded');
  
  // Initialize search if elements exist
  setTimeout(() => {
    if (typeof initializeSearch === 'function') {
      initializeSearch();
    }
    
    // Load initial task feed
    if (typeof loadTaskFeed === 'function') {
      loadTaskFeed();
    }
  }, 100);
});

// Add keyboard shortcuts for search
document.addEventListener('keydown', function(e) {
  // Ctrl/Cmd + K to focus search
  if ((e.ctrlKey || e.metaKey) && e.key === 'k') {
    e.preventDefault();
    const searchInput = document.getElementById('main-search-input');
    if (searchInput) {
      searchInput.focus();
      searchInput.select();
    }
  }
  
  // Escape to clear search
  if (e.key === 'Escape') {
    const searchInput = document.getElementById('main-search-input');
    const activeElement = document.activeElement;
    
    if (activeElement === searchInput && searchInput.value) {
      if (typeof clearSearch === 'function') {
        clearSearch();
      }
    }
  }
});

// Handle search suggestions navigation
document.addEventListener('keydown', function(e) {
  const searchInput = document.getElementById('main-search-input');
  if (document.activeElement === searchInput) {
    if (typeof handleSearchKeyNavigation === 'function') {
      handleSearchKeyNavigation(e);
    }
  }
});

// Auto-save search preferences (optional enhancement)
function saveSearchPreferences() {
  try {
    const preferences = {
      sortBy: currentSortBy || 'relevance',
      lastSearchTime: Date.now()
    };
    
    localStorage.setItem('taskFeedPreferences', JSON.stringify(preferences));
  } catch (error) {
    console.warn('Could not save search preferences:', error);
  }
}

// Load search preferences (optional enhancement)
function loadSearchPreferences() {
  try {
    const saved = localStorage.getItem('taskFeedPreferences');
    if (saved) {
      const preferences = JSON.parse(saved);
      
      // Apply saved sort preference
      const sortSelect = document.getElementById('sort-select');
      if (sortSelect && preferences.sortBy) {
        sortSelect.value = preferences.sortBy;
        if (typeof window !== 'undefined' && window.currentSortBy !== undefined) {
          window.currentSortBy = preferences.sortBy;
        }
      }
    }
  } catch (error) {
    console.warn('Could not load search preferences:', error);
  }
}

// Initialize preferences on load
setTimeout(loadSearchPreferences, 200);

console.log('✅ Task Feed page script loaded');