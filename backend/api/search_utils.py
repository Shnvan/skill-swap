"""
Search utility functions for task search functionality
Implements text processing, fuzzy matching, and search optimization
"""

import re
import uuid
import time
from typing import List, Dict, Any, Optional, Tuple, Set
from datetime import datetime, timedelta
from collections import defaultdict, Counter
import logging
from difflib import SequenceMatcher

logger = logging.getLogger(__name__)

# Common stop words to filter out from search
STOP_WORDS = {
    'a', 'an', 'and', 'are', 'as', 'at', 'be', 'by', 'for', 'from', 'has', 'he', 'in', 
    'is', 'it', 'its', 'of', 'on', 'that', 'the', 'to', 'was', 'will', 'with', 'would',
    'i', 'me', 'my', 'we', 'our', 'you', 'your', 'they', 'them', 'their', 'this', 'that'
}

# Common search term synonyms for better matching
SEARCH_SYNONYMS = {
    'help': ['assist', 'support', 'aid'],
    'fix': ['repair', 'solve', 'resolve'],
    'clean': ['tidy', 'organize', 'neat'],
    'move': ['transport', 'relocate', 'shift'],
    'teach': ['tutor', 'instruct', 'educate'],
    'design': ['create', 'build', 'make'],
    'write': ['compose', 'draft', 'author'],
    'cook': ['prepare', 'make', 'chef'],
}

class SearchTextProcessor:
    """Handles text processing for search functionality"""
    
    @staticmethod
    def normalize_text(text: str) -> str:
        """Normalize text for consistent searching"""
        if not text:
            return ""
        
        # Convert to lowercase and remove extra whitespace
        normalized = re.sub(r'\s+', ' ', text.lower().strip())
        
        # Remove special characters but keep alphanumeric and spaces
        normalized = re.sub(r'[^\w\s]', ' ', normalized)
        
        # Remove extra spaces again
        normalized = re.sub(r'\s+', ' ', normalized).strip()
        
        return normalized
    
    @staticmethod
    def extract_keywords(text: str, min_length: int = 2) -> List[str]:
        """Extract meaningful keywords from text"""
        normalized = SearchTextProcessor.normalize_text(text)
        words = normalized.split()
        
        # Filter out stop words and short words
        keywords = [
            word for word in words 
            if len(word) >= min_length and word not in STOP_WORDS
        ]
        
        return list(set(keywords))  # Remove duplicates
    
    @staticmethod
    def expand_query_with_synonyms(query: str) -> List[str]:
        """Expand search query with synonyms"""
        keywords = SearchTextProcessor.extract_keywords(query)
        expanded_terms = set(keywords)
        
        for keyword in keywords:
            if keyword in SEARCH_SYNONYMS:
                expanded_terms.update(SEARCH_SYNONYMS[keyword])
        
        return list(expanded_terms)
    
    @staticmethod
    def calculate_text_similarity(text1: str, text2: str) -> float:
        """Calculate similarity between two texts (0.0 to 1.0)"""
        if not text1 or not text2:
            return 0.0
        
        norm1 = SearchTextProcessor.normalize_text(text1)
        norm2 = SearchTextProcessor.normalize_text(text2)
        
        return SequenceMatcher(None, norm1, norm2).ratio()

class TaskSearchEngine:
    """Core search engine for tasks"""
    
    def __init__(self):
        self.search_analytics = []
    
    def calculate_relevance_score(
        self, 
        task: Dict[str, Any], 
        query_terms: List[str], 
        original_query: str
    ) -> float:
        """Calculate relevance score for a task against search terms"""
        if not query_terms:
            return 1.0  # No query means all tasks are equally relevant
        
        score = 0.0
        
        # Title matching (highest weight)
        title_text = SearchTextProcessor.normalize_text(task.get('title', ''))
        title_keywords = SearchTextProcessor.extract_keywords(title_text)
        
        for term in query_terms:
            # Exact match in title
            if term in title_text:
                score += 10.0
            # Keyword match in title
            elif any(term in keyword for keyword in title_keywords):
                score += 7.0
            # Fuzzy match in title
            elif any(SearchTextProcessor.calculate_text_similarity(term, keyword) > 0.8 for keyword in title_keywords):
                score += 5.0
        
        # Description matching (medium weight)
        description_text = SearchTextProcessor.normalize_text(task.get('description', ''))
        description_keywords = SearchTextProcessor.extract_keywords(description_text)
        
        for term in query_terms:
            # Exact match in description
            if term in description_text:
                score += 3.0
            # Keyword match in description
            elif any(term in keyword for keyword in description_keywords):
                score += 2.0
        
        # Tags matching (high weight for exact matches)
        tags = [SearchTextProcessor.normalize_text(tag) for tag in task.get('tags', [])]
        
        for term in query_terms:
            for tag in tags:
                if term == tag:
                    score += 8.0  # Exact tag match
                elif term in tag:
                    score += 5.0  # Partial tag match
                elif SearchTextProcessor.calculate_text_similarity(term, tag) > 0.8:
                    score += 3.0  # Fuzzy tag match
        
        # Location matching (if query contains location terms)
        if task.get('location'):
            location_text = SearchTextProcessor.normalize_text(task['location'])
            for term in query_terms:
                if term in location_text:
                    score += 2.0
        
        # Boost score for newer tasks (recency factor)
        try:
            task_date = datetime.fromisoformat(task.get('timestamp', ''))
            days_old = (datetime.utcnow() - task_date).days
            recency_boost = max(0, 1.0 - (days_old / 30))  # Boost decreases over 30 days
            score += recency_boost
        except:
            pass  # If timestamp parsing fails, skip recency boost
        
        return score
    
    def apply_filters(self, tasks: List[Dict], filters: Dict[str, Any]) -> List[Dict]:
        """Apply search filters to task list"""
        filtered_tasks = tasks
        
        # Filter by tags
        if filters.get('tags'):
            filter_tags = [SearchTextProcessor.normalize_text(tag) for tag in filters['tags']]
            filtered_tasks = [
                task for task in filtered_tasks
                if any(
                    any(filter_tag in SearchTextProcessor.normalize_text(task_tag) for task_tag in task.get('tags', []))
                    for filter_tag in filter_tags
                )
            ]
        
        # Filter by location
        if filters.get('location'):
            location_filter = SearchTextProcessor.normalize_text(filters['location'])
            filtered_tasks = [
                task for task in filtered_tasks
                if task.get('location') and location_filter in SearchTextProcessor.normalize_text(task['location'])
            ]
        
        # Filter by date range
        if filters.get('date_from') or filters.get('date_to'):
            date_filtered = []
            for task in filtered_tasks:
                try:
                    task_date = datetime.fromisoformat(task.get('timestamp', ''))
                    
                    if filters.get('date_from'):
                        from_date = datetime.fromisoformat(filters['date_from'])
                        if task_date < from_date:
                            continue
                    
                    if filters.get('date_to'):
                        to_date = datetime.fromisoformat(filters['date_to'])
                        if task_date > to_date:
                            continue
                    
                    date_filtered.append(task)
                except:
                    # If date parsing fails, include the task
                    date_filtered.append(task)
            
            filtered_tasks = date_filtered
        
        # Filter by has_time
        if filters.get('has_time') is not None:
            if filters['has_time']:
                filtered_tasks = [task for task in filtered_tasks if task.get('time')]
            else:
                filtered_tasks = [task for task in filtered_tasks if not task.get('time')]
        
        return filtered_tasks
    
    def sort_results(self, tasks: List[Dict], sort_by: str) -> List[Dict]:
        """Sort search results based on specified criteria"""
        if sort_by == "relevance":
            # Results should already be sorted by relevance score
            return tasks
        elif sort_by == "date_desc":
            return sorted(tasks, key=lambda x: x.get('timestamp', ''), reverse=True)
        elif sort_by == "date_asc":
            return sorted(tasks, key=lambda x: x.get('timestamp', ''))
        elif sort_by == "title_asc":
            return sorted(tasks, key=lambda x: x.get('title', '').lower())
        elif sort_by == "title_desc":
            return sorted(tasks, key=lambda x: x.get('title', '').lower(), reverse=True)
        else:
            return tasks
    
    def generate_search_suggestions(
        self, 
        query: str, 
        result_count: int, 
        all_tasks: List[Dict]
    ) -> List[Dict[str, str]]:
        """Generate search suggestions for zero or low results"""
        suggestions = []
        
        if result_count == 0:
            # Extract popular tags from all tasks
            tag_counter = Counter()
            for task in all_tasks:
                for tag in task.get('tags', []):
                    tag_counter[SearchTextProcessor.normalize_text(tag)] += 1
            
            # Suggest popular tags
            popular_tags = [tag for tag, count in tag_counter.most_common(5)]
            for tag in popular_tags[:3]:
                suggestions.append({
                    "type": "popular",
                    "suggestion": tag,
                    "reason": f"Popular tag in {tag_counter[tag]} tasks"
                })
            
            # Suggest broader terms if query is very specific
            if len(query.split()) > 2:
                broader_query = ' '.join(query.split()[:2])
                suggestions.append({
                    "type": "alternative",
                    "suggestion": broader_query,
                    "reason": "Try a broader search"
                })
            
            # Suggest synonyms
            query_keywords = SearchTextProcessor.extract_keywords(query)
            for keyword in query_keywords[:2]:
                if keyword in SEARCH_SYNONYMS:
                    for synonym in SEARCH_SYNONYMS[keyword][:1]:
                        suggestions.append({
                            "type": "alternative",
                            "suggestion": query.replace(keyword, synonym),
                            "reason": f"Alternative term for '{keyword}'"
                        })
        
        return suggestions
    
    def extract_facets(self, tasks: List[Dict]) -> List[Dict[str, Any]]:
        """Extract facets for filtering UI"""
        facets = []
        
        # Tags facet
        tag_counter = Counter()
        for task in tasks:
            for tag in task.get('tags', []):
                tag_counter[tag] += 1
        
        if tag_counter:
            facets.append({
                "name": "tags",
                "values": [
                    {"value": tag, "count": count, "label": tag.title()}
                    for tag, count in tag_counter.most_common(10)
                ]
            })
        
        # Location facet
        location_counter = Counter()
        for task in tasks:
            if task.get('location'):
                location_counter[task['location']] += 1
        
        if location_counter:
            facets.append({
                "name": "location",
                "values": [
                    {"value": loc, "count": count, "label": loc}
                    for loc, count in location_counter.most_common(10)
                ]
            })
        
        # Has time facet
        has_time_count = sum(1 for task in tasks if task.get('time'))
        no_time_count = len(tasks) - has_time_count
        
        if has_time_count > 0 or no_time_count > 0:
            facets.append({
                "name": "has_time",
                "values": [
                    {"value": True, "count": has_time_count, "label": "Has specific time"},
                    {"value": False, "count": no_time_count, "label": "No specific time"}
                ]
            })
        
        return facets
    
    def log_search_analytics(
        self, 
        user_id: Optional[str], 
        query: Optional[str], 
        filters: Dict[str, Any], 
        result_count: int, 
        search_time_ms: int
    ) -> str:
        """Log search analytics for monitoring and optimization"""
        search_id = str(uuid.uuid4())
        
        analytics_entry = {
            "search_id": search_id,
            "user_id": user_id,
            "query": query,
            "filters_applied": filters,
            "results_count": result_count,
            "search_time_ms": search_time_ms,
            "timestamp": datetime.utcnow().isoformat(),
            "zero_results": result_count == 0
        }
        
        self.search_analytics.append(analytics_entry)
        
        # Log zero results for monitoring
        if result_count == 0:
            logger.warning(f"Zero results search: query='{query}', filters={filters}, user={user_id}")
        
        return search_id

# Global search engine instance
search_engine = TaskSearchEngine()

def fuzzy_match_score(s1: str, s2: str, threshold: float = 0.6) -> float:
    """Calculate fuzzy match score between two strings"""
    if not s1 or not s2:
        return 0.0
    
    # Normalize both strings
    norm_s1 = SearchTextProcessor.normalize_text(s1)
    norm_s2 = SearchTextProcessor.normalize_text(s2)
    
    # Calculate similarity
    similarity = SequenceMatcher(None, norm_s1, norm_s2).ratio()
    
    return similarity if similarity >= threshold else 0.0

def extract_date_from_query(query: str) -> Optional[Dict[str, str]]:
    """Extract date information from natural language query"""
    if not query:
        return None
    
    normalized_query = query.lower()
    today = datetime.utcnow()
    
    # Check for relative dates
    if 'today' in normalized_query:
        return {"date_from": today.isoformat()}
    elif 'yesterday' in normalized_query:
        yesterday = today - timedelta(days=1)
        return {"date_from": yesterday.isoformat(), "date_to": yesterday.isoformat()}
    elif 'this week' in normalized_query:
        week_start = today - timedelta(days=today.weekday())
        return {"date_from": week_start.isoformat()}
    elif 'last week' in normalized_query:
        week_start = today - timedelta(days=today.weekday() + 7)
        week_end = week_start + timedelta(days=6)
        return {"date_from": week_start.isoformat(), "date_to": week_end.isoformat()}
    
    return None