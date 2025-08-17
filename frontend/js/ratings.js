// ========== MODERN RATINGS SYSTEM - ENHANCED INTEGRATION ==========
// This file provides enhanced integration with the new modern ratings.html interface
// and serves as a bridge for the dashboard.html page loading system.

console.log('🔧 Enhanced Ratings.js loaded - Modern UI Support');

// ========== DASHBOARD INTEGRATION ==========

// Function to initialize the modern ratings page when loaded via dashboard
async function initializeModernRatings() {
    console.log('🚀 Initializing modern ratings page via dashboard integration...');
    
    // Wait for the modern ratings page to be loaded
    if (!document.getElementById('total-reviews')) {
        console.log('⏳ Waiting for modern ratings elements to load...');
        setTimeout(initializeModernRatings, 500);
        return;
    }

    try {
        // Check if the initializeRatingsPage function exists (embedded in ratings.html)
        if (window.initializeRatingsPage && typeof window.initializeRatingsPage === 'function') {
            console.log('✅ Found embedded ratings initialization function, calling it...');
            await window.initializeRatingsPage();
        } else {
            console.warn('⚠️ Embedded ratings function not found, using fallback...');
            await fallbackInitialization();
        }
        
        console.log('✅ Modern ratings page initialized successfully');
        
    } catch (error) {
        console.error('❌ Failed to initialize modern ratings page:', error);
    }
}

// ========== FALLBACK INITIALIZATION ==========
// Provides basic functionality if embedded scripts don't load

async function fallbackInitialization() {
    console.log('🔄 Running fallback ratings initialization...');
    
    const userId = localStorage.getItem('user_id');
    if (!userId) {
        if (window.showToast) {
            window.showToast('error', 'Authentication Required', 'Please log in to view ratings.');
        }
        return;
    }

    // Basic statistics loading
    try {
        const API_BASE = window.API_BASE_URL || "https://alovnqyphwfh7sgab3xugdxpqm0birbo.lambda-url.ap-northeast-1.on.aws";
        const headers = getCompatibleHeaders();
        
        // Load basic data
        const [receivedResponse, givenResponse] = await Promise.allSettled([
            fetch(`${API_BASE}/ratings/my/received?limit=100`, { headers }).then(r => r.json()),
            fetch(`${API_BASE}/ratings/my/given?limit=100`, { headers }).then(r => r.json())
        ]);

        let receivedCount = 0;
        let givenCount = 0;
        let averageRating = 0.0;

        if (receivedResponse.status === 'fulfilled') {
            receivedCount = receivedResponse.value.count || 0;
            if (receivedResponse.value.statistics) {
                averageRating = parseFloat(receivedResponse.value.statistics.average_rating) || 0;
            }
        }

        if (givenResponse.status === 'fulfilled') {
            givenCount = givenResponse.value.count || 0;
        }

        // Update basic UI elements
        updateBasicStats(receivedCount + givenCount, averageRating, receivedCount, givenCount);
        
        if (window.showToast) {
            window.showToast('info', 'Basic Mode', 'Ratings loaded in basic compatibility mode.');
        }

    } catch (error) {
        console.error('❌ Fallback initialization failed:', error);
        if (window.showToast) {
            window.showToast('error', 'Loading Error', 'Failed to load ratings data.');
        }
    }
}

function getCompatibleHeaders() {
    const sessionToken = localStorage.getItem('session_token');
    const userId = localStorage.getItem('user_id');
    
    const headers = {
        'Content-Type': 'application/json'
    };
    
    if (sessionToken) {
        headers['Authorization'] = `Bearer ${sessionToken}`;
        headers['x-session-token'] = sessionToken;
    }
    
    if (userId) {
        headers['x-user-id'] = userId;
    }
    
    return headers;
}

function updateBasicStats(totalReviews, avgRating, reviewsReceived, reviewsGiven) {
    console.log('📊 Updating basic statistics:', { totalReviews, avgRating, reviewsReceived, reviewsGiven });
    
    const elements = {
        'total-reviews': totalReviews,
        'avg-rating': avgRating.toFixed(1),
        'reviews-received': reviewsReceived,
        'reviews-given': reviewsGiven,
        'received-count': reviewsReceived,
        'given-count': reviewsGiven
    };

    Object.entries(elements).forEach(([id, value]) => {
        const element = document.getElementById(id);
        if (element) {
            element.textContent = value;
            console.log(`📊 Updated ${id}: ${value}`);
        }
    });

    // Update stars display
    const starsEl = document.getElementById('avg-stars');
    if (starsEl) {
        updateBasicStarsDisplay(starsEl, avgRating);
    }
}

function updateBasicStarsDisplay(container, rating) {
    const stars = container.querySelectorAll('.star');
    const filledStars = Math.floor(rating);
    
    stars.forEach((star, index) => {
        if (index < filledStars) {
            star.classList.remove('empty');
        } else {
            star.classList.add('empty');
        }
    });
}

// ========== ENHANCED FEATURES SUPPORT ==========

// Support for advanced features when modern ratings page is active
function setupEnhancedFeatures() {
    console.log('🎨 Setting up enhanced features...');

    // Support for real-time updates
    setupRealTimeUpdates();
    
    // Support for keyboard shortcuts
    setupKeyboardShortcuts();
    
    // Support for theme integration
    setupThemeIntegration();
}

function setupRealTimeUpdates() {
    // Periodic refresh of ratings data
    setInterval(async () => {
        if (window.ratingsState && !window.ratingsState.isLoading) {
            try {
                // Only refresh if the user is on the ratings page
                if (window.location.hash.includes('ratings') || 
                    document.querySelector('.ratings-page-container')) {
                    
                    if (window.refreshAllData && typeof window.refreshAllData === 'function') {
                        console.log('🔄 Performing periodic refresh...');
                        await window.refreshAllData();
                    }
                }
            } catch (error) {
                console.warn('⚠️ Periodic refresh failed:', error);
            }
        }
    }, 5 * 60 * 1000); // Every 5 minutes
}

function setupKeyboardShortcuts() {
    document.addEventListener('keydown', function(event) {
        // Only handle shortcuts when ratings page is active
        if (!document.querySelector('.ratings-page-container')) return;
        
        // Ctrl/Cmd + R: Refresh data
        if ((event.ctrlKey || event.metaKey) && event.key === 'r') {
            event.preventDefault();
            if (window.refreshAllData) {
                window.refreshAllData();
            }
        }
        
        // Ctrl/Cmd + E: Export data
        if ((event.ctrlKey || event.metaKey) && event.key === 'e') {
            event.preventDefault();
            if (window.showExportModal) {
                window.showExportModal();
            }
        }
        
        // Escape: Close modals
        if (event.key === 'Escape') {
            if (window.hideAllModals) {
                window.hideAllModals();
            }
        }
    });
}

function setupThemeIntegration() {
    // Watch for theme changes and update ratings page accordingly
    const observer = new MutationObserver(function(mutations) {
        mutations.forEach(function(mutation) {
            if (mutation.type === 'attributes' && 
                (mutation.attributeName === 'class' || mutation.attributeName === 'data-theme')) {
                updateRatingsTheme();
            }
        });
    });

    // Observe theme changes on document body
    observer.observe(document.body, {
        attributes: true,
        attributeFilter: ['class', 'data-theme']
    });
}

function updateRatingsTheme() {
    // Update ratings page theme based on global theme
    const ratingsContainer = document.querySelector('.ratings-page-container');
    if (!ratingsContainer) return;

    const isDarkMode = document.body.classList.contains('dark-mode') || 
                      document.body.getAttribute('data-theme') === 'dark';

    if (isDarkMode) {
        ratingsContainer.classList.add('dark-theme');
    } else {
        ratingsContainer.classList.remove('dark-theme');
    }
}

// ========== ANALYTICS AND INSIGHTS ==========

// Advanced analytics functions for the modern ratings system
function generateRatingsInsights() {
    if (!window.ratingsState || !window.ratingsState.statistics) {
        console.warn('⚠️ No ratings data available for insights');
        return null;
    }

    const stats = window.ratingsState.statistics;
    const insights = [];

    // Performance insights
    if (stats.averageRating > 4.0) {
        insights.push({
            type: 'positive',
            title: 'Excellent Performance',
            message: `You have an outstanding ${stats.averageRating.toFixed(1)}-star rating!`
        });
    } else if (stats.averageRating < 3.0) {
        insights.push({
            type: 'improvement',
            title: 'Room for Growth',
            message: 'Consider focusing on task quality to improve your ratings.'
        });
    }

    // Activity insights
    if (stats.reviewsGiven > stats.reviewsReceived) {
        insights.push({
            type: 'info',
            title: 'Active Contributor',
            message: 'You rate others more often than you receive ratings - great engagement!'
        });
    }

    // Milestone insights
    if (stats.totalReviews >= 50) {
        insights.push({
            type: 'achievement',
            title: 'Milestone Reached',
            message: `Congratulations on reaching ${stats.totalReviews} total reviews!`
        });
    }

    return insights;
}

function displayRatingsInsights() {
    const insights = generateRatingsInsights();
    if (!insights || insights.length === 0) return;

    // Display insights in the analytics section if available
    const analyticsContainer = document.querySelector('#activity-timeline .timeline-content');
    if (analyticsContainer) {
        const insightsHTML = insights.map(insight => `
            <div class="insight-card ${insight.type}">
                <h4>${insight.title}</h4>
                <p>${insight.message}</p>
            </div>
        `).join('');

        analyticsContainer.innerHTML = insightsHTML;
    }
}

// ========== ERROR RECOVERY ==========

function setupErrorRecovery() {
    // Global error handler for ratings-related errors
    window.addEventListener('error', function(event) {
        if (event.filename && event.filename.includes('ratings')) {
            console.error('❌ Ratings error detected:', event.error);
            
            // Attempt to recover by reinitializing
            setTimeout(() => {
                console.log('🔄 Attempting ratings recovery...');
                if (window.initializeRatingsPage) {
                    window.initializeRatingsPage().catch(err => {
                        console.error('❌ Recovery failed:', err);
                    });
                }
            }, 2000);
        }
    });

    // Handle API errors gracefully
    window.addEventListener('unhandledrejection', function(event) {
        if (event.reason && event.reason.message && 
            (event.reason.message.includes('ratings') || event.reason.message.includes('401'))) {
            console.warn('⚠️ Unhandled ratings API error:', event.reason);
            
            // Show user-friendly message
            if (window.showToast) {
                if (event.reason.message.includes('401')) {
                    window.showToast('error', 'Session Expired', 'Please log in again to continue.');
                } else {
                    window.showToast('warning', 'Connection Issue', 'Retrying connection...');
                }
            }
        }
    });
}

// ========== PERFORMANCE OPTIMIZATION ==========

// Lazy loading for large datasets
function setupLazyLoading() {
    // Implement intersection observer for pagination
    const observer = new IntersectionObserver((entries) => {
        entries.forEach(entry => {
            if (entry.isIntersecting && entry.target.classList.contains('load-more-trigger')) {
                const type = entry.target.dataset.type;
                if (window.loadMoreRatings && typeof window.loadMoreRatings === 'function') {
                    window.loadMoreRatings(type);
                }
            }
        });
    }, { threshold: 0.1 });

    // Observe load more triggers when they appear
    const mutationObserver = new MutationObserver((mutations) => {
        mutations.forEach(mutation => {
            mutation.addedNodes.forEach(node => {
                if (node.nodeType === Node.ELEMENT_NODE) {
                    const triggers = node.querySelectorAll('.load-more-trigger');
                    triggers.forEach(trigger => observer.observe(trigger));
                }
            });
        });
    });

    mutationObserver.observe(document.body, { childList: true, subtree: true });
}

// ========== ACCESSIBILITY ENHANCEMENTS ==========

function setupAccessibilityEnhancements() {
    // Add ARIA labels and descriptions
    const ratingsContainer = document.querySelector('.ratings-page-container');
    if (ratingsContainer) {
        ratingsContainer.setAttribute('role', 'main');
        ratingsContainer.setAttribute('aria-label', 'Ratings and Reviews Dashboard');
    }

    // Enhance keyboard navigation
    document.addEventListener('keydown', function(event) {
        // Tab navigation improvements
        if (event.key === 'Tab' && event.target.classList.contains('review-card')) {
            event.target.setAttribute('aria-selected', 'true');
        }
    });

    // Screen reader announcements for dynamic content
    function announceUpdate(message) {
        const announcement = document.createElement('div');
        announcement.setAttribute('aria-live', 'polite');
        announcement.setAttribute('aria-atomic', 'true');
        announcement.style.position = 'absolute';
        announcement.style.left = '-10000px';
        announcement.textContent = message;
        document.body.appendChild(announcement);
        setTimeout(() => document.body.removeChild(announcement), 1000);
    }

    // Make announcements globally available
    window.announceRatingsUpdate = announceUpdate;
}

// ========== INTEGRATION HELPERS ==========

// Helper function to check if modern ratings UI is loaded
function isModernRatingsLoaded() {
    return !!(document.querySelector('.ratings-page-container') && 
              document.getElementById('total-reviews') && 
              window.initializeRatingsPage);
}

// Helper function to safely call modern ratings functions
function safelyCallRatingsFunction(functionName, ...args) {
    if (window[functionName] && typeof window[functionName] === 'function') {
        try {
            return window[functionName](...args);
        } catch (error) {
            console.error(`❌ Error calling ${functionName}:`, error);
            return null;
        }
    }
    return null;
}

// ========== GLOBAL INITIALIZATION ==========

// Auto-initialize when ratings page is detected
function autoInitialize() {
    // Check if we're on the ratings page (either directly or via dashboard)
    if (window.location.pathname.includes('ratings.html') || 
        document.querySelector('[data-page="ratings.html"]')) {
        
        console.log('🎯 Ratings page detected, starting initialization...');
        initializeModernRatings();
    }
}

// Setup enhanced features regardless of page
setupEnhancedFeatures();
setupErrorRecovery();
setupLazyLoading();
setupAccessibilityEnhancements();

// ========== EXPORT FUNCTIONS ==========

// Make functions available globally for dashboard integration
window.initializeModernRatings = initializeModernRatings;
window.isModernRatingsLoaded = isModernRatingsLoaded;
window.safelyCallRatingsFunction = safelyCallRatingsFunction;
window.generateRatingsInsights = generateRatingsInsights;
window.displayRatingsInsights = displayRatingsInsights;
window.updateBasicStats = updateBasicStats;

// Backward compatibility
window.initializeRatingsSystem = initializeModernRatings;
window.loadRatingsPageSafe = initializeModernRatings;

// ========== AUTO-INITIALIZATION ==========

// Try to initialize on load
if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', autoInitialize);
} else {
    autoInitialize();
}

// Also initialize when content is dynamically loaded (for dashboard integration)
const observer = new MutationObserver((mutations) => {
    mutations.forEach(mutation => {
        mutation.addedNodes.forEach(node => {
            if (node.nodeType === Node.ELEMENT_NODE) {
                if (node.querySelector && node.querySelector('.ratings-page-container')) {
                    console.log('🔄 Ratings content dynamically loaded, initializing...');
                    setTimeout(initializeModernRatings, 100);
                }
            }
        });
    });
});

observer.observe(document.body, { childList: true, subtree: true });

console.log('✅ Enhanced Ratings Integration System Loaded');
console.log('📋 Available Functions:', {
    'initializeModernRatings': 'Initialize the modern ratings page',
    'isModernRatingsLoaded': 'Check if modern UI is loaded',
    'generateRatingsInsights': 'Generate performance insights',
    'updateBasicStats': 'Update basic statistics display'
});