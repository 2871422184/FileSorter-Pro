"""
FileSorter Pro - Windows File Management Software
A premium file organizer with auto-classification, tagging, and smart operations.
"""

import os
import sys
import json
import hashlib
import shutil
import re
from datetime import datetime
from pathlib import Path
from flask import Flask, render_template, request, jsonify, send_from_directory, send_file

# ─── App Setup ────────────────────────────────────────────────────────────────
app = Flask(__name__)
app.config['MAX_CONTENT_LENGTH'] = 500 * 1024 * 1024  # 500MB max

BASE_DIR = Path(__file__).parent
DATA_DIR = BASE_DIR / 'data'
THUMB_DIR = BASE_DIR / 'thumbnails'
DATA_DIR.mkdir(exist_ok=True)
THUMB_DIR.mkdir(exist_ok=True)

DATA_FILE = DATA_DIR / 'files.json'
CAT_FILE = DATA_DIR / 'categories.json'
TAG_FILE = DATA_DIR / 'tags.json'
CONFIG_FILE = DATA_DIR / 'config.json'

# ─── Data Persistence ─────────────────────────────────────────────────────────

def load_json(path, default=None):
    if path.exists():
        try:
            with open(path, 'r', encoding='utf-8') as f:
                return json.load(f)
        except (json.JSONDecodeError, IOError):
            pass
    return default if default is not None else {}

def save_json(path, data):
    with open(path, 'w', encoding='utf-8') as f:
        json.dump(data, f, ensure_ascii=False, indent=2)

def load_files():
    return load_json(DATA_FILE, {"files": [], "next_id": 1})

def save_files(data):
    save_json(DATA_FILE, data)

def load_categories():
    return load_json(CAT_FILE, {
        "categories": [
            {"id": "cat_1", "name": "文档", "keywords": ["doc", "docx", "pdf", "txt", "xlsx", "pptx", "odt", "rtf", "csv"], "color": "#3B82F6", "order": 0},
            {"id": "cat_2", "name": "图片", "keywords": ["jpg", "jpeg", "png", "gif", "bmp", "svg", "webp", "ico", "tiff"], "color": "#10B981", "order": 1},
            {"id": "cat_3", "name": "视频", "keywords": ["mp4", "avi", "mkv", "mov", "wmv", "flv", "webm", "m4v"], "color": "#F59E0B", "order": 2},
            {"id": "cat_4", "name": "音频", "keywords": ["mp3", "wav", "flac", "aac", "ogg", "wma", "m4a"], "color": "#EF4444", "order": 3},
            {"id": "cat_5", "name": "压缩包", "keywords": ["zip", "rar", "7z", "tar", "gz", "bz2"], "color": "#8B5CF6", "order": 4},
            {"id": "cat_6", "name": "代码", "keywords": ["py", "js", "ts", "html", "css", "java", "cpp", "c", "go", "rs", "php", "rb", "swift", "kt"], "color": "#EC4899", "order": 5},
            {"id": "cat_7", "name": "其他", "keywords": [], "color": "#6B7280", "order": 6}
        ],
        "next_id": 8
    })

def save_categories(data):
    save_json(CAT_FILE, data)

def load_tags():
    return load_json(TAG_FILE, {
        "tags": [
            {"id": "tag_1", "name": "重要", "color": "#EF4444"},
            {"id": "tag_2", "name": "工作", "color": "#3B82F6"},
            {"id": "tag_3", "name": "个人", "color": "#10B981"},
            {"id": "tag_4", "name": "待处理", "color": "#F59E0B"},
            {"id": "tag_5", "name": "已完成", "color": "#8B5CF6"}
        ],
        "next_id": 6
    })

def save_tags(data):
    save_json(TAG_FILE, data)

def load_config():
    default = {
        "storage_path": str(BASE_DIR / 'data' / 'uploads'),
        "import_copy_to_storage": True,
        "auto_classify": True,           # Auto-classify on import
        "auto_organize_folders": True,   # Auto-create category folders & copy files
    }
    config = load_json(CONFIG_FILE, default)
    # Ensure storage_path exists
    sp = config.get('storage_path', str(BASE_DIR / 'data' / 'uploads'))
    Path(sp).mkdir(parents=True, exist_ok=True)
    return config

def save_config(data):
    save_json(CONFIG_FILE, data)

# ─── Utility Functions ────────────────────────────────────────────────────────

def file_hash(filepath, algorithm='md5', chunk_size=8192):
    h = hashlib.new(algorithm)
    with open(filepath, 'rb') as f:
        while chunk := f.read(chunk_size):
            h.update(chunk)
    return h.hexdigest()

def get_file_size_str(size_bytes):
    if size_bytes < 1024:
        return f"{size_bytes} B"
    elif size_bytes < 1024 * 1024:
        return f"{size_bytes / 1024:.1f} KB"
    elif size_bytes < 1024 * 1024 * 1024:
        return f"{size_bytes / (1024 * 1024):.1f} MB"
    else:
        return f"{size_bytes / (1024 * 1024 * 1024):.1f} GB"

def get_file_type(ext):
    ext = ext.lower().lstrip('.')
    type_map = {
        'document': ['doc', 'docx', 'pdf', 'txt', 'xlsx', 'pptx', 'odt', 'rtf', 'csv', 'xls', 'ppt', 'md'],
        'image': ['jpg', 'jpeg', 'png', 'gif', 'bmp', 'svg', 'webp', 'ico', 'tiff', 'tif'],
        'video': ['mp4', 'avi', 'mkv', 'mov', 'wmv', 'flv', 'webm', 'm4v', 'mpg', 'mpeg'],
        'audio': ['mp3', 'wav', 'flac', 'aac', 'ogg', 'wma', 'm4a', 'opus'],
        'archive': ['zip', 'rar', '7z', 'tar', 'gz', 'bz2', 'xz'],
        'code': ['py', 'js', 'ts', 'html', 'css', 'java', 'cpp', 'c', 'go', 'rs', 'php', 'rb', 'swift', 'kt', 'json', 'xml', 'yaml', 'yml', 'toml', 'sh', 'bat'],
    }
    for ftype, exts in type_map.items():
        if ext in exts:
            return ftype
    return 'other'

def generate_thumbnail(filepath, thumb_path, size=(200, 200)):
    try:
        from PIL import Image
        img = Image.open(filepath)
        img.thumbnail(size, Image.Resampling.LANCZOS)
        if img.mode in ('RGBA', 'P'):
            img = img.convert('RGB')
        img.save(thumb_path, 'JPEG', quality=85)
        return True
    except Exception as e:
        print(f"Thumbnail error for {filepath}: {e}")
        return False

def safe_filename(filename):
    """Sanitize filename while preserving Chinese and other Unicode characters."""
    if not filename:
        return filename
    filename = filename.replace('\0', '')
    filename = filename.replace('/', '_').replace('\\', '_')
    filename = re.sub(r'[<>:"|?*]', '_', filename)
    filename = filename.rstrip('. ')
    if not filename or filename.strip() == '':
        filename = f"file_{datetime.now().strftime('%Y%m%d%H%M%S')}"
    return filename

def auto_classify_multi(filename, categories):
    """Classify a file into ALL matching categories (multi-category support).
    Returns a list of category IDs that match the file.
    """
    ext = Path(filename).suffix.lower().lstrip('.')
    name_lower = Path(filename).stem.lower()
    
    matched_cats = []
    fallback_cat = None  # "其他" category (empty keywords)
    
    for cat in categories:
        if not cat.get('keywords') or len(cat.get('keywords', [])) == 0:
            fallback_cat = cat['id']
            continue
        
        score = 0
        for kw in cat.get('keywords', []):
            kw_lower = kw.lower()
            if kw_lower == ext:
                score += 10
            elif kw_lower in name_lower:
                score += 5
            elif ext and kw_lower.startswith('.') and kw_lower == f'.{ext}':
                score += 10
        
        if score > 0:
            matched_cats.append(cat['id'])
    
    # If no match found, assign to fallback ("其他") category
    if not matched_cats and fallback_cat:
        matched_cats = [fallback_cat]
    
    # If still nothing, return empty (will show as "未分类")
    return matched_cats

def organize_file_to_folders(file_entry, categories, config, storage_path):
    """Copy a file into category-named subfolders under storage_path.
    Creates one copy per category the file belongs to.
    """
    if not config.get('auto_organize_folders', True):
        return
    
    cat_ids = file_entry.get('category_ids', [])
    src = Path(file_entry['path'])
    
    if not src.exists():
        return
    
    # Build category name map
    cat_name_map = {}
    for cat in categories:
        safe_name = re.sub(r'[<>:"/\\|?*]', '_', cat['name'])
        cat_name_map[cat['id']] = safe_name
    
    # For files with no category
    if not cat_ids:
        cat_ids = ['__uncategorized__']
        cat_name_map['__uncategorized__'] = '未分类'
    
    for cat_id in cat_ids:
        folder_name = cat_name_map.get(cat_id, '未分类')
        dest_dir = storage_path / folder_name
        dest_dir.mkdir(parents=True, exist_ok=True)
        
        dest = dest_dir / src.name
        # Avoid overwrite
        if dest.exists() and str(dest.resolve()) != str(src.resolve()):
            stem = dest.stem
            suffix = dest.suffix
            counter = 1
            while dest.exists():
                dest = dest_dir / f"{stem}_{counter}{suffix}"
                counter += 1
        
        try:
            if str(dest.resolve()) != str(src.resolve()):
                shutil.copy2(str(src), str(dest))
        except Exception as e:
            print(f"Organize copy error: {e}")

# ─── Migration Helper ────────────────────────────────────────────────────────

def migrate_single_to_multi_category():
    """Migrate old category_id (string) to category_ids (array) format."""
    data = load_files()
    changed = False
    for f in data['files']:
        if 'category_id' in f and 'category_ids' not in f:
            old_cat = f.pop('category_id', None)
            if old_cat:
                f['category_ids'] = [old_cat]
            else:
                f['category_ids'] = []
            changed = True
        elif 'category_ids' not in f:
            f['category_ids'] = []
            changed = True
    if changed:
        save_files(data)

# ─── Routes ───────────────────────────────────────────────────────────────────

@app.route('/')
def index():
    return render_template('index.html')

# --- File Operations ---

@app.route('/api/files', methods=['GET'])
def get_files():
    data = load_files()
    cats = load_categories()
    query = request.args.get('q', '').strip().lower()
    category = request.args.get('category', '')
    tag = request.args.get('tag', '')
    sort = request.args.get('sort', 'date_added')
    order = request.args.get('order', 'desc')
    view_type = request.args.get('type', '')

    files = data['files']

    # Filter
    if query:
        files = [f for f in files if query in f['name'].lower() or query in f.get('path', '').lower()]
    if category:
        # Match files that have this category in their category_ids array
        files = [f for f in files if category in f.get('category_ids', [])]
    if tag:
        files = [f for f in files if tag in f.get('tags', [])]
    if view_type:
        files = [f for f in files if f.get('file_type') == view_type]

    # Sort
    reverse = order == 'desc'
    if sort == 'name':
        files.sort(key=lambda f: f['name'].lower(), reverse=reverse)
    elif sort == 'size':
        files.sort(key=lambda f: f.get('size', 0), reverse=reverse)
    elif sort == 'date_added':
        files.sort(key=lambda f: f.get('date_added', ''), reverse=reverse)
    elif sort == 'date_modified':
        files.sort(key=lambda f: f.get('date_modified', ''), reverse=reverse)
    elif sort == 'category':
        files.sort(key=lambda f: ','.join(f.get('category_ids', [])), reverse=reverse)

    return jsonify({"files": files, "total": len(files)})


@app.route('/api/files/import', methods=['POST'])
def import_files():
    data = load_files()
    cats = load_categories()
    config = load_config()
    storage_path = Path(config.get('storage_path', str(DATA_DIR / 'uploads')))
    storage_path.mkdir(parents=True, exist_ok=True)
    imported = []
    
    # Handle file uploads
    if 'files' in request.files:
        for f in request.files.getlist('files'):
            if f.filename:
                original_name = f.filename
                safe_name = safe_filename(original_name)
                if not safe_name:
                    safe_name = f"file_{datetime.now().strftime('%Y%m%d%H%M%S')}"
                
                filepath = storage_path / safe_name
                # Avoid overwrite
                counter = 1
                base_path = storage_path / safe_name
                while filepath.exists():
                    stem = base_path.stem
                    suffix = base_path.suffix
                    filepath = storage_path / f"{stem}_{counter}{suffix}"
                    counter += 1
                
                f.save(str(filepath))
                
                stat = filepath.stat()
                ext = filepath.suffix.lower().lstrip('.')
                file_type = get_file_type(ext)
                
                # Auto-classify (multi-category)
                if config.get('auto_classify', True):
                    cat_ids = auto_classify_multi(original_name, cats['categories'])
                else:
                    cat_ids = []
                
                # Generate thumbnail for images
                thumb_name = None
                if file_type == 'image':
                    thumb_name = f"thumb_{data['next_id']}.jpg"
                    thumb_path = THUMB_DIR / thumb_name
                    generate_thumbnail(str(filepath), str(thumb_path))
                
                file_entry = {
                    "id": data['next_id'],
                    "name": original_name,
                    "path": str(filepath),
                    "size": stat.st_size,
                    "size_str": get_file_size_str(stat.st_size),
                    "ext": ext,
                    "file_type": file_type,
                    "category_ids": cat_ids,
                    "tags": [],
                    "date_added": datetime.now().isoformat(),
                    "date_modified": datetime.fromtimestamp(stat.st_mtime).isoformat(),
                    "thumbnail": thumb_name,
                    "hash": file_hash(str(filepath))
                }
                
                # Auto-organize into category folders
                organize_file_to_folders(file_entry, cats['categories'], config, storage_path)
                
                data['files'].append(file_entry)
                data['next_id'] += 1
                imported.append(file_entry)
    
    # Handle paths (from folder/file picker)
    paths_json = request.form.get('paths')
    if paths_json:
        try:
            paths = json.loads(paths_json)
            for p in paths:
                p = Path(p)
                if p.exists():
                    if p.is_file():
                        entry = _add_file_from_path(p, data, cats)
                        imported.append(entry)
                    elif p.is_dir():
                        for fp in p.rglob('*'):
                            if fp.is_file():
                                try:
                                    entry = _add_file_from_path(fp, data, cats)
                                    imported.append(entry)
                                except Exception as e:
                                    print(f"Error adding {fp}: {e}")
        except json.JSONDecodeError:
            pass
    
    save_files(data)
    return jsonify({"success": True, "imported": len(imported), "files": imported})


def _add_file_from_path(filepath, data, cats, copy_to_storage=True):
    """Add a file from a local path. Optionally copy it to the configured storage path."""
    config = load_config()
    storage_path = Path(config.get('storage_path', str(DATA_DIR / 'uploads')))
    storage_path.mkdir(parents=True, exist_ok=True)

    # If copy_to_storage is enabled and the file is not already in storage, copy it
    actual_path = filepath
    if copy_to_storage and config.get('import_copy_to_storage', True):
        try:
            if not str(filepath.resolve()).startswith(str(storage_path.resolve())):
                dest = storage_path / safe_filename(filepath.name)
                counter = 1
                base_dest = dest
                while dest.exists():
                    stem = base_dest.stem
                    suffix = base_dest.suffix
                    dest = storage_path / f"{stem}_{counter}{suffix}"
                    counter += 1
                shutil.copy2(str(filepath), str(dest))
                actual_path = dest
        except Exception as e:
            print(f"Copy to storage error: {e}")
            actual_path = filepath

    stat = actual_path.stat()
    ext = actual_path.suffix.lower().lstrip('.')
    file_type = get_file_type(ext)
    
    # Auto-classify (multi-category)
    if config.get('auto_classify', True):
        cat_ids = auto_classify_multi(actual_path.name, cats['categories'])
    else:
        cat_ids = []

    thumb_name = None
    if file_type == 'image':
        thumb_name = f"thumb_{data['next_id']}.jpg"
        thumb_path = THUMB_DIR / thumb_name
        generate_thumbnail(str(actual_path), str(thumb_path))

    file_entry = {
        "id": data['next_id'],
        "name": actual_path.name,
        "path": str(actual_path),
        "size": stat.st_size,
        "size_str": get_file_size_str(stat.st_size),
        "ext": ext,
        "file_type": file_type,
        "category_ids": cat_ids,
        "tags": [],
        "date_added": datetime.now().isoformat(),
        "date_modified": datetime.fromtimestamp(stat.st_mtime).isoformat(),
        "thumbnail": thumb_name,
        "hash": file_hash(str(actual_path))
    }
    
    # Auto-organize into category folders
    organize_file_to_folders(file_entry, cats['categories'], config, storage_path)

    data['files'].append(file_entry)
    data['next_id'] += 1
    return file_entry


@app.route('/api/files/<int:file_id>', methods=['DELETE'])
def delete_file(file_id):
    data = load_files()
    data['files'] = [f for f in data['files'] if f['id'] != file_id]
    save_files(data)
    return jsonify({"success": True})


@app.route('/api/files/<int:file_id>', methods=['PUT'])
def update_file(file_id):
    data = load_files()
    updates = request.json
    for f in data['files']:
        if f['id'] == file_id:
            if 'category_ids' in updates:
                f['category_ids'] = updates['category_ids']
            if 'tags' in updates:
                f['tags'] = updates['tags']
            if 'name' in updates:
                old_path = Path(f['path'])
                if old_path.exists():
                    new_path = old_path.parent / updates['name']
                    old_path.rename(new_path)
                    f['name'] = updates['name']
                    f['path'] = str(new_path)
                    f['ext'] = new_path.suffix.lower().lstrip('.')
                    f['file_type'] = get_file_type(f['ext'])
                else:
                    f['name'] = updates['name']
            break
    save_files(data)
    return jsonify({"success": True})


@app.route('/api/files/batch-delete', methods=['POST'])
def batch_delete_files():
    data = load_files()
    ids = request.json.get('ids', [])
    data['files'] = [f for f in data['files'] if f['id'] not in ids]
    save_files(data)
    return jsonify({"success": True, "deleted": len(ids)})


# --- Batch Set Categories ---

@app.route('/api/files/batch-categorize', methods=['POST'])
def batch_categorize():
    """Set categories for multiple files at once."""
    data = load_files()
    body = request.json
    ids = body.get('ids', [])
    cat_ids = body.get('category_ids', [])
    mode = body.get('mode', 'replace')  # 'replace' or 'add'
    
    config = load_config()
    storage_path = Path(config.get('storage_path', str(DATA_DIR / 'uploads')))
    cats = load_categories()
    
    updated = 0
    for f in data['files']:
        if f['id'] in ids:
            if mode == 'replace':
                f['category_ids'] = cat_ids
            elif mode == 'add':
                existing = set(f.get('category_ids', []))
                existing.update(cat_ids)
                f['category_ids'] = list(existing)
            # Re-organize file into new category folders
            organize_file_to_folders(f, cats['categories'], config, storage_path)
            updated += 1
    
    save_files(data)
    return jsonify({"success": True, "updated": updated})


# --- Batch Rename ---

@app.route('/api/files/batch-rename', methods=['POST'])
def batch_rename():
    data = load_files()
    body = request.json
    ids = body.get('ids', [])
    pattern = body.get('pattern', '')
    prefix = body.get('prefix', '')
    suffix = body.get('suffix', '')
    start_num = body.get('start_num', 1)
    
    renamed = 0
    for i, f in enumerate(data['files']):
        if f['id'] in ids:
            old_path = Path(f['path'])
            if not old_path.exists():
                continue
            
            ext = old_path.suffix
            old_stem = old_path.stem
            
            if pattern:
                new_name = pattern.replace('{n}', str(start_num + renamed))
                new_name = new_name.replace('{i}', str(i + 1))
                new_name = new_name.replace('{name}', old_stem)
                new_name = new_name.replace('{ext}', ext.lstrip('.'))
                new_name = new_name.replace('{date}', datetime.now().strftime('%Y-%m-%d'))
                new_name = new_name.replace('{ym}', datetime.now().strftime('%Y%m'))
                new_name = new_name.replace('{ymd}', datetime.now().strftime('%Y%m%d'))
                new_name += ext
            else:
                new_name = f"{prefix}{old_stem}{suffix}{ext}"
            
            new_path = old_path.parent / new_name
            if new_path != old_path:
                try:
                    old_path.rename(new_path)
                    f['name'] = new_name
                    f['path'] = str(new_path)
                    renamed += 1
                except Exception as e:
                    print(f"Rename error: {e}")
    
    save_files(data)
    return jsonify({"success": True, "renamed": renamed})


# --- Auto Rename ---

@app.route('/api/files/auto-rename', methods=['POST'])
def auto_rename():
    data = load_files()
    body = request.json
    ids = body.get('ids', [])
    format_type = body.get('format', 'ym')
    
    renamed = 0
    for f in data['files']:
        if f['id'] in ids:
            old_path = Path(f['path'])
            if not old_path.exists():
                continue
            
            mtime = datetime.fromisoformat(f.get('date_modified', f['date_added']))
            if format_type == 'ym':
                prefix = mtime.strftime('%Y%m')
            else:
                prefix = mtime.strftime('%Y%m%d')
            
            if not f['name'].startswith(prefix):
                new_name = f"{prefix}_{f['name']}"
                new_path = old_path.parent / new_name
                try:
                    old_path.rename(new_path)
                    f['name'] = new_name
                    f['path'] = str(new_path)
                    renamed += 1
                except Exception as e:
                    print(f"Auto-rename error: {e}")
    
    save_files(data)
    return jsonify({"success": True, "renamed": renamed})


# --- Duplicate Detection ---

@app.route('/api/files/duplicates', methods=['GET'])
def find_duplicates():
    data = load_files()
    hash_map = {}
    for f in data['files']:
        h = f.get('hash', '')
        if h:
            if h not in hash_map:
                hash_map[h] = []
            hash_map[h].append(f)
    
    duplicates = {h: files for h, files in hash_map.items() if len(files) > 1}
    return jsonify({"duplicates": duplicates, "groups": len(duplicates), "total_duplicates": sum(len(v) for v in duplicates.values())})


@app.route('/api/files/duplicates/delete', methods=['POST'])
def delete_duplicates():
    data = load_files()
    body = request.json
    keep_ids = set(body.get('keep_ids', []))
    
    hash_map = {}
    for f in data['files']:
        h = f.get('hash', '')
        if h:
            if h not in hash_map:
                hash_map[h] = []
            hash_map[h].append(f['id'])
    
    delete_ids = set()
    for h, ids in hash_map.items():
        if len(ids) > 1:
            for fid in ids:
                if fid not in keep_ids:
                    delete_ids.add(fid)
    
    data['files'] = [f for f in data['files'] if f['id'] not in delete_ids]
    save_files(data)
    return jsonify({"success": True, "deleted": len(delete_ids)})


# --- Auto Classify ---

@app.route('/api/classify', methods=['POST'])
def classify_files():
    data = load_files()
    cats = load_categories()
    config = load_config()
    storage_path = Path(config.get('storage_path', str(DATA_DIR / 'uploads')))
    classified = 0
    
    for f in data['files']:
        new_cat_ids = auto_classify_multi(f['name'], cats['categories'])
        if set(new_cat_ids) != set(f.get('category_ids', [])):
            f['category_ids'] = new_cat_ids
            organize_file_to_folders(f, cats['categories'], config, storage_path)
            classified += 1
    
    save_files(data)
    return jsonify({"success": True, "classified": classified})


# --- Category Operations ---

@app.route('/api/categories', methods=['GET'])
def get_categories():
    data = load_categories()
    cats = sorted(data['categories'], key=lambda c: c.get('order', 0))
    return jsonify({"categories": cats})


@app.route('/api/categories', methods=['POST'])
def create_category():
    data = load_categories()
    body = request.json
    cat = {
        "id": f"cat_{data['next_id']}",
        "name": body.get('name', 'New Category'),
        "keywords": body.get('keywords', []),
        "color": body.get('color', '#3B82F6'),
        "order": len(data['categories'])
    }
    data['categories'].append(cat)
    data['next_id'] += 1
    save_categories(data)
    return jsonify({"success": True, "category": cat})


@app.route('/api/categories/<cat_id>', methods=['PUT'])
def update_category(cat_id):
    data = load_categories()
    body = request.json
    for cat in data['categories']:
        if cat['id'] == cat_id:
            if 'name' in body:
                cat['name'] = body['name']
            if 'keywords' in body:
                cat['keywords'] = body['keywords']
            if 'color' in body:
                cat['color'] = body['color']
            break
    save_categories(data)
    return jsonify({"success": True})


@app.route('/api/categories/<cat_id>', methods=['DELETE'])
def delete_category(cat_id):
    data = load_categories()
    data['categories'] = [c for c in data['categories'] if c['id'] != cat_id]
    # Remove this category from all files
    files_data = load_files()
    for f in files_data['files']:
        if cat_id in f.get('category_ids', []):
            f['category_ids'].remove(cat_id)
    save_files(files_data)
    save_categories(data)
    return jsonify({"success": True})


@app.route('/api/categories/reorder', methods=['PUT'])
def reorder_categories():
    data = load_categories()
    order = request.json.get('order', [])
    order_map = {cat_id: i for i, cat_id in enumerate(order)}
    for cat in data['categories']:
        cat['order'] = order_map.get(cat['id'], cat.get('order', 0))
    save_categories(data)
    return jsonify({"success": True})


# --- Tag Operations ---

@app.route('/api/tags', methods=['GET'])
def get_tags():
    data = load_tags()
    return jsonify({"tags": data['tags']})


@app.route('/api/tags', methods=['POST'])
def create_tag():
    data = load_tags()
    body = request.json
    tag = {
        "id": f"tag_{data['next_id']}",
        "name": body.get('name', 'New Tag'),
        "color": body.get('color', '#3B82F6')
    }
    data['tags'].append(tag)
    data['next_id'] += 1
    save_tags(data)
    return jsonify({"success": True, "tag": tag})


@app.route('/api/tags/<tag_id>', methods=['PUT'])
def update_tag(tag_id):
    data = load_tags()
    body = request.json
    for tag in data['tags']:
        if tag['id'] == tag_id:
            if 'name' in body:
                tag['name'] = body['name']
            if 'color' in body:
                tag['color'] = body['color']
            break
    save_tags(data)
    return jsonify({"success": True})


@app.route('/api/tags/<tag_id>', methods=['DELETE'])
def delete_tag(tag_id):
    data = load_tags()
    data['tags'] = [t for t in data['tags'] if t['id'] != tag_id]
    files_data = load_files()
    for f in files_data['files']:
        if tag_id in f.get('tags', []):
            f['tags'].remove(tag_id)
    save_files(files_data)
    save_tags(data)
    return jsonify({"success": True})


# --- Thumbnails ---

@app.route('/api/thumbnails/<filename>')
def get_thumbnail(filename):
    return send_from_directory(str(THUMB_DIR), filename)


# --- Open File ---

@app.route('/api/files/<int:file_id>/open', methods=['POST'])
def open_file(file_id):
    data = load_files()
    for f in data['files']:
        if f['id'] == file_id:
            path = f['path']
            os.startfile(path)
            return jsonify({"success": True})
    return jsonify({"success": False, "error": "File not found"}), 404


# --- Template Import/Export ---

@app.route('/api/templates/export', methods=['GET'])
def export_template():
    cats = load_categories()
    tags = load_tags()
    template = {
        "version": "1.0",
        "exported_at": datetime.now().isoformat(),
        "categories": cats['categories'],
        "tags": tags['tags']
    }
    return jsonify(template)


@app.route('/api/templates/import', methods=['POST'])
def import_template():
    body = request.json
    mode = body.get('mode', 'replace')

    template = body.get('template', {})
    if not template:
        return jsonify({"success": False, "error": "No template data"}), 400

    # Assign IDs to categories that don't have one
    if 'categories' in template:
        cat_data = load_categories()
        next_id = cat_data.get('next_id', 1)
        for c in template['categories']:
            if 'id' not in c or not c['id']:
                c['id'] = f'cat_{next_id}'
                next_id += 1
            # Ensure keywords is a list
            if 'keywords' in c and isinstance(c['keywords'], str):
                c['keywords'] = [k.strip() for k in c['keywords'].split(',') if k.strip()]
            if 'keywords' not in c:
                c['keywords'] = []
        # Update next_id counter
        for c in template['categories']:
            if '_' in str(c.get('id', '')):
                try:
                    num = int(c['id'].split('_')[1])
                    next_id = max(next_id, num + 1)
                except (ValueError, IndexError):
                    pass

    if 'tags' in template:
        tag_data = load_tags()
        next_tag_id = tag_data.get('next_id', 1)
        for t in template['tags']:
            if 'id' not in t or not t['id']:
                t['id'] = f'tag_{next_tag_id}'
                next_tag_id += 1

    if mode == 'replace':
        if 'categories' in template:
            cat_data = load_categories()
            cat_data['categories'] = template['categories']
            max_id = 0
            for c in template['categories']:
                if '_' in str(c.get('id', '')):
                    try:
                        num = int(c['id'].split('_')[1])
                        max_id = max(max_id, num)
                    except (ValueError, IndexError):
                        pass
            cat_data['next_id'] = max_id + 1
            save_categories(cat_data)

        if 'tags' in template:
            tag_data = load_tags()
            tag_data['tags'] = template['tags']
            max_id = 0
            for t in template['tags']:
                if '_' in str(t.get('id', '')):
                    try:
                        num = int(t['id'].split('_')[1])
                        max_id = max(max_id, num)
                    except (ValueError, IndexError):
                        pass
            tag_data['next_id'] = max_id + 1
            save_tags(tag_data)
    
    else:  # merge
        if 'categories' in template:
            cat_data = load_categories()
            existing_ids = {c['id'] for c in cat_data['categories']}
            for c in template['categories']:
                if c['id'] not in existing_ids:
                    cat_data['categories'].append(c)
                    if '_' in str(c.get('id', '')):
                        try:
                            num = int(c['id'].split('_')[1])
                            cat_data['next_id'] = max(cat_data['next_id'], num + 1)
                        except (ValueError, IndexError):
                            pass
            save_categories(cat_data)

        if 'tags' in template:
            tag_data = load_tags()
            existing_ids = {t['id'] for t in tag_data['tags']}
            for t in template['tags']:
                if t['id'] not in existing_ids:
                    tag_data['tags'].append(t)
                    if '_' in str(t.get('id', '')):
                        try:
                            num = int(t['id'].split('_')[1])
                            tag_data['next_id'] = max(tag_data['next_id'], num + 1)
                        except (ValueError, IndexError):
                            pass
            save_tags(tag_data)
    
    return jsonify({"success": True})


# --- File Stats ---

@app.route('/api/stats', methods=['GET'])
def get_stats():
    data = load_files()
    cats = load_categories()
    files = data['files']
    
    type_counts = {}
    cat_counts = {}
    uncategorized_count = 0
    for f in files:
        ft = f.get('file_type', 'other')
        type_counts[ft] = type_counts.get(ft, 0) + 1
        
        cat_ids = f.get('category_ids', [])
        if not cat_ids:
            uncategorized_count += 1
        else:
            for cid in cat_ids:
                cat_counts[cid] = cat_counts.get(cid, 0) + 1
    
    total_size = sum(f.get('size', 0) for f in files)
    
    return jsonify({
        "total_files": len(files),
        "total_size": total_size,
        "total_size_str": get_file_size_str(total_size),
        "type_counts": type_counts,
        "category_counts": cat_counts,
        "uncategorized_count": uncategorized_count,
        "categories": len(cats['categories']),
    })


# --- Archive / Organize Files by Category ---

@app.route('/api/files/organize', methods=['POST'])
def organize_files():
    """Move/copy files into category-named subfolders under a target directory.
    Supports multi-category: file appears in each category folder it belongs to.
    """
    data = load_files()
    cats = load_categories()
    body = request.json
    target_dir = body.get('target_dir', '')
    mode = body.get('mode', 'copy')
    ids = body.get('ids', [])

    if not target_dir:
        return jsonify({"success": False, "error": "请指定目标文件夹"}), 400

    target_path = Path(target_dir)
    try:
        target_path.mkdir(parents=True, exist_ok=True)
    except Exception as e:
        return jsonify({"success": False, "error": f"无法创建目标文件夹: {e}"}), 400

    cat_name_map = {}
    for cat in cats['categories']:
        safe_name = re.sub(r'[<>:"/\\|?*]', '_', cat['name'])
        cat_name_map[cat['id']] = safe_name

    organized = 0
    errors = []

    for f in data['files']:
        if ids and f['id'] not in ids:
            continue

        src = Path(f['path'])
        if not src.exists():
            continue

        cat_ids = f.get('category_ids', [])
        if not cat_ids:
            # Uncategorized
            cat_ids = [None]

        for cat_id in cat_ids:
            cat_folder = cat_name_map.get(cat_id, '未分类')
            dest_dir = target_path / cat_folder
            dest_dir.mkdir(parents=True, exist_ok=True)
            dest = dest_dir / f['name']

            if dest.exists() and str(dest.resolve()) != str(src.resolve()):
                stem = dest.stem
                suffix = dest.suffix
                counter = 1
                while dest.exists():
                    dest = dest_dir / f"{stem}_{counter}{suffix}"
                    counter += 1

            try:
                if str(dest.resolve()) == str(src.resolve()):
                    organized += 1
                    continue
                if mode == 'move' and len(cat_ids) == 1:
                    shutil.move(str(src), str(dest))
                    f['path'] = str(dest)
                else:
                    shutil.copy2(str(src), str(dest))
                organized += 1
            except Exception as e:
                errors.append({"file": f['name'], "error": str(e)})

    save_files(data)

    try:
        os.startfile(str(target_path))
    except Exception:
        pass

    return jsonify({
        "success": True,
        "organized": organized,
        "errors": errors,
        "target_dir": str(target_path)
    })


# --- Config / Settings ---

@app.route('/api/config', methods=['GET'])
def get_config():
    config = load_config()
    sp = Path(config.get('storage_path', ''))
    storage_exists = sp.exists()
    storage_file_count = 0
    storage_total_size = 0
    if storage_exists:
        for f in sp.rglob('*'):
            if f.is_file():
                storage_file_count += 1
                try:
                    storage_total_size += f.stat().st_size
                except:
                    pass
    config['storage_exists'] = storage_exists
    config['storage_file_count'] = storage_file_count
    config['storage_total_size'] = get_file_size_str(storage_total_size)
    return jsonify(config)


@app.route('/api/config', methods=['PUT'])
def update_config():
    config = load_config()
    body = request.json

    if 'storage_path' in body:
        new_path = Path(body['storage_path'])
        try:
            new_path.mkdir(parents=True, exist_ok=True)
            config['storage_path'] = str(new_path)
        except Exception as e:
            return jsonify({"success": False, "error": f"无法创建存储路径: {e}"}), 400

    if 'import_copy_to_storage' in body:
        config['import_copy_to_storage'] = bool(body['import_copy_to_storage'])

    if 'auto_classify' in body:
        config['auto_classify'] = bool(body['auto_classify'])
    
    if 'auto_organize_folders' in body:
        config['auto_organize_folders'] = bool(body['auto_organize_folders'])

    save_config(config)
    return jsonify({"success": True, "config": config})


# --- Open Folder in Explorer ---

@app.route('/api/open-folder', methods=['POST'])
def open_folder():
    body = request.json or {}
    folder = body.get('path', '')

    if folder == '__data_dir__':
        folder = str(DATA_DIR)
    elif not folder:
        config = load_config()
        folder = config.get('storage_path', '')

    folder_path = Path(folder)
    if not folder_path.exists():
        try:
            folder_path.mkdir(parents=True, exist_ok=True)
        except:
            return jsonify({"success": False, "error": f"文件夹不存在: {folder}"}), 400

    try:
        os.startfile(str(folder_path))
        return jsonify({"success": True, "path": str(folder_path)})
    except Exception as e:
        return jsonify({"success": False, "error": str(e)}), 500


@app.route('/api/open-file-folder', methods=['POST'])
def open_file_folder():
    data = load_files()
    file_id = (request.json or {}).get('file_id')

    for f in data['files']:
        if f['id'] == file_id:
            path = Path(f['path'])
            if path.exists():
                os.system(f'explorer /select,"{str(path)}"')
                return jsonify({"success": True})
            else:
                parent = path.parent
                if parent.exists():
                    os.startfile(str(parent))
                    return jsonify({"success": True})
                return jsonify({"success": False, "error": "文件和所在文件夹均不存在"}), 404

    return jsonify({"success": False, "error": "文件未找到"}), 404


# --- Pick Folder (returns path) ---

@app.route('/api/pick-folder', methods=['POST'])
def pick_folder():
    try:
        import tkinter as tk
        from tkinter import filedialog
        root = tk.Tk()
        root.withdraw()
        root.attributes('-topmost', True)
        folder = filedialog.askdirectory(title="选择文件夹")
        root.destroy()
        if folder:
            return jsonify({"path": folder})
        return jsonify({"path": None})
    except Exception as e:
        return jsonify({"error": str(e)}), 500


@app.route('/api/pick-files', methods=['POST'])
def pick_files():
    try:
        import tkinter as tk
        from tkinter import filedialog
        root = tk.Tk()
        root.withdraw()
        root.attributes('-topmost', True)
        files = filedialog.askopenfilenames(title="选择文件")
        root.destroy()
        if files:
            return jsonify({"paths": list(files)})
        return jsonify({"paths": []})
    except Exception as e:
        return jsonify({"error": str(e)}), 500


# --- Import from path ---

@app.route('/api/files/import-path', methods=['POST'])
def import_from_path():
    data = load_files()
    cats = load_categories()
    paths = request.json.get('paths', [])
    imported = 0

    for p in paths:
        path = Path(p)
        if path.exists():
            if path.is_file():
                _add_file_from_path(path, data, cats)
                imported += 1
            elif path.is_dir():
                for fp in path.rglob('*'):
                    if fp.is_file():
                        try:
                            _add_file_from_path(fp, data, cats)
                            imported += 1
                        except Exception:
                            pass

    save_files(data)
    return jsonify({"success": True, "imported": imported})


@app.route('/api/files/import-folder-unit', methods=['POST'])
def import_folder_unit():
    """Import a folder as a single unit, preserving its structure."""
    data = load_files()
    cats = load_categories()
    config = load_config()
    folder_path = request.json.get('path', '')

    if not folder_path:
        return jsonify({"success": False, "error": "No path provided"}), 400

    path = Path(folder_path)
    if not path.exists() or not path.is_dir():
        return jsonify({"success": False, "error": "Invalid folder path"}), 400

    # Collect file info in the folder
    sub_files = []
    total_size = 0
    file_count = 0
    for fp in path.rglob('*'):
        if fp.is_file():
            try:
                stat = fp.stat()
                total_size += stat.st_size
                file_count += 1
                # Only store first 100 sub-files for preview
                if len(sub_files) < 100:
                    sub_files.append({
                        "name": fp.name,
                        "relative_path": str(fp.relative_to(path)),
                        "size": stat.st_size,
                        "ext": fp.suffix.lower().lstrip('.')
                    })
            except Exception:
                pass

    # Auto-classify based on folder name
    if config.get('auto_classify', True):
        cat_ids = auto_classify_multi(path.name, cats['categories'])
    else:
        cat_ids = []

    folder_entry = {
        "id": data['next_id'],
        "name": path.name,
        "path": str(path),
        "size": total_size,
        "size_str": get_file_size_str(total_size),
        "ext": "",
        "file_type": "folder",
        "category_ids": cat_ids,
        "tags": [],
        "date_added": datetime.now().isoformat(),
        "date_modified": datetime.fromtimestamp(path.stat().st_mtime).isoformat(),
        "thumbnail": None,
        "hash": None,
        "is_folder": True,
        "file_count": len(sub_files),
        "sub_files": sub_files
    }

    # Auto-organize into category folders
    storage_path = Path(config.get('storage_path', str(DATA_DIR / 'uploads')))
    organize_file_to_folders(folder_entry, cats['categories'], config, storage_path)

    data['files'].append(folder_entry)
    data['next_id'] += 1
    save_files(data)
    return jsonify({"success": True, "imported": 1, "folder": folder_entry})


# ─── Main ─────────────────────────────────────────────────────────────────────

if __name__ == '__main__':
    # Migrate old data format
    migrate_single_to_multi_category()
    
    # Ensure data files exist
    load_categories()
    load_tags()
    load_files()
    
    print("\n" + "="*50)
    print("  FileSorter Pro - 文件管理专家")
    print("="*50)
    print("  启动成功！请在浏览器中访问：")
    print("  http://localhost:5000")
    print("="*50 + "\n")
    
    import webbrowser
    webbrowser.open('http://localhost:5000')
    
    app.run(debug=True, host='0.0.0.0', port=5000)
