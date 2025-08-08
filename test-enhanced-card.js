// Test the createEnhancedTaskCard function
const mockTask = {
  task_id: "test123",
  title: "Test Python Programming Task",
  description: "Need help with Python data structures and algorithms for a school project. Looking for someone experienced with binary trees and graph traversal.",
  tags: ["Python", "Programming", "Data Structures", "Algorithms", "Help"],
  location: "Online/Manila",
  time: new Date(Date.now() + 5 * 24 * 60 * 60 * 1000).toISOString(), // 5 days from now
  posted_by: "user123",
  created_at: new Date(Date.now() - 2 * 60 * 60 * 1000).toISOString(), // 2 hours ago
  posterDetails: {
    fullName: "Juan dela Cruz",
    email: "juan@iskolarngbayan.pup.edu.ph"
  },
  view_count: 24
};

// Mock functions that would normally exist
function highlightSearchTerms(text, query) {
  return text; // No highlighting for test
}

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
  } else {
    const days = Math.floor(diffInSeconds / 86400);
    return `${days} day${days > 1 ? 's' : ''} ago`;
  }
}

// Mock search state
const currentSearchQuery = '';

// Test the function
function createEnhancedTaskCard(task, isSearchResult = false, index = 0) {
  const searchClass = isSearchResult ? 'search-result' : '';
  const highlightTitle = isSearchResult ? highlightSearchTerms(task.title, currentSearchQuery) : task.title;
  const highlightDescription = isSearchResult ? highlightSearchTerms(task.description, currentSearchQuery) : task.description;
  
  // Truncate description intelligently (respect word boundaries)
  const maxDescLength = 180;
  let displayDescription = highlightDescription;
  if (task.description && task.description.length > maxDescLength) {
    const truncated = highlightDescription.substring(0, maxDescLength);
    const lastSpace = truncated.lastIndexOf(' ');
    displayDescription = (lastSpace > maxDescLength * 0.8 ? truncated.substring(0, lastSpace) : truncated) + '...';
  }
  
  // Enhanced tags with highlighting and smart truncation
  const maxTags = 5;
  const tagsHTML = task.tags.slice(0, maxTags).map(tag => 
    `<span class="task-tag">${isSearchResult ? highlightSearchTerms(tag, currentSearchQuery) : tag}</span>`
  ).join('');
  
  // Show "+X more" if there are more tags
  const extraTagsCount = task.tags.length - maxTags;
  const extraTagsHTML = extraTagsCount > 0 ? `<span class="extra-tags">+${extraTagsCount} more</span>` : '';
  
  // Enhanced time formatting with urgency indication
  let timeDisplay = 'No deadline';
  let timeClass = 'time-flexible';
  
  if (task.time) {
    const taskDate = new Date(task.time);
    const now = new Date();
    const daysUntil = Math.ceil((taskDate - now) / (1000 * 60 * 60 * 24));
    
    timeDisplay = taskDate.toLocaleDateString('en-US', { 
      month: 'short', 
      day: 'numeric',
      year: taskDate.getFullYear() !== now.getFullYear() ? 'numeric' : undefined 
    });
    
    // Add urgency classes
    if (daysUntil < 0) {
      timeClass = 'time-overdue';
      timeDisplay += ' (Overdue)';
    } else if (daysUntil <= 1) {
      timeClass = 'time-urgent';
      timeDisplay += ' (Due Soon)';
    } else if (daysUntil <= 7) {
      timeClass = 'time-soon';
      timeDisplay += ' (This Week)';
    }
  }
  
  // Enhanced location display
  const locationDisplay = task.location ? 
    (isSearchResult ? highlightSearchTerms(task.location, currentSearchQuery) : task.location) : 
    'Location flexible';
  
  // Priority color system based on task characteristics
  let priorityClass = 'priority-normal';
  let priorityLabel = 'Normal';
  
  // Determine priority based on deadline urgency and tags
  if (task.time) {
    const daysUntil = Math.ceil((new Date(task.time) - new Date()) / (1000 * 60 * 60 * 24));
    const hasUrgentTags = task.tags.some(tag => 
      ['urgent', 'asap', 'emergency', 'critical', 'important'].includes(tag.toLowerCase())
    );
    
    if (daysUntil < 0 || hasUrgentTags) {
      priorityClass = 'priority-high';
      priorityLabel = 'High Priority';
    } else if (daysUntil <= 3) {
      priorityClass = 'priority-medium';
      priorityLabel = 'Medium Priority';
    }
  }
  
  // Animation delay for staggered entrance
  const animationDelay = Math.min(index * 80, 600);
  
  // Generate view count (mock data for demonstration)
  const viewCount = task.view_count || Math.floor(Math.random() * 50) + 1;
  
  // Generate post time (relative time)
  const postTime = task.created_at ? 
    getRelativeTime(new Date(task.created_at)) : 
    getRelativeTime(new Date(Date.now() - Math.floor(Math.random() * 86400000 * 7))); // Random time within last week
  
  return `
    <div class="task-card enhanced-card ${searchClass} ${priorityClass}" style="animation-delay: ${animationDelay}ms;">
      <!-- Priority Color Bar - Left Edge -->
      <div class="task-priority-bar"></div>
      
      <!-- Main Card Content -->
      <div class="task-card-body">
        <!-- Left Content Section -->
        <div class="task-main-content">
          <!-- Header with Title and Status -->
          <div class="task-header-enhanced">
            <div class="title-and-status">
              <h3 class="task-title-enhanced">${highlightTitle}</h3>
              <div class="task-status-row">
                <span class="status-badge-enhanced available">Available</span>
                ${isSearchResult && task._relevance_score ? 
                  `<span class="relevance-badge-enhanced">${Math.round(task._relevance_score * 100)}% match</span>` : ''
                }
              </div>
            </div>
          </div>
          
          <!-- Description -->
          <div class="task-description-enhanced">
            <p>${displayDescription}</p>
          </div>
          
          <!-- Tags Section -->
          <div class="task-tags-enhanced">
            <div class="tags-container">
              ${tagsHTML}
              ${extraTagsHTML}
            </div>
          </div>
          
          <!-- Enhanced Meta Information Grid -->
          <div class="task-meta-enhanced">
            <div class="meta-row-1">
              <div class="meta-item-enhanced location">
                <span class="meta-icon">📍</span>
                <span class="meta-label">Location:</span>
                <span class="meta-value">${locationDisplay}</span>
              </div>
              <div class="meta-item-enhanced deadline ${timeClass}">
                <span class="meta-icon">⏰</span>
                <span class="meta-label">Deadline:</span>
                <span class="meta-value">${timeDisplay}</span>
              </div>
            </div>
            <div class="meta-row-2">
              <div class="meta-item-enhanced poster">
                <span class="meta-icon">👤</span>
                <span class="meta-label">Posted by:</span>
                <span class="meta-value">${task.posterDetails.fullName}</span>
              </div>
              <div class="meta-item-enhanced view-count">
                <span class="meta-icon">👁️</span>
                <span class="meta-label">Views:</span>
                <span class="meta-value">${viewCount}</span>
              </div>
            </div>
            <div class="meta-row-3">
              <div class="meta-item-enhanced post-time">
                <span class="meta-icon">🕒</span>
                <span class="meta-label">Posted:</span>
                <span class="meta-value">${postTime}</span>
              </div>
            </div>
          </div>
        </div>
        
        <!-- Right Action Buttons -->
        <div class="task-actions-right">
          <button class="btn-primary-enhanced view-details-btn" 
                  data-task='${JSON.stringify(task)}' 
                  data-poster-name='${task.posterDetails.fullName}'
                  data-poster-email='${task.posterDetails.email}'>
            View Details
          </button>
          <button class="btn-secondary-enhanced report-btn" 
                  data-task-id='${task.task_id}' 
                  data-user-id='${task.posted_by}'>
            Report
          </button>
        </div>
      </div>
    </div>
  `;
}

// Test the function
console.log("Testing createEnhancedTaskCard function...");
const result = createEnhancedTaskCard(mockTask, false, 0);

// Check if all required elements are present
const requiredElements = [
  'Location:',
  'Deadline:',
  'Posted by:',
  'Views:',
  'Posted:',
  'task-priority-bar',
  'Juan dela Cruz',
  'Online/Manila',
  '24' // view count
];

let allPresent = true;
const missingElements = [];

requiredElements.forEach(element => {
  if (!result.includes(element)) {
    allPresent = false;
    missingElements.push(element);
  }
});

if (allPresent) {
  console.log("✅ SUCCESS: All required elements are present in the task card!");
  console.log("✅ Location: ✓");
  console.log("✅ Deadline: ✓");
  console.log("✅ Posted by: ✓");
  console.log("✅ View count: ✓");
  console.log("✅ Post time: ✓");
  console.log("✅ Priority bar (left edge): ✓");
  console.log("✅ No priority name displayed: ✓");
} else {
  console.log("❌ FAILURE: Missing elements:", missingElements);
}

// Check for priority name (should NOT be present)
if (result.includes('Normal Priority') || result.includes('High Priority') || result.includes('Medium Priority')) {
  console.log("❌ FAILURE: Priority name is being displayed when it should be hidden!");
} else {
  console.log("✅ SUCCESS: Priority name correctly hidden!");
}

console.log("\n📋 Generated task card HTML preview:");
console.log("=" * 80);
console.log(result.substring(0, 500) + "...");