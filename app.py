import os
import time
import json
import hashlib
import logging
import urllib.parse
from html.parser import HTMLParser
import xml.etree.ElementTree as ET

import requests
from flask import Flask, jsonify, render_template, request

# Setup logging
logging.basicConfig(level=logging.INFO, format='%(asctime)s - %(levelname)s - %(message)s')
logger = logging.getLogger(__name__)

app = Flask(__name__)

FEED_URL = "https://docs.cloud.google.com/feeds/bigquery-release-notes.xml"
CACHE_FILE = "cache.json"
CACHE_EXPIRY_SECONDS = 3600  # 1 hour

class ReleaseNotesHTMLParser(HTMLParser):
    def __init__(self):
        super().__init__()
        self.items = []
        self.current_type = None
        self.current_html = []
        self.recording = False

    def handle_starttag(self, tag, attrs):
        attr_str = "".join([f' {k}="{v}"' for k, v in attrs])
        if tag == 'h3':
            # Save previous item if we hit a new h3
            if self.current_type is not None:
                self.items.append({
                    'type': self.current_type.strip(),
                    'html': "".join(self.current_html).strip()
                })
            self.current_type = ""
            self.current_html = []
            self.recording = False
        else:
            if self.current_type is None:
                self.current_type = "General"
                self.recording = True
            self.current_html.append(f"<{tag}{attr_str}>")

    def handle_endtag(self, tag):
        if tag == 'h3':
            self.recording = True
        else:
            if self.current_type is None:
                self.current_type = "General"
                self.recording = True
            self.current_html.append(f"</{tag}>")

    def handle_data(self, data):
        if self.current_type is None:
            if data.strip():
                self.current_type = "General"
                self.recording = True
                self.current_html.append(data)
        else:
            if not self.recording:
                self.current_type += data
            else:
                self.current_html.append(data)

    def close(self):
        super().close()
        if self.current_type is not None:
            self.items.append({
                'type': self.current_type.strip(),
                'html': "".join(self.current_html).strip()
            })

def parse_xml_feed(xml_content):
    """Parses the Atom XML feed into a structured list of release notes."""
    try:
        root = ET.fromstring(xml_content)
    except Exception as e:
        logger.error(f"Failed to parse XML: {e}")
        return []

    ns = {'atom': 'http://www.w3.org/2005/Atom'}
    
    feed_title = root.find('atom:title', ns)
    feed_title = feed_title.text if feed_title is not None else "BigQuery Release Notes"

    entries = []
    
    for entry in root.findall('atom:entry', ns):
        title_el = entry.find('atom:title', ns)
        date_str = title_el.text if title_el is not None else "Unknown Date"
        
        updated_el = entry.find('atom:updated', ns)
        updated_iso = updated_el.text if updated_el is not None else ""
        
        id_el = entry.find('atom:id', ns)
        entry_id = id_el.text if id_el is not None else ""
        
        link_el = entry.find('atom:link[@rel="alternate"]', ns)
        alternate_link = link_el.attrib['href'] if link_el is not None else ""
        
        content_el = entry.find('atom:content', ns)
        content_html = content_el.text if content_el is not None else ""
        
        # Parse the HTML content inside the entry
        parser = ReleaseNotesHTMLParser()
        parser.feed(content_html)
        parser.close()
        
        parsed_items = []
        for idx, item in enumerate(parser.items):
            # Generate a stable unique ID for each individual release note item
            content_to_hash = f"{entry_id}_{item['type']}_{item['html']}"
            item_hash = hashlib.md5(content_to_hash.encode('utf-8')).hexdigest()
            
            parsed_items.append({
                'id': f"bq_rn_{item_hash}",
                'type': item['type'] or 'General',
                'html': item['html']
            })
            
        entries.append({
            'date': date_str,
            'updated': updated_iso,
            'link': alternate_link,
            'id': entry_id,
            'items': parsed_items
        })
        
    return entries

def get_release_notes(force_refresh=False):
    """Fetches and parses the release notes, utilizing local file caching."""
    # Check cache first
    if not force_refresh and os.path.exists(CACHE_FILE):
        mtime = os.path.getmtime(CACHE_FILE)
        if time.time() - mtime < CACHE_EXPIRY_SECONDS:
            logger.info("Serving release notes from cache.")
            try:
                with open(CACHE_FILE, 'r', encoding='utf-8') as f:
                    return json.load(f), None
            except Exception as e:
                logger.error(f"Error reading cache: {e}. Fetching from network instead.")

    # Fetch from network
    logger.info("Fetching release notes from feed source.")
    try:
        response = requests.get(FEED_URL, timeout=10)
        if response.status_code == 200:
            notes = parse_xml_feed(response.content)
            if notes:
                # Save to cache
                try:
                    with open(CACHE_FILE, 'w', encoding='utf-8') as f:
                        json.dump(notes, f, ensure_ascii=False, indent=2)
                except Exception as cache_err:
                    logger.error(f"Failed to write cache: {cache_err}")
                return notes, None
            else:
                return None, "Parsed feed contains no entries."
        else:
            return None, f"HTTP status code {response.status_code} received."
    except Exception as e:
        logger.error(f"Network error while fetching feed: {e}")
        # If network error, attempt to load expired cache as fallback
        if os.path.exists(CACHE_FILE):
            logger.info("Falling back to expired cache due to network failure.")
            try:
                with open(CACHE_FILE, 'r', encoding='utf-8') as f:
                    return json.load(f), "Network error. Showing cached data."
            except Exception as cache_err:
                logger.error(f"Fallback cache load failed: {cache_err}")
        return None, f"Network error and no local cache available: {str(e)}"

@app.route('/')
def index():
    return render_template('index.html')

@app.route('/api/release-notes')
def api_release_notes():
    notes, warning = get_release_notes(force_refresh=False)
    if notes is None:
        return jsonify({'error': warning}), 500
    
    response_data = {
        'notes': notes,
        'cached_at': os.path.getmtime(CACHE_FILE) if os.path.exists(CACHE_FILE) else time.time()
    }
    if warning:
        response_data['warning'] = warning
        
    return jsonify(response_data)

@app.route('/api/refresh', methods=['POST'])
def api_refresh():
    notes, error = get_release_notes(force_refresh=True)
    if notes is None:
        return jsonify({'error': error}), 500
    
    return jsonify({
        'notes': notes,
        'cached_at': os.path.getmtime(CACHE_FILE) if os.path.exists(CACHE_FILE) else time.time(),
        'success': True
    })

if __name__ == '__main__':
    # Flask runs locally in debug mode
    app.run(host='127.0.0.1', port=5000, debug=True)
