// ========== COMPLETE RATINGS SYSTEM IMPLEMENTATION ==========
// This file implements all ratings functionality required by prompt.txt

// ========== CONFIGURATION ==========
const RATINGS_CONFIG = {
    API_BASE: window.API_BASE_URL || "http://127.0.0.1:8000", // Use global API URL
    ENDPOINTS: {
        GET_ALL_RATINGS: "/ratings",
        GET_MY_RECEIVED: "/ratings/my/received",
        GET_MY_GIVEN: "/ratings/my/given",
        EXPORT_RATINGS: "/ratings/export",
        CREATE_RATING: "/ratings",
        FLAG_RATING: "/ratings/{id}/flag"
    },
    PAGINATION: {
        DEFAULT_LIMIT: 10,
        MAX_LIMIT: 50
    }
};

// ========== GLOBAL STATE ==========
let ratingsState = {
    currentTab: 'my-received',
    currentPage: 1,
    currentFilters: {
        search: '',
        rating: 'all',
        sort: 'newest'
    },
    loadedRatings: {
        received: [],
        given: []
    },
    statistics: null,
    isLoading: false
};

// ========== UTILITY FUNCTIONS ==========

function getRatingsAuthHeaders() {
    // Use global getAuthHeaders if available, otherwise fallback
    if (window.getAuthHeaders && typeof window.getAuthHeaders === 'function') {
        return window.getAuthHeaders();
    }
    
    // Fallback implementation
    const sessionToken = localStorage.getItem('session_token');
    const userId = localStorage.getItem('user_id');
    
    const headers = {
        'Content-Type': 'application/json'
    };
    
    // Add session token if available (preferred method)
    if (sessionToken) {
        headers['Authorization'] = `Bearer ${sessionToken}`;
        headers['x-session-token'] = sessionToken;
    }
    
    // Add user ID as fallback (for backward compatibility)
    if (userId) {
        headers['x-user-id'] = userId;
    }
    
    return headers;
}

async function makeRatingsAPICall(endpoint, options = {}) {
    try {
        console.log(`🌐 Making API call to: ${endpoint}`);
        console.log(`🌐 Options:`, options);
        
        // Use the existing apiRequest function if available, otherwise fallback to fetch
        if (window.apiRequest) {
            console.log(`🌐 Using window.apiRequest for: ${endpoint}`);
            const result = await window.apiRequest(endpoint, options);
            console.log(`🌐 window.apiRequest result:`, result);
            return result;
        }
        
        // Fallback to direct fetch with same headers as existing code
        const url = `${RATINGS_CONFIG.API_BASE}${endpoint}`;
        const headers = getRatingsAuthHeaders();
        
        console.log(`🌐 Fallback fetch to URL: ${url}`);
        console.log(`🌐 Headers:`, headers);
        
        const response = await fetch(url, {
            method: options.method || 'GET',
            headers: { ...headers, ...options.headers },
            body: options.body || null,
            ...options
        });

        console.log(`🌐 Response status: ${response.status}`);
        console.log(`🌐 Response ok: ${response.ok}`);

        if (!response.ok) {
            let errorMessage = `Request failed with status ${response.status}`;
            try {
                const errorData = await response.json();
                console.log(`🌐 Error data:`, errorData);
                errorMessage = errorData.detail || errorData.message || errorMessage;
            } catch (e) {
                errorMessage = response.statusText || errorMessage;
            }
            throw new Error(errorMessage);
        }

        const jsonResult = await response.json();
        console.log(`🌐 JSON result:`, jsonResult);
        return jsonResult;
    } catch (error) {
        console.error(`❌ API call failed for ${endpoint}:`, error);
        
        // Handle auth errors
        if (error.message.includes('401') || error.message.includes('unauthorized')) {
            if (window.handleAuthError) {
                window.handleAuthError();
            }
        }
        
        throw error;
    }
}

function showRatingsToast(type, title, message) {
    if (window.showToast && typeof window.showToast === 'function') {
        window.showToast(type, title, message);
    } else {
        console.log(`${type.toUpperCase()}: ${title} - ${message}`);
        // Create a simple fallback notification
        alert(`${title}: ${message}`);
    }
}

function formatDate(dateString) {
    try {
        const date = new Date(dateString);
        return date.toLocaleDateString('en-US', {
            year: 'numeric',
            month: 'long',
            day: 'numeric',
            hour: '2-digit',
            minute: '2-digit'
        });
    } catch (error) {
        return dateString;
    }
}

function formatRating(rating) {
    const stars = '★'.repeat(rating) + '☆'.repeat(5 - rating);
    return { stars, rating };
}

// ========== MAIN INITIALIZATION FUNCTION ==========

async function initializeRatingsSystem() {
    console.log('🌟 Initializing complete ratings system...');
    
    // Check if DOM elements are available
    const domCheck = {
        totalReviews: !!document.getElementById('total-reviews'),
        avgRating: !!document.getElementById('avg-rating'),
        receivedCount: !!document.getElementById('received-count'),
        givenCount: !!document.getElementById('given-count'),
        ratingNumber: !!document.querySelector('.rating-number'),
        starsVisual: !!document.querySelector('.stars-visual'),
        totalReviewsText: !!document.querySelector('.total-reviews')
    };
    
    console.log('🔍 DOM Elements Check:', domCheck);
    
    // If key elements are not found, wait and retry
    if (!domCheck.totalReviews || !domCheck.avgRating) {
        console.warn('⚠️ Key DOM elements not found, retrying in 500ms...');
        setTimeout(() => initializeRatingsSystem(), 500);
        return;
    }
    
    try {
        // Check if user is authenticated using the same method as existing code
        const userId = localStorage.getItem('user_id');
        const sessionToken = localStorage.getItem('session_token');
        
        console.log('🔍 Authentication check:', {
            userId: userId ? `${userId.substring(0, 8)}...` : 'None',
            sessionToken: sessionToken ? `${sessionToken.substring(0, 8)}...` : 'None',
            hasApiRequest: typeof window.apiRequest === 'function',
            hasApiBase: !!window.API_BASE_URL,
            actualApiBase: RATINGS_CONFIG.API_BASE
        });
        
        if (!userId) {
            console.warn('❌ No user ID found in localStorage');
            showRatingsToast('error', 'Authentication Required', 'Please log in to view ratings.');
            return;
        }

        console.log('🔧 Initializing UI components...');
        
        // Initialize UI components
        initializeRatingsTabs();
        initializeSearchAndFilters();
        initializeViewToggle();
        initializeModalHandlers();

        console.log('📊 Loading initial data...');
        
        // Load received and given ratings first, then calculate statistics from that data
        console.log('📊 Loading ratings data first...');
        const results = await Promise.allSettled([
            loadReceivedRatings(),
            loadGivenRatings()
        ]);
        
        // Log results
        results.forEach((result, index) => {
            const names = ['Received Ratings', 'Given Ratings'];
            if (result.status === 'fulfilled') {
                console.log(`✅ ${names[index]} loaded successfully`);
            } else {
                console.error(`❌ ${names[index]} failed:`, result.reason);
            }
        });

        // Always calculate statistics regardless of whether individual calls succeeded
        console.log('📊 Now calculating statistics from all available data...');
        try {
            await loadRatingStatistics();
            console.log('✅ Statistics calculated successfully');
        } catch (error) {
            console.error('❌ Statistics calculation failed:', error);
            // Still show default stats even if calculation fails
            const defaultStats = {
                user_statistics: { received_count: 0, given_count: 0, average_received: 0.0, average_given: 0.0 },
                overall_statistics: { total_ratings: 0, average_rating: 0.0, rating_distribution: {"1": {count: 0, percentage: 0}, "2": {count: 0, percentage: 0}, "3": {count: 0, percentage: 0}, "4": {count: 0, percentage: 0}, "5": {count: 0, percentage: 0}} }
            };
            setTimeout(() => {
                updateStatisticsDisplay(defaultStats);
                updateRatingDistribution(defaultStats.overall_statistics.rating_distribution);
            }, 100);
        }

        // Set up periodic refresh
        setupPeriodicRefresh();

        console.log('✅ Ratings system initialized successfully');
        showRatingsToast('success', 'Ratings Loaded', 'Your ratings dashboard is now ready.');

    } catch (error) {
        console.error('❌ Failed to initialize ratings system:', error);
        console.error('❌ Error stack:', error.stack);
        showRatingsToast('error', 'Initialization Failed', 'Failed to load ratings system: ' + error.message);
    }
}

// ========== TAB MANAGEMENT ==========

function initializeRatingsTabs() {
    const tabButtons = document.querySelectorAll('.modern-tab-btn');
    const tabContents = document.querySelectorAll('.modern-tab-content');
    
    if (tabButtons.length === 0) {
        console.warn('Modern tab buttons not found');
        return;
    }
    
    tabButtons.forEach(button => {
        button.addEventListener('click', async () => {
            const targetTab = button.getAttribute('data-tab');
            
            // Update active states
            tabButtons.forEach(btn => btn.classList.remove('active'));
            button.classList.add('active');
            
            tabContents.forEach(content => {
                content.classList.remove('active');
                if (content.id === targetTab) {
                    content.classList.add('active');
                }
            });
            
            // Update state and load content
            ratingsState.currentTab = targetTab;
            await loadTabContent(targetTab);
        });
    });
}

async function loadTabContent(tabName) {
    try {
        ratingsState.isLoading = true;
        showLoadingState(true);
        
        switch (tabName) {
            case 'my-received':
                await loadReceivedRatings();
                break;
            case 'my-given':
                await loadGivenRatings();
                break;
            default:
                console.warn(`Unknown tab: ${tabName}`);
        }
    } catch (error) {
        console.error(`Error loading tab content for ${tabName}:`, error);
        showRatingsToast('error', 'Loading Error', `Failed to load ${tabName} content.`);
    } finally {
        ratingsState.isLoading = false;
        showLoadingState(false);
    }
}

// ========== STATISTICS LOADING ==========

async function loadRatingStatistics() {
    try {
        console.log('📊 ========== STARTING STATISTICS CALCULATION ==========');
        console.log('📊 User ID:', localStorage.getItem('user_id'));
        console.log('📊 Session Token:', localStorage.getItem('session_token') ? 'Present' : 'Missing');
        
        // Get received and given ratings data
        console.log('📊 Making API calls to received and given endpoints...');
        const [receivedResponse, givenResponse] = await Promise.all([
            makeRatingsAPICall(RATINGS_CONFIG.ENDPOINTS.GET_MY_RECEIVED + '?limit=1000').catch(err => {
                console.error('📊 ERROR in received ratings call:', err);
                return { ratings: [], count: 0, error: err.message };
            }),
            makeRatingsAPICall(RATINGS_CONFIG.ENDPOINTS.GET_MY_GIVEN + '?limit=1000').catch(err => {
                console.error('📊 ERROR in given ratings call:', err);
                return { ratings: [], count: 0, error: err.message };
            })
        ]);
        
        console.log('📊 ========== API RESPONSES ==========');
        console.log('📊 Received response structure:', Object.keys(receivedResponse));
        console.log('📊 Received data (full):', JSON.stringify(receivedResponse, null, 2));
        console.log('📊 Given response structure:', Object.keys(givenResponse));
        console.log('📊 Given data (full):', JSON.stringify(givenResponse, null, 2));
        
        // Check if we have statistics in the expected format
        console.log('📊 Has received statistics?', !!receivedResponse.statistics);
        console.log('📊 Has given statistics?', !!givenResponse.statistics);
        if (receivedResponse.statistics) {
            console.log('📊 Received statistics keys:', Object.keys(receivedResponse.statistics));
        }
        if (givenResponse.statistics) {
            console.log('📊 Given statistics keys:', Object.keys(givenResponse.statistics));
        }
        
        // Extract basic counts from responses
        const receivedCount = receivedResponse.count || 0;
        const givenCount = givenResponse.count || 0;
        
        console.log('📊 ========== EXTRACTED COUNTS ==========');
        console.log('📊 Received count from API:', receivedCount);
        console.log('📊 Given count from API:', givenCount);
        
        // Use backend-provided statistics for received ratings if available
        let averageReceived = 0.0;
        let ratingDistribution = {"1": {count: 0, percentage: 0}, "2": {count: 0, percentage: 0}, "3": {count: 0, percentage: 0}, "4": {count: 0, percentage: 0}, "5": {count: 0, percentage: 0}};
        
        if (receivedResponse.statistics) {
            console.log('📊 ========== USING BACKEND STATISTICS ==========');
            console.log('📊 Backend statistics:', receivedResponse.statistics);
            
            // Convert string to number if needed
            const backendAverage = receivedResponse.statistics.average_rating;
            averageReceived = typeof backendAverage === 'string' ? parseFloat(backendAverage) : backendAverage;
            
            console.log('📊 Backend average (raw):', backendAverage, typeof backendAverage);
            console.log('📊 Parsed average:', averageReceived);
            
            // Use backend rating distribution
            if (receivedResponse.statistics.rating_distribution) {
                const backendDist = receivedResponse.statistics.rating_distribution;
                console.log('📊 Backend distribution:', backendDist);
                
                Object.keys(backendDist).forEach(rating => {
                    const count = backendDist[rating];
                    const percentage = receivedCount > 0 ? Math.round((count / receivedCount) * 1000) / 10 : 0;
                    ratingDistribution[rating] = {
                        count: count,
                        percentage: percentage
                    };
                });
                
                console.log('📊 Processed distribution:', ratingDistribution);
            }
        } else {
            console.log('📊 ========== CALCULATING FRONTEND STATISTICS ==========');
            // Fallback to manual calculation if no backend statistics
            const receivedRatings = receivedResponse.ratings || [];
            
            if (receivedRatings.length > 0) {
                const ratingValues = receivedRatings.map(r => r.rating);
                console.log('📊 Rating values:', ratingValues);
                const receivedSum = ratingValues.reduce((sum, rating) => sum + rating, 0);
                averageReceived = Math.round((receivedSum / receivedRatings.length) * 100) / 100;
                
                // Calculate distribution manually
                const ratingCounts = { "1": 0, "2": 0, "3": 0, "4": 0, "5": 0 };
                receivedRatings.forEach(rating => {
                    const ratingValue = String(rating.rating);
                    if (ratingCounts.hasOwnProperty(ratingValue)) {
                        ratingCounts[ratingValue]++;
                    }
                });
                
                Object.keys(ratingCounts).forEach(rating => {
                    const count = ratingCounts[rating];
                    const percentage = receivedRatings.length > 0 ? Math.round((count / receivedRatings.length) * 1000) / 10 : 0;
                    ratingDistribution[rating] = {
                        count: count,
                        percentage: percentage
                    };
                });
            }
        }
        
        // Calculate given ratings average (no backend statistics for this endpoint)
        let averageGiven = 0.0;
        const givenRatings = givenResponse.ratings || [];
        if (givenRatings.length > 0) {
            const givenSum = givenRatings.reduce((sum, rating) => sum + rating.rating, 0);
            averageGiven = Math.round((givenSum / givenRatings.length) * 100) / 100;
        }
        
        console.log('📊 ========== FINAL CALCULATED VALUES ==========');
        console.log('📊 Final received count:', receivedCount);
        console.log('📊 Final given count:', givenCount);
        console.log('📊 Final average received:', averageReceived);
        console.log('📊 Final average given:', averageGiven);
        console.log('📊 Final distribution:', ratingDistribution);
        
        // Build statistics object
        const stats = {
            user_statistics: {
                received_count: receivedCount,
                given_count: givenCount,
                average_received: averageReceived,
                average_given: averageGiven
            },
            overall_statistics: {
                total_ratings: receivedCount,
                average_rating: averageReceived,
                rating_distribution: ratingDistribution
            },
            recent_activity: {
                last_30_days: receivedCount,
                trend: "stable"
            }
        };
        
        console.log('📊 ========== FINAL STATISTICS OBJECT ==========');
        console.log('📊 Complete stats object:', JSON.stringify(stats, null, 2));
        
        ratingsState.statistics = stats;
        
        console.log('📊 ========== UPDATING UI DISPLAY ==========');
        
        // Add a small delay to ensure DOM elements are fully loaded
        setTimeout(() => {
            updateStatisticsDisplay(stats);
            updateRatingDistribution(stats.overall_statistics.rating_distribution);
        }, 100);
        
        console.log('✅ Statistics calculated and displayed successfully');
        console.log('📊 ========== STATISTICS CALCULATION COMPLETE ==========');
        
    } catch (error) {
        console.error('❌ Error calculating statistics:', error);
        console.error('❌ Error details:', {
            message: error.message,
            stack: error.stack
        });
        showRatingsToast('error', 'Statistics Error', 'Failed to calculate rating statistics: ' + error.message);
        
        // Set default values when calculation fails
        const defaultStats = {
            user_statistics: {
                received_count: 0,
                given_count: 0,
                average_received: 0.0,
                average_given: 0.0
            },
            overall_statistics: {
                total_ratings: 0,
                average_rating: 0.0,
                rating_distribution: {
                    "1": { count: 0, percentage: 0 },
                    "2": { count: 0, percentage: 0 },
                    "3": { count: 0, percentage: 0 },
                    "4": { count: 0, percentage: 0 },
                    "5": { count: 0, percentage: 0 }
                }
            }
        };
        
        updateStatisticsDisplay(defaultStats);
        updateRatingDistribution(defaultStats.overall_statistics.rating_distribution);
    }
}

function updateStatisticsDisplay(stats) {
    console.log('🎨 Updating statistics display with:', stats);
    console.log('🎨 Statistics structure:', JSON.stringify(stats, null, 2));
    
    // Debug: Check if stats has the expected structure
    if (!stats || !stats.user_statistics) {
        console.error('❌ Invalid stats structure:', stats);
        return;
    }
    
    console.log('🎨 User statistics:', stats.user_statistics);
    
    // Update hero stats
    const totalReviewsEl = document.getElementById('total-reviews');
    const avgRatingEl = document.getElementById('avg-rating');
    
    console.log('🎨 Found elements:', {
        totalReviewsEl: !!totalReviewsEl,
        avgRatingEl: !!avgRatingEl
    });
    
    // If elements aren't found, wait a bit more and retry
    if (!totalReviewsEl || !avgRatingEl) {
        console.warn('⚠️ DOM elements not ready, retrying in 500ms...');
        setTimeout(() => updateStatisticsDisplay(stats), 500);
        return;
    }
    
    if (totalReviewsEl) {
        totalReviewsEl.textContent = stats.user_statistics.received_count || 0;
        console.log('📊 Updated total-reviews:', totalReviewsEl.textContent);
    }
    
    if (avgRatingEl) {
        avgRatingEl.textContent = stats.user_statistics.average_received || '0.0';
        console.log('📊 Updated avg-rating:', avgRatingEl.textContent);
    }
    
    // Update tab badges
    const receivedCountEl = document.getElementById('received-count');
    const givenCountEl = document.getElementById('given-count');
    
    if (receivedCountEl) {
        receivedCountEl.textContent = stats.user_statistics.received_count || 0;
        console.log('📊 Updated received-count:', receivedCountEl.textContent);
    }
    
    if (givenCountEl) {
        givenCountEl.textContent = stats.user_statistics.given_count || 0;
        console.log('📊 Updated given-count:', givenCountEl.textContent);
    }
    
    // Update overall rating display
    const ratingNumberEl = document.querySelector('.rating-number');
    const starsVisualEl = document.querySelector('.stars-visual');
    const totalReviewsTextEl = document.querySelector('.total-reviews');
    
    if (ratingNumberEl) {
        ratingNumberEl.textContent = stats.user_statistics.average_received || '0.0';
        console.log('📊 Updated rating-number:', ratingNumberEl.textContent);
    }
    
    if (starsVisualEl) {
        updateStarsDisplay(starsVisualEl, stats.user_statistics.average_received || 0);
        console.log('📊 Updated stars display for rating:', stats.user_statistics.average_received);
    }
    
    if (totalReviewsTextEl) {
        const count = stats.user_statistics.received_count || 0;
        totalReviewsTextEl.textContent = `${count} review${count !== 1 ? 's' : ''}`;
        console.log('📊 Updated total-reviews text:', totalReviewsTextEl.textContent);
    }
    
    // Update additional statistics if elements exist
    const totalGivenEl = document.getElementById('total-given');
    if (totalGivenEl) {
        totalGivenEl.textContent = stats.user_statistics.given_count || 0;
        console.log('📊 Updated total-given:', totalGivenEl.textContent);
    }
}

function updateStarsDisplay(container, rating) {
    const stars = container.querySelectorAll('.star');
    const filledStars = Math.floor(rating);
    
    stars.forEach((star, index) => {
        if (index < filledStars) {
            star.classList.add('filled');
        } else {
            star.classList.remove('filled');
        }
    });
}

function updateRatingDistribution(distribution) {
    console.log('📊 Updating rating distribution:', distribution);
    
    Object.keys(distribution).forEach(rating => {
        const data = distribution[rating];
        const progressFill = document.querySelector(`[data-rating="${rating}"]`);
        const countEl = progressFill ? progressFill.parentElement.parentElement.querySelector('.count') : null;
        
        if (progressFill) {
            progressFill.style.width = `${data.percentage}%`;
            console.log(`📊 Updated ${rating}-star progress: ${data.percentage}%`);
        } else {
            console.warn(`📊 Progress bar not found for rating ${rating}`);
        }
        
        if (countEl) {
            countEl.textContent = data.count;
            console.log(`📊 Updated ${rating}-star count: ${data.count}`);
        } else {
            console.warn(`📊 Count element not found for rating ${rating}`);
        }
    });
}

// ========== RATINGS LOADING ==========

async function loadReceivedRatings() {
    try {
        console.log('📥 Loading received ratings...');
        console.log('📥 User ID:', localStorage.getItem('user_id'));
        console.log('📥 API endpoint:', RATINGS_CONFIG.ENDPOINTS.GET_MY_RECEIVED);
        
        const response = await makeRatingsAPICall(RATINGS_CONFIG.ENDPOINTS.GET_MY_RECEIVED + 
            `?limit=${RATINGS_CONFIG.PAGINATION.DEFAULT_LIMIT}`);
        
        console.log('📥 Raw received ratings response:', response);
        
        ratingsState.loadedRatings.received = response.ratings || [];
        
        displayRatings(response.ratings, 'received-reviews-list');
        updatePagination('received', response);
        
        console.log(`✅ Loaded ${response.ratings ? response.ratings.length : 0} received ratings`);
        
    } catch (error) {
        console.error('❌ Error loading received ratings:', error);
        console.error('❌ Error details:', {
            message: error.message,
            stack: error.stack
        });
        showRatingsToast('error', 'Loading Error', 'Failed to load received ratings: ' + error.message);
        displayEmptyState('received-reviews-list', 'No ratings received yet');
    }
}

async function loadGivenRatings() {
    try {
        console.log('📤 Loading given ratings...');
        console.log('📤 User ID:', localStorage.getItem('user_id'));
        console.log('📤 API endpoint:', RATINGS_CONFIG.ENDPOINTS.GET_MY_GIVEN);
        
        const response = await makeRatingsAPICall(RATINGS_CONFIG.ENDPOINTS.GET_MY_GIVEN + 
            `?limit=${RATINGS_CONFIG.PAGINATION.DEFAULT_LIMIT}`);
        
        console.log('📤 Raw given ratings response:', response);
        
        ratingsState.loadedRatings.given = response.ratings || [];
        
        displayRatings(response.ratings, 'given-reviews-list');
        updatePagination('given', response);
        
        console.log(`✅ Loaded ${response.ratings ? response.ratings.length : 0} given ratings`);
        
    } catch (error) {
        console.error('❌ Error loading given ratings:', error);
        console.error('❌ Error details:', {
            message: error.message,
            stack: error.stack
        });
        showRatingsToast('error', 'Loading Error', 'Failed to load given ratings: ' + error.message);
        displayEmptyState('given-reviews-list', 'No ratings given yet');
    }
}

// ========== RATINGS DISPLAY ==========

function displayRatings(ratings, containerId) {
    const container = document.getElementById(containerId);
    if (!container) {
        console.error(`Container ${containerId} not found`);
        return;
    }

    // Clear loading states
    const loadingState = container.querySelector('.elegant-loading-state');
    if (loadingState) {
        loadingState.style.display = 'none';
    }

    // Clear existing content except loading state
    const existingCards = container.querySelectorAll('.modern-review-card');
    existingCards.forEach(card => card.remove());

    if (!ratings || ratings.length === 0) {
        displayEmptyState(containerId, 'No ratings found');
        return;
    }

    ratings.forEach(rating => {
        const ratingCard = createRatingCard(rating);
        container.appendChild(ratingCard);
    });
}

function createRatingCard(rating) {
    const card = document.createElement('div');
    card.className = 'modern-review-card animate-in';
    card.setAttribute('data-rating', rating.rating);
    card.setAttribute('data-date', rating.timestamp);

    const { stars } = formatRating(rating.rating);
    const formattedDate = formatDate(rating.timestamp);

    card.innerHTML = `
        <div class="review-header">
            <div class="review-user-info">
                <div class="modern-user-avatar">
                    ${rating.to_user_name ? rating.to_user_name.charAt(0).toUpperCase() : 'U'}
                </div>
                <div class="user-details">
                    <h4>${rating.to_user_name || 'Unknown User'}</h4>
                    <span class="task-title">${rating.task_title || 'Task'}</span>
                </div>
            </div>
            <div class="review-meta">
                <div class="modern-review-rating">
                    ${createStarsHTML(rating.rating)}
                </div>
                <div class="review-date">${formattedDate}</div>
            </div>
        </div>
        <div class="modern-review-comment">
            ${rating.comment || 'No comment provided.'}
        </div>
        <div class="review-actions">
            <button class="modern-flag-btn" onclick="showFlagModal('${rating.rating_id}')">
                Report
            </button>
        </div>
    `;

    return card;
}

function createStarsHTML(rating) {
    let starsHTML = '';
    for (let i = 1; i <= 5; i++) {
        const className = i <= rating ? 'star' : 'star empty';
        starsHTML += `<span class="${className}">★</span>`;
    }
    return starsHTML;
}

function displayEmptyState(containerId, message) {
    const container = document.getElementById(containerId);
    if (!container) return;

    // Remove existing content
    container.innerHTML = `
        <div class="modern-empty-state">
            <div class="empty-icon">📭</div>
            <h3>No Ratings Found</h3>
            <p>${message}</p>
        </div>
    `;
}

// ========== SEARCH AND FILTERING ==========

function initializeSearchAndFilters() {
    const searchInput = document.getElementById('rating-search');
    const ratingFilter = document.getElementById('rating-filter');
    const sortFilter = document.getElementById('sort-filter');

    if (searchInput) {
        let searchTimeout;
        searchInput.addEventListener('input', function() {
            clearTimeout(searchTimeout);
            searchTimeout = setTimeout(() => {
                ratingsState.currentFilters.search = this.value;
                applyFiltersAndSearch();
            }, 300);
        });
    }

    if (ratingFilter) {
        ratingFilter.addEventListener('change', function() {
            ratingsState.currentFilters.rating = this.value;
            applyFiltersAndSearch();
        });
    }

    if (sortFilter) {
        sortFilter.addEventListener('change', function() {
            ratingsState.currentFilters.sort = this.value;
            applyFiltersAndSearch();
        });
    }
}

async function applyFiltersAndSearch() {
    if (ratingsState.isLoading) return;

    try {
        ratingsState.isLoading = true;
        showLoadingState(true);

        const params = new URLSearchParams({
            limit: RATINGS_CONFIG.PAGINATION.DEFAULT_LIMIT.toString(),
            sort_by: ratingsState.currentFilters.sort
        });

        if (ratingsState.currentFilters.search) {
            params.append('search', ratingsState.currentFilters.search);
        }

        if (ratingsState.currentFilters.rating !== 'all') {
            params.append('rating_filter', ratingsState.currentFilters.rating);
        }

        const endpoint = ratingsState.currentTab === 'my-received' 
            ? RATINGS_CONFIG.ENDPOINTS.GET_MY_RECEIVED 
            : RATINGS_CONFIG.ENDPOINTS.GET_MY_GIVEN;

        const response = await makeRatingsAPICall(`${endpoint}?${params.toString()}`);
        
        const containerId = ratingsState.currentTab === 'my-received' 
            ? 'received-reviews-list' 
            : 'given-reviews-list';

        displayRatings(response.ratings, containerId);
        updatePagination(ratingsState.currentTab.replace('my-', ''), response);

    } catch (error) {
        console.error('Error applying filters:', error);
        showRatingsToast('error', 'Filter Error', 'Failed to apply filters.');
    } finally {
        ratingsState.isLoading = false;
        showLoadingState(false);
    }
}

// ========== VIEW TOGGLE ==========

function initializeViewToggle() {
    const viewBtns = document.querySelectorAll('.view-btn');
    const reviewsList = document.querySelector('.modern-reviews-list');
    
    if (viewBtns.length === 0) return;

    viewBtns.forEach(btn => {
        btn.addEventListener('click', () => {
            viewBtns.forEach(b => b.classList.remove('active'));
            btn.classList.add('active');
            
            const viewType = btn.dataset.view;
            if (reviewsList) {
                reviewsList.className = `modern-reviews-list view-${viewType}`;
            }
        });
    });
}

// ========== PAGINATION ==========

function updatePagination(type, response) {
    const paginationId = `${type}-pagination`;
    const loadMoreId = `${type}-load-more`;
    
    const paginationContainer = document.getElementById(paginationId);
    const loadMoreBtn = document.getElementById(loadMoreId);
    
    if (loadMoreBtn) {
        if (response.has_more) {
            loadMoreBtn.style.display = 'block';
            loadMoreBtn.onclick = () => loadMoreRatings(type, response.next_page_token);
        } else {
            loadMoreBtn.style.display = 'none';
        }
    }
}

async function loadMoreRatings(type, pageToken) {
    try {
        ratingsState.isLoading = true;
        
        const endpoint = type === 'received' 
            ? RATINGS_CONFIG.ENDPOINTS.GET_MY_RECEIVED 
            : RATINGS_CONFIG.ENDPOINTS.GET_MY_GIVEN;
            
        const params = new URLSearchParams({
            limit: RATINGS_CONFIG.PAGINATION.DEFAULT_LIMIT.toString(),
            page_token: pageToken
        });

        const response = await makeRatingsAPICall(`${endpoint}?${params.toString()}`);
        
        // Append new ratings to existing ones
        const containerId = `${type}-reviews-list`;
        const container = document.getElementById(containerId);
        
        if (container && response.ratings) {
            response.ratings.forEach(rating => {
                const ratingCard = createRatingCard(rating);
                container.appendChild(ratingCard);
            });
        }
        
        updatePagination(type, response);
        
    } catch (error) {
        console.error('Error loading more ratings:', error);
        showRatingsToast('error', 'Loading Error', 'Failed to load more ratings.');
    } finally {
        ratingsState.isLoading = false;
    }
}

// ========== MODAL HANDLERS ==========

function initializeModalHandlers() {
    // Flag modal handlers
    const flagForm = document.getElementById('flag-form');
    if (flagForm) {
        flagForm.addEventListener('submit', handleFlagSubmit);
    }

    // Character counter for flag form
    const flagTextarea = document.getElementById('flag-reason');
    const flagCounter = document.getElementById('flag-count');
    
    if (flagTextarea && flagCounter) {
        flagTextarea.addEventListener('input', function() {
            flagCounter.textContent = this.value.length;
        });
    }

    // Close modal handlers
    document.querySelectorAll('.modern-close-btn, .close-modal').forEach(btn => {
        btn.addEventListener('click', hideAllModals);
    });

    // Close modal on overlay click
    document.querySelectorAll('.modern-modal-overlay').forEach(overlay => {
        overlay.addEventListener('click', function(e) {
            if (e.target === overlay) {
                hideAllModals();
            }
        });
    });
}

function showFlagModal(ratingId) {
    window.currentFlagRatingId = ratingId;
    const modal = document.getElementById('flag-modal');
    if (modal) {
        modal.classList.add('show');
        document.body.style.overflow = 'hidden';
    }
}

function hideAllModals() {
    document.querySelectorAll('.modern-modal-overlay').forEach(modal => {
        modal.classList.remove('show');
    });
    document.body.style.overflow = '';
}

async function handleFlagSubmit(event) {
    event.preventDefault();
    
    const ratingId = window.currentFlagRatingId;
    const reason = document.getElementById('flag-reason').value.trim();
    
    if (!ratingId || !reason) {
        showRatingsToast('error', 'Validation Error', 'Please provide a reason for flagging.');
        return;
    }

    try {
        const endpoint = RATINGS_CONFIG.ENDPOINTS.FLAG_RATING.replace('{id}', ratingId);
        const params = new URLSearchParams({ flag_reason: reason });
        
        await makeRatingsAPICall(`${endpoint}?${params.toString()}`, {
            method: 'POST'
        });

        showRatingsToast('success', 'Report Submitted', 'The rating has been flagged for review.');
        hideAllModals();
        
        // Clear form
        document.getElementById('flag-reason').value = '';
        document.getElementById('flag-count').textContent = '0';
        
    } catch (error) {
        console.error('Error flagging rating:', error);
        showRatingsToast('error', 'Flag Error', 'Failed to flag rating. Please try again.');
    }
}

// ========== EXPORT FUNCTIONALITY ==========

async function exportRatings(format = 'csv', filterType = 'received') {
    try {
        showRatingsToast('info', 'Exporting', 'Preparing your ratings export...');
        
        const params = new URLSearchParams({
            format: format,
            filter_type: filterType
        });

        const response = await makeRatingsAPICall(
            `${RATINGS_CONFIG.ENDPOINTS.EXPORT_RATINGS}?${params.toString()}`
        );

        if (format === 'csv') {
            downloadCSV(response.data, `ratings-${filterType}-export.csv`);
        } else {
            downloadJSON(response.data, `ratings-${filterType}-export.json`);
        }

        showRatingsToast('success', 'Export Complete', 
            `Successfully exported ${response.count} ratings as ${format.toUpperCase()}.`);

    } catch (error) {
        console.error('Error exporting ratings:', error);
        showRatingsToast('error', 'Export Error', 'Failed to export ratings.');
    }
}

function downloadCSV(data, filename) {
    if (!data || data.length === 0) {
        showRatingsToast('warning', 'No Data', 'No data available to export.');
        return;
    }

    const headers = Object.keys(data[0]);
    const csvContent = [
        headers.join(','),
        ...data.map(row => headers.map(header => 
            `"${String(row[header] || '').replace(/"/g, '""')}"`
        ).join(','))
    ].join('\n');

    const blob = new Blob([csvContent], { type: 'text/csv' });
    downloadBlob(blob, filename);
}

function downloadJSON(data, filename) {
    const jsonContent = JSON.stringify(data, null, 2);
    const blob = new Blob([jsonContent], { type: 'application/json' });
    downloadBlob(blob, filename);
}

function downloadBlob(blob, filename) {
    const url = window.URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    window.URL.revokeObjectURL(url);
    document.body.removeChild(a);
}

// ========== UTILITY FUNCTIONS ==========

function showLoadingState(show) {
    const loadingStates = document.querySelectorAll('.elegant-loading-state');
    loadingStates.forEach(state => {
        state.style.display = show ? 'flex' : 'none';
    });
}

function setupPeriodicRefresh() {
    // Refresh statistics every 5 minutes
    setInterval(async () => {
        try {
            await loadRatingStatistics();
        } catch (error) {
            console.warn('Periodic refresh failed:', error);
        }
    }, 5 * 60 * 1000);
}

// ========== GLOBAL FUNCTIONS ==========

// ========== DEBUGGING FUNCTIONS ==========

async function testRatingsAPI() {
    console.log('🧪 ========== TESTING RATINGS API ==========');
    console.log('🧪 User ID:', localStorage.getItem('user_id'));
    console.log('🧪 Session Token:', localStorage.getItem('session_token') ? 'Present' : 'Missing');
    console.log('🧪 API Base:', RATINGS_CONFIG.API_BASE);
    
    try {
        console.log('🧪 Testing /ratings/my/received endpoint...');
        const receivedTest = await makeRatingsAPICall('/ratings/my/received?limit=10');
        console.log('🧪 Received test result:', receivedTest);
        
        console.log('🧪 Testing /ratings/my/given endpoint...');
        const givenTest = await makeRatingsAPICall('/ratings/my/given?limit=10');
        console.log('🧪 Given test result:', givenTest);
        
        console.log('🧪 ========== API TEST COMPLETE ==========');
        
        return { received: receivedTest, given: givenTest };
    } catch (error) {
        console.error('🧪 API Test failed:', error);
        return { error: error.message };
    }
}

// Test function to manually update statistics (for debugging)
window.testUpdateStatistics = function() {
    console.log('🧪 Testing manual statistics update...');
    const testStats = {
        user_statistics: {
            received_count: 5,
            given_count: 3,
            average_received: 4.2,
            average_given: 4.0
        },
        overall_statistics: {
            total_ratings: 5,
            average_rating: 4.2,
            rating_distribution: {"5": {count: 3, percentage: 60}, "4": {count: 2, percentage: 40}, "3": {count: 0, percentage: 0}, "2": {count: 0, percentage: 0}, "1": {count: 0, percentage: 0}}
        }
    };
    updateStatisticsDisplay(testStats);
    updateRatingDistribution(testStats.overall_statistics.rating_distribution);
    console.log('🧪 Manual test completed - check if numbers updated');
};

// Make functions available globally
window.initializeRatingsSystem = initializeRatingsSystem;
window.loadReceivedRatings = loadReceivedRatings;
window.loadGivenRatings = loadGivenRatings;
window.loadRatingStatistics = loadRatingStatistics;
window.updateStatisticsDisplay = updateStatisticsDisplay;
window.showFlagModal = showFlagModal;
window.hideAllModals = hideAllModals;
window.exportRatings = exportRatings;
window.ratingsState = ratingsState;
window.RATINGS_CONFIG = RATINGS_CONFIG;
window.testRatingsAPI = testRatingsAPI;

// ========== MANUAL INITIALIZATION ONLY ==========

// Make the main function available for manual initialization
window.loadRatingsPageSafe = initializeRatingsSystem;
window.initializeRatingsPage = initializeRatingsSystem;

console.log('📦 Complete ratings system loaded and ready');