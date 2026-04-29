/**
 * FileSorter Pro — Main Application JavaScript
 * Premium file management with auto-classification, tagging, and smart operations.
 * Supports multi-category, responsive sidebar, and enhanced selection.
 */

// ─── State ────────────────────────────────────────────────────────────────────
const state = {
  files: [],
  categories: [],
  tags: [],
  config: {},
  selectedFiles: new Set(),
  currentView: 'list',
  currentCategory: '',
  currentTag: '',
  sortOrder: 'desc',
  renameMode: 'pattern',
  autoFormat: 'ym',
  templateMode: 'replace',
  editingFileId: null,
  catColor: '#3B82F6',
  tagColor: '#EF4444',
  dragSourceCatId: null,
  categoryCounts: {},
  totalFileCount: 0,
  uncategorizedCount: 0,
  lastSelectedId: null,
  sidebarOpen: true,
};

// ─── Init ─────────────────────────────────────────────────────────────────────
document.addEventListener('DOMContentLoaded', () => {
  initTheme();
  loadConfig();
  loadCategories();
  loadTags();
  loadFiles();
  initDragDrop();
  initSearch();
  initContextMenu();
  initKeyboard();
  initResponsive();
});

// ─── Theme ────────────────────────────────────────────────────────────────────
function initTheme() {
  const saved = localStorage.getItem('fs-theme') || 'system';
  setTheme(saved);
}

function setTheme(theme) {
  localStorage.setItem('fs-theme', theme);
  let actual = theme;
  if (theme === 'system') {
    actual = window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
  }
  document.documentElement.setAttribute('data-theme', actual);
  document.querySelectorAll('.theme-btn').forEach(btn => {
    btn.classList.toggle('active', btn.dataset.themeValue === theme);
  });
}

window.matchMedia('(prefers-color-scheme: dark)').addEventListener('change', () => {
  if (localStorage.getItem('fs-theme') === 'system') setTheme('system');
});

// ─── Responsive Sidebar ──────────────────────────────────────────────────────
function initResponsive() {
  const sidebar = document.getElementById('sidebar');
  const overlay = document.getElementById('sidebarOverlay');
  
  // Auto-collapse on small screens
  function checkWidth() {
    if (window.innerWidth < 768) {
      sidebar.classList.add('collapsed');
      state.sidebarOpen = false;
    }
  }
  checkWidth();
  window.addEventListener('resize', checkWidth);
}

function toggleSidebar() {
  const sidebar = document.getElementById('sidebar');
  const overlay = document.getElementById('sidebarOverlay');
  state.sidebarOpen = !state.sidebarOpen;
  sidebar.classList.toggle('collapsed', !state.sidebarOpen);
  if (window.innerWidth < 768) {
    overlay.classList.toggle('active', state.sidebarOpen);
  }
}

function closeSidebar() {
  if (window.innerWidth < 768) {
    const sidebar = document.getElementById('sidebar');
    const overlay = document.getElementById('sidebarOverlay');
    state.sidebarOpen = false;
    sidebar.classList.add('collapsed');
    overlay.classList.remove('active');
  }
}

// ─── API Helpers ──────────────────────────────────────────────────────────────
async function api(method, url, body = null) {
  const opts = {
    method,
    headers: { 'Content-Type': 'application/json' },
  };
  if (body && method !== 'GET') {
    if (body instanceof FormData) {
      delete opts.headers['Content-Type'];
      opts.body = body;
    } else {
      opts.body = JSON.stringify(body);
    }
  }
  try {
    const res = await fetch(url, opts);
    return await res.json();
  } catch (e) {
    console.error('API Error:', e);
    toast('网络请求失败', 'error');
    return { success: false };
  }
}

// ─── Load Data ────────────────────────────────────────────────────────────────
async function loadCategories() {
  const data = await api('GET', '/api/categories');
  state.categories = data.categories || [];
  await loadCategoryCounts();
  renderCategories();
}

async function loadCategoryCounts() {
  const data = await api('GET', '/api/stats');
  state.categoryCounts = data.category_counts || {};
  state.totalFileCount = data.total_files || 0;
  state.uncategorizedCount = data.uncategorized_count || 0;
}

async function loadTags() {
  const data = await api('GET', '/api/tags');
  state.tags = data.tags || [];
  renderTags();
}

async function loadFiles() {
  const q = document.getElementById('searchInput').value;
  const sort = document.getElementById('sortSelect').value;
  const type = document.getElementById('typeFilter').value;

  let url = `/api/files?sort=${sort}&order=${state.sortOrder}`;
  if (q) url += `&q=${encodeURIComponent(q)}`;
  if (state.currentCategory) url += `&category=${state.currentCategory}`;
  if (state.currentTag) url += `&tag=${state.currentTag}`;
  if (type) url += `&type=${type}`;

  const data = await api('GET', url);
  state.files = data.files || [];
  renderFiles();
  updateToolbarInfo();
  renderCategories();
}

// ─── Render Categories ────────────────────────────────────────────────────────
function renderCategories() {
  const list = document.getElementById('categoryList');
  const counts = state.categoryCounts;

  let html = `
    <div class="sidebar-item ${!state.currentCategory ? 'active' : ''}"
         onclick="filterByCategory('')" draggable="false">
      <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" style="color:var(--text-tertiary)"><rect x="3" y="3" width="7" height="7"/><rect x="14" y="3" width="7" height="7"/><rect x="3" y="14" width="7" height="7"/><rect x="14" y="14" width="7" height="7"/></svg>
      全部
      <span class="item-count">${state.totalFileCount}</span>
    </div>
    <div class="sidebar-item ${state.currentCategory === '__uncategorized__' ? 'active' : ''}"
         onclick="filterByCategory('__uncategorized__')" draggable="false">
      <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" style="color:#6B7280"><path d="M22 19a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h5l2 3h9a2 2 0 0 1 2 2z"/></svg>
      未分类
      <span class="item-count">${state.uncategorizedCount}</span>
    </div>`;

  state.categories.forEach(cat => {
    const isActive = state.currentCategory === cat.id;
    html += `
      <div class="sidebar-item ${isActive ? 'active' : ''}"
           onclick="filterByCategory('${cat.id}')"
           oncontextmenu="showCategoryContext(event, '${cat.id}')"
           draggable="true"
           ondragstart="onCatDragStart(event,'${cat.id}')"
           ondragover="onCatDragOver(event)"
           ondrop="onCatDrop(event,'${cat.id}')">
        <span class="drag-handle" title="拖拽排序">⠿</span>
        <span class="color-dot" style="background:${cat.color}"></span>
        ${escHtml(cat.name)}
        <span class="item-count">${counts[cat.id] || 0}</span>
      </div>`;
  });

  list.innerHTML = html;
}

function filterByCategory(catId) {
  state.currentCategory = catId;
  state.selectedFiles.clear();
  closeSidebar();
  loadFiles();
  renderCategories();
}

// ─── Category Drag & Drop Reorder ────────────────────────────────────────────
function onCatDragStart(e, catId) {
  state.dragSourceCatId = catId;
  e.dataTransfer.effectAllowed = 'move';
  e.target.classList.add('dragging');
}

function onCatDragOver(e) {
  e.preventDefault();
  e.dataTransfer.dropEffect = 'move';
}

async function onCatDrop(e, targetId) {
  e.preventDefault();
  document.querySelectorAll('.sidebar-item.dragging').forEach(el => el.classList.remove('dragging'));
  if (!state.dragSourceCatId || state.dragSourceCatId === targetId) return;

  const cats = [...state.categories];
  const srcIdx = cats.findIndex(c => c.id === state.dragSourceCatId);
  const tgtIdx = cats.findIndex(c => c.id === targetId);
  if (srcIdx < 0 || tgtIdx < 0) return;

  const [moved] = cats.splice(srcIdx, 1);
  cats.splice(tgtIdx, 0, moved);
  await api('PUT', '/api/categories/reorder', { order: cats.map(c => c.id) });
  state.dragSourceCatId = null;
  loadCategories();
}

// ─── Category Context Menu ───────────────────────────────────────────────────
function showCategoryContext(e, catId) {
  e.preventDefault();
  e.stopPropagation();
  const menu = document.getElementById('contextMenu');
  menu.innerHTML = `
    <div class="context-menu-item" onclick="editCategory('${catId}')">
      <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M11 4H4a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7"/><path d="M18.5 2.5a2.121 2.121 0 0 1 3 3L12 15l-4 1 1-4 9.5-9.5z"/></svg>
      编辑分类
    </div>
    <div class="context-menu-item danger" onclick="deleteCategory('${catId}')">
      <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><polyline points="3 6 5 6 21 6"/><path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"/></svg>
      删除分类
    </div>`;
  showContextMenuAt(e.clientX, e.clientY);
}

// ─── Category CRUD ────────────────────────────────────────────────────────────
function showCategoryModal(catId = null) {
  document.getElementById('catEditId').value = catId || '';
  document.getElementById('catModalTitle').textContent = catId ? '编辑分类' : '添加分类';
  if (catId) {
    const cat = state.categories.find(c => c.id === catId);
    if (cat) {
      document.getElementById('catName').value = cat.name;
      document.getElementById('catKeywords').value = (cat.keywords || []).join(', ');
      state.catColor = cat.color;
    }
  } else {
    document.getElementById('catName').value = '';
    document.getElementById('catKeywords').value = '';
    state.catColor = '#3B82F6';
  }
  document.querySelectorAll('#catColorPicker .color-swatch').forEach(s => {
    s.classList.toggle('selected', s.dataset.color === state.catColor);
  });
  openModal('categoryModal');
  document.getElementById('catName').focus();
}

function selectCatColor(el) {
  document.querySelectorAll('#catColorPicker .color-swatch').forEach(s => s.classList.remove('selected'));
  el.classList.add('selected');
  state.catColor = el.dataset.color;
}

async function editCategory(catId) { hideContextMenu(); showCategoryModal(catId); }

async function saveCategory() {
  const id = document.getElementById('catEditId').value;
  const name = document.getElementById('catName').value.trim();
  const kwStr = document.getElementById('catKeywords').value.trim();
  const keywords = kwStr ? kwStr.split(/[,，]/).map(k => k.trim()).filter(Boolean) : [];
  if (!name) { toast('请输入分类名称', 'warning'); return; }

  if (id) {
    await api('PUT', `/api/categories/${id}`, { name, keywords, color: state.catColor });
  } else {
    await api('POST', '/api/categories', { name, keywords, color: state.catColor });
  }
  closeModal('categoryModal');
  loadCategories();
  loadFiles();
  toast(id ? '分类已更新' : '分类已添加', 'success');
}

async function deleteCategory(catId) {
  hideContextMenu();
  if (!confirm('确定要删除此分类吗？')) return;
  await api('DELETE', `/api/categories/${catId}`);
  if (state.currentCategory === catId) state.currentCategory = '';
  loadCategories();
  loadFiles();
  toast('分类已删除', 'success');
}

// ─── Render Tags ──────────────────────────────────────────────────────────────
function renderTags() {
  const list = document.getElementById('tagList');
  let html = '';
  state.tags.forEach(tag => {
    const isActive = state.currentTag === tag.id;
    html += `
      <span class="tag-pill ${isActive ? 'active' : ''}"
            style="background:${tag.color}20;color:${tag.color};border-color:${isActive ? tag.color : 'transparent'}"
            onclick="filterByTag('${tag.id}')"
            oncontextmenu="showTagContext(event, '${tag.id}')">
        ${escHtml(tag.name)}
      </span>`;
  });
  list.innerHTML = html;
}

function filterByTag(tagId) {
  state.currentTag = state.currentTag === tagId ? '' : tagId;
  state.selectedFiles.clear();
  loadFiles();
  renderTags();
}

// ─── Tag Context Menu ────────────────────────────────────────────────────────
function showTagContext(e, tagId) {
  e.preventDefault();
  e.stopPropagation();
  const menu = document.getElementById('contextMenu');
  menu.innerHTML = `
    <div class="context-menu-item" onclick="editTag('${tagId}')">
      <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M11 4H4a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7"/><path d="M18.5 2.5a2.121 2.121 0 0 1 3 3L12 15l-4 1 1-4 9.5-9.5z"/></svg>
      编辑标签
    </div>
    <div class="context-menu-item danger" onclick="deleteTag('${tagId}')">
      <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><polyline points="3 6 5 6 21 6"/><path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"/></svg>
      删除标签
    </div>`;
  showContextMenuAt(e.clientX, e.clientY);
}

// ─── Tag CRUD ─────────────────────────────────────────────────────────────────
function showTagModal(tagId = null) {
  document.getElementById('tagEditId').value = tagId || '';
  document.getElementById('tagModalTitle').textContent = tagId ? '编辑标签' : '添加标签';
  if (tagId) {
    const tag = state.tags.find(t => t.id === tagId);
    if (tag) {
      document.getElementById('tagName').value = tag.name;
      state.tagColor = tag.color;
    }
  } else {
    document.getElementById('tagName').value = '';
    state.tagColor = '#EF4444';
  }
  document.querySelectorAll('#tagColorPicker .color-swatch').forEach(s => {
    s.classList.toggle('selected', s.dataset.color === state.tagColor);
  });
  openModal('tagModal');
  document.getElementById('tagName').focus();
}

function selectTagColor(el) {
  document.querySelectorAll('#tagColorPicker .color-swatch').forEach(s => s.classList.remove('selected'));
  el.classList.add('selected');
  state.tagColor = el.dataset.color;
}

async function editTag(tagId) { hideContextMenu(); showTagModal(tagId); }

async function saveTag() {
  const id = document.getElementById('tagEditId').value;
  const name = document.getElementById('tagName').value.trim();
  if (!name) { toast('请输入标签名称', 'warning'); return; }
  if (id) {
    await api('PUT', `/api/tags/${id}`, { name, color: state.tagColor });
  } else {
    await api('POST', '/api/tags', { name, color: state.tagColor });
  }
  closeModal('tagModal');
  loadTags();
  loadFiles();
  toast(id ? '标签已更新' : '标签已添加', 'success');
}

async function deleteTag(tagId) {
  hideContextMenu();
  if (!confirm('确定要删除此标签吗？')) return;
  await api('DELETE', `/api/tags/${tagId}`);
  if (state.currentTag === tagId) state.currentTag = '';
  loadTags();
  loadFiles();
  toast('标签已删除', 'success');
}

// ─── Get Category Info Helpers ────────────────────────────────────────────────
function getFileCategories(file) {
  const ids = file.category_ids || [];
  return state.categories.filter(c => ids.includes(c.id));
}

function getCategoryBadgesHtml(file) {
  const cats = getFileCategories(file);
  if (cats.length === 0) {
    return '<span class="file-cat-badge" style="background:#6B728015;color:#6B7280">未分类</span>';
  }
  return cats.map(cat =>
    `<span class="file-cat-badge" style="background:${cat.color}15;color:${cat.color}"><span class="color-dot" style="background:${cat.color};width:6px;height:6px"></span>${escHtml(cat.name)}</span>`
  ).join('');
}

// ─── Render Files ─────────────────────────────────────────────────────────────
function renderFiles() {
  const empty = document.getElementById('emptyState');
  const grid = document.getElementById('fileGrid');
  const list = document.getElementById('fileList');

  // Filter by uncategorized if needed
  let displayFiles = state.files;
  if (state.currentCategory === '__uncategorized__') {
    displayFiles = state.files.filter(f => !f.category_ids || f.category_ids.length === 0);
  }

  if (displayFiles.length === 0) {
    empty.style.display = 'flex';
    grid.style.display = 'none';
    list.style.display = 'none';
    return;
  }

  empty.style.display = 'none';
  if (state.currentView === 'card') {
    grid.style.display = 'grid';
    list.style.display = 'none';
    renderCardView(displayFiles);
  } else {
    grid.style.display = 'none';
    list.style.display = 'flex';
    renderListView(displayFiles);
  }
  updateToolbarInfo();
  syncListSelectAll();
}

function renderCardView(files) {
  const grid = document.getElementById('fileGrid');
  let html = '';

  files.forEach(f => {
    const sel = state.selectedFiles.has(f.id);
    const tags = state.tags.filter(t => (f.tags || []).includes(t.id));
    const isFolder = f.is_folder;
    const metaBadge = isFolder
      ? `<span class="file-type-badge folder">📁 ${f.file_count} 个文件</span>`
      : `<span class="file-type-badge ${f.file_type}">${f.ext.toUpperCase() || '?'}</span>`;
    const metaSize = isFolder ? `共 ${f.size_str}` : f.size_str;

    html += `
      <div class="file-card ${sel ? 'selected' : ''} ${isFolder ? 'folder-card' : ''}"
           onclick="toggleSelectFile(${f.id}, event)"
           ondblclick="${isFolder ? `openFileFolderById(${f.id})` : `openFile(${f.id})`}"
           oncontextmenu="showFileContext(event, ${f.id})">
        <div class="file-card-thumb ${isFolder ? 'folder-thumb' : ''}">
          ${f.thumbnail
            ? `<img src="/api/thumbnails/${f.thumbnail}" alt="${escHtml(f.name)}" loading="lazy">`
            : getTypeIcon(f.file_type, f.ext)
          }
          ${isFolder ? `<span class="folder-file-count">${f.file_count}</span>` : ''}
          <div class="select-check" onclick="toggleCheckbox(${f.id}, event)">
            ${sel ? '<svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3"><polyline points="20 6 9 17 4 12"/></svg>' : ''}
          </div>
        </div>
        <div class="file-card-info">
          <div class="file-card-name" title="${escHtml(f.name)}">${escHtml(f.name)}</div>
          <div class="file-card-meta">
            ${metaBadge}
            <span>${metaSize}</span>
          </div>
          <div class="file-card-categories">${getCategoryBadgesHtml(f)}</div>
          ${tags.length ? `<div class="file-card-tags">${tags.map(t => `<span class="tag-pill" style="background:${t.color}20;color:${t.color};font-size:10px;padding:1px 6px">${escHtml(t.name)}</span>`).join('')}</div>` : ''}
        </div>
      </div>`;
  });

  grid.innerHTML = html;
}

function renderListView(files) {
  const body = document.getElementById('fileListBody');
  let html = '';

  files.forEach(f => {
    const sel = state.selectedFiles.has(f.id);
    const tags = state.tags.filter(t => (f.tags || []).includes(t.id));
    const modDate = f.date_modified ? new Date(f.date_modified).toLocaleDateString('zh-CN') : '-';
    const isFolder = f.is_folder;
    const typeBadge = isFolder
      ? `<span class="file-type-badge folder">📁 ${f.file_count}个文件</span>`
      : `<span class="file-type-badge ${f.file_type}">${f.ext.toUpperCase() || '?'}</span>`;
    const sizeText = isFolder ? `共 ${f.size_str}` : f.size_str;
    const dblClick = isFolder ? `openFileFolderById(${f.id})` : `openFile(${f.id})`;

    html += `
      <div class="file-list-row ${sel ? 'selected' : ''} ${isFolder ? 'folder-row' : ''}"
           onclick="toggleSelectFile(${f.id}, event)"
           ondblclick="${dblClick}"
           oncontextmenu="showFileContext(event, ${f.id})">
        <div class="checkbox-wrapper" onclick="event.stopPropagation();toggleCheckbox(${f.id}, event)">
          <input type="checkbox" ${sel ? 'checked' : ''} onclick="event.stopPropagation();toggleCheckbox(${f.id}, event)">
        </div>
        <div class="file-name">
          <svg class="file-icon" viewBox="0 0 24 24" fill="none" stroke="${getTypeColor(f.file_type)}" stroke-width="2">${getTypePath(f.file_type)}</svg>
          <span title="${escHtml(f.name)}">${escHtml(f.name)}</span>
        </div>
        <div style="color:var(--text-secondary)">${sizeText}</div>
        <div>${typeBadge}</div>
        <div class="file-list-categories">${getCategoryBadgesHtml(f)}</div>
        <div style="color:var(--text-tertiary);font-size:12px">${modDate}</div>
        <div>${tags.map(t => `<span class="tag-pill" style="background:${t.color}20;color:${t.color};font-size:10px;padding:1px 5px">${escHtml(t.name)}</span>`).join(' ')}</div>
      </div>`;
  });

  body.innerHTML = html;
}

// ─── File Type Icons ──────────────────────────────────────────────────────────
function getTypeIcon(type, ext) {
  const color = getTypeColor(type);
  return `<svg class="file-type-icon" viewBox="0 0 24 24" fill="none" stroke="${color}" stroke-width="1.5">${getTypePath(type)}</svg>`;
}

function getTypeColor(type) {
  const map = { document: '#3B82F6', image: '#10B981', video: '#F59E0B', audio: '#EF4444', archive: '#8B5CF6', code: '#EC4899', other: '#6B7280', folder: '#F59E0B' };
  return map[type] || map.other;
}

function getTypePath(type) {
  const paths = {
    document: '<path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><polyline points="14 2 14 8 20 8"/><line x1="16" y1="13" x2="8" y2="13"/><line x1="16" y1="17" x2="8" y2="17"/>',
    image: '<rect x="3" y="3" width="18" height="18" rx="2" ry="2"/><circle cx="8.5" cy="8.5" r="1.5"/><polyline points="21 15 16 10 5 21"/>',
    video: '<polygon points="23 7 16 12 23 17 23 7"/><rect x="1" y="5" width="15" height="14" rx="2" ry="2"/>',
    audio: '<path d="M9 18V5l12-2v13"/><circle cx="6" cy="18" r="3"/><circle cx="18" cy="16" r="3"/>',
    archive: '<path d="M21 8v13H3V8"/><path d="M1 3h22v5H1z"/><path d="M10 12h4"/>',
    code: '<polyline points="16 18 22 12 16 6"/><polyline points="8 6 2 12 8 18"/>',
    other: '<path d="M13 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V9z"/><polyline points="13 2 13 9 20 9"/>',
    folder: '<path d="M22 19a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h5l2 3h9a2 2 0 0 1 2 2z"/>',
  };
  return paths[type] || paths.other;
}

// ─── View Toggle ──────────────────────────────────────────────────────────────
function setView(view) {
  state.currentView = view;
  document.querySelectorAll('.view-toggle-btn').forEach(btn => {
    btn.classList.toggle('active', btn.dataset.view === view);
  });
  renderFiles();
}

// ─── Sort Order ───────────────────────────────────────────────────────────────
function toggleSortOrder() {
  state.sortOrder = state.sortOrder === 'desc' ? 'asc' : 'desc';
  const btn = document.getElementById('sortOrderBtn');
  btn.style.transform = state.sortOrder === 'asc' ? 'rotate(180deg)' : '';
  btn.style.transition = 'transform 0.3s ease';
  loadFiles();
}

// ─── File Selection (Enhanced Multi-Select) ──────────────────────────────────
function toggleSelectFile(id, event) {
  if (event && (event.ctrlKey || event.metaKey)) {
    // Ctrl+click: toggle individual
    if (state.selectedFiles.has(id)) {
      state.selectedFiles.delete(id);
    } else {
      state.selectedFiles.add(id);
    }
  } else if (event && event.shiftKey && state.lastSelectedId !== null) {
    // Shift+click: range select
    const ids = state.files.map(f => f.id);
    const lastIdx = ids.indexOf(state.lastSelectedId);
    const curIdx = ids.indexOf(id);
    if (lastIdx >= 0 && curIdx >= 0) {
      const [start, end] = lastIdx < curIdx ? [lastIdx, curIdx] : [curIdx, lastIdx];
      for (let i = start; i <= end; i++) {
        state.selectedFiles.add(ids[i]);
      }
    }
  } else {
    // Normal click: select only this file
    state.selectedFiles.clear();
    state.selectedFiles.add(id);
    state.lastSelectedId = id;
  }
  renderFiles();
  updateToolbarInfo();
  syncListSelectAll();
}

function toggleCheckbox(id, event) {
  // Checkbox click always toggles — no need for Ctrl
  if (event) event.stopPropagation();
  if (state.selectedFiles.has(id)) {
    state.selectedFiles.delete(id);
  } else {
    state.selectedFiles.add(id);
  }
  state.lastSelectedId = id;
  renderFiles();
  updateToolbarInfo();
  syncListSelectAll();
}

function selectAllFiles() {
  state.files.forEach(f => state.selectedFiles.add(f.id));
  renderFiles();
  updateToolbarInfo();
  syncListSelectAll();
}

function deselectAllFiles() {
  state.selectedFiles.clear();
  state.lastSelectedId = null;
  renderFiles();
  updateToolbarInfo();
  syncListSelectAll();
}

function toggleListSelectAll(checkbox) {
  if (checkbox.checked) {
    selectAllFiles();
  } else {
    deselectAllFiles();
  }
}

function syncListSelectAll() {
  const cb = document.getElementById('listSelectAll');
  if (!cb) return;
  if (state.files.length === 0) {
    cb.checked = false;
    cb.indeterminate = false;
  } else if (state.selectedFiles.size === 0) {
    cb.checked = false;
    cb.indeterminate = false;
  } else if (state.selectedFiles.size === state.files.length) {
    cb.checked = true;
    cb.indeterminate = false;
  } else {
    cb.checked = false;
    cb.indeterminate = true;
  }
}

// ─── File Context Menu (with multi-category assign) ──────────────────────────
function showFileContext(e, fileId) {
  e.preventDefault();
  e.stopPropagation();

  if (!state.selectedFiles.has(fileId)) {
    state.selectedFiles.clear();
    state.selectedFiles.add(fileId);
    state.lastSelectedId = fileId;
    renderFiles();
  }

  const menu = document.getElementById('contextMenu');
  menu.innerHTML = `
    <div class="context-menu-item" onclick="openSelectedFile()">
      <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6"/><polyline points="15 3 21 3 21 9"/><line x1="10" y1="14" x2="21" y2="3"/></svg>
      打开文件
    </div>
    <div class="context-menu-item" onclick="openFileFolder()">
      <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M22 19a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h5l2 3h9a2 2 0 0 1 2 2z"/></svg>
      打开所在文件夹
    </div>
    <div class="context-menu-item" onclick="showRenameModal()">
      <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M11 4H4a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7"/><path d="M18.5 2.5a2.121 2.121 0 0 1 3 3L12 15l-4 1 1-4 9.5-9.5z"/></svg>
      重命名
    </div>
    <div class="context-menu-item" onclick="showCategoryAssignModal()">
      <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M22 19a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h5l2 3h9a2 2 0 0 1 2 2z"/></svg>
      选择分类
    </div>
    <div class="context-menu-item" onclick="showTagAssignMenu()">
      <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M20.59 13.41l-7.17 7.17a2 2 0 0 1-2.83 0L2 12V2h10l8.59 8.59a2 2 0 0 1 0 2.82z"/><line x1="7" y1="7" x2="7.01" y2="7"/></svg>
      管理标签
    </div>
    <div class="context-menu-divider"></div>
    <div class="context-menu-item danger" onclick="deleteSelectedFiles()">
      <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><polyline points="3 6 5 6 21 6"/><path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"/></svg>
      删除
    </div>`;

  showContextMenuAt(e.clientX, e.clientY);
}

function showContextMenuAt(x, y) {
  const menu = document.getElementById('contextMenu');
  menu.style.left = x + 'px';
  menu.style.top = y + 'px';
  menu.classList.add('active');
  requestAnimationFrame(() => {
    const rect = menu.getBoundingClientRect();
    if (rect.right > window.innerWidth) menu.style.left = (x - rect.width) + 'px';
    if (rect.bottom > window.innerHeight) menu.style.top = (y - rect.height) + 'px';
  });
}

function hideContextMenu() {
  document.getElementById('contextMenu').classList.remove('active');
}

// ─── File Actions ─────────────────────────────────────────────────────────────
async function openFile(id) {
  await api('POST', `/api/files/${id}/open`);
}

async function openSelectedFile() {
  hideContextMenu();
  const ids = [...state.selectedFiles];
  if (ids.length > 0) await openFile(ids[0]);
}

async function deleteSelectedFiles() {
  hideContextMenu();
  const ids = [...state.selectedFiles];
  if (ids.length === 0) return;
  if (!confirm(`确定要删除 ${ids.length} 个文件吗？`)) return;
  if (ids.length === 1) {
    await api('DELETE', `/api/files/${ids[0]}`);
  } else {
    await api('POST', '/api/files/batch-delete', { ids });
  }
  state.selectedFiles.clear();
  loadFiles();
  loadCategories();
  toast(`已删除 ${ids.length} 个文件`, 'success');
}

// ─── Category Assign Modal (Multi-Select Categories) ─────────────────────────
function showCategoryAssignModal() {
  hideContextMenu();
  const ids = [...state.selectedFiles];
  if (ids.length === 0) { toast('请先选择文件', 'warning'); return; }

  // Get current categories of first selected file
  const firstFile = state.files.find(f => f.id === ids[0]);
  const currentCats = new Set(firstFile ? (firstFile.category_ids || []) : []);

  const body = document.getElementById('catAssignBody');
  let html = '<p style="font-size:13px;color:var(--text-secondary);margin-bottom:12px">选择文件所属的分类（可多选）：</p>';
  state.categories.forEach(cat => {
    const checked = currentCats.has(cat.id) ? 'checked' : '';
    html += `
      <label style="display:flex;align-items:center;gap:8px;padding:8px 0;cursor:pointer">
        <input type="checkbox" class="cat-assign-check" value="${cat.id}" ${checked} style="accent-color:${cat.color}">
        <span class="color-dot" style="background:${cat.color}"></span>
        <span style="color:var(--text-primary)">${escHtml(cat.name)}</span>
      </label>`;
  });

  body.innerHTML = html;
  openModal('catAssignModal');
}

async function saveFileCategories() {
  const ids = [...state.selectedFiles];
  const checked = [...document.querySelectorAll('.cat-assign-check:checked')].map(el => el.value);

  const result = await api('POST', '/api/files/batch-categorize', {
    ids,
    category_ids: checked,
    mode: 'replace'
  });

  closeModal('catAssignModal');
  if (result.success) {
    loadFiles();
    loadCategories();
    toast('分类已更新', 'success');
  }
}

// ─── Rename ───────────────────────────────────────────────────────────────────
function showRenameModal() {
  hideContextMenu();
  const ids = [...state.selectedFiles];
  if (ids.length === 0) { toast('请先选择文件', 'warning'); return; }

  if (ids.length === 1) {
    const f = state.files.find(f => f.id === ids[0]);
    if (f) {
      const newName = prompt('输入新文件名:', f.name);
      if (newName && newName !== f.name) {
        api('PUT', `/api/files/${f.id}`, { name: newName }).then(() => {
          loadFiles();
          toast('文件已重命名', 'success');
        });
      }
      return;
    }
  }
  document.getElementById('renameCount').textContent = ids.length;
  setRenameMode('pattern');
  openModal('renameModal');
}

function setRenameMode(mode) {
  state.renameMode = mode;
  document.getElementById('renamePatternFields').style.display = mode === 'pattern' ? 'block' : 'none';
  document.getElementById('renameAutoFields').style.display = mode === 'auto' ? 'block' : 'none';
  document.getElementById('renameModePattern').style.cssText = mode === 'pattern' ? 'background:var(--accent-light);color:var(--accent)' : '';
  document.getElementById('renameModeAuto').style.cssText = mode === 'auto' ? 'background:var(--accent-light);color:var(--accent)' : '';
}

function setAutoFormat(fmt) {
  state.autoFormat = fmt;
  document.getElementById('autoFmtYm').style.cssText = fmt === 'ym' ? 'background:var(--accent-light);color:var(--accent)' : '';
  document.getElementById('autoFmtYmd').style.cssText = fmt === 'ymd' ? 'background:var(--accent-light);color:var(--accent)' : '';
}

async function executeBatchRename() {
  const ids = [...state.selectedFiles];
  if (ids.length === 0) return;
  let result;
  if (state.renameMode === 'pattern') {
    const pattern = document.getElementById('renamePattern').value;
    const startNum = parseInt(document.getElementById('renameStartNum').value) || 1;
    result = await api('POST', '/api/files/batch-rename', { ids, pattern, start_num: startNum });
  } else {
    result = await api('POST', '/api/files/auto-rename', { ids, format: state.autoFormat });
  }
  closeModal('renameModal');
  if (result.success) {
    loadFiles();
    toast(`已重命名 ${result.renamed} 个文件`, 'success');
  }
}

function showBatchRename() {
  const ids = [...state.selectedFiles];
  if (ids.length === 0) { toast('请先选择要重命名的文件', 'warning'); return; }
  document.getElementById('renameCount').textContent = ids.length;
  setRenameMode('pattern');
  openModal('renameModal');
}

// ─── Tag Assign ───────────────────────────────────────────────────────────────
function showTagAssignMenu() {
  hideContextMenu();
  const ids = [...state.selectedFiles];
  if (ids.length === 0) { toast('请先选择文件', 'warning'); return; }

  const body = document.getElementById('tagAssignBody');
  const firstFile = state.files.find(f => f.id === ids[0]);
  const currentTags = new Set(firstFile ? (firstFile.tags || []) : []);

  let html = '<p style="font-size:13px;color:var(--text-secondary);margin-bottom:12px">选择要应用的标签：</p>';
  state.tags.forEach(tag => {
    const checked = currentTags.has(tag.id) ? 'checked' : '';
    html += `
      <label style="display:flex;align-items:center;gap:8px;padding:8px 0;cursor:pointer">
        <input type="checkbox" class="tag-assign-check" value="${tag.id}" ${checked} style="accent-color:${tag.color}">
        <span class="tag-pill" style="background:${tag.color}20;color:${tag.color}">${escHtml(tag.name)}</span>
      </label>`;
  });
  body.innerHTML = html;
  openModal('tagAssignModal');
}

async function saveFileTags() {
  const ids = [...state.selectedFiles];
  const checked = [...document.querySelectorAll('.tag-assign-check:checked')].map(el => el.value);
  for (const id of ids) {
    await api('PUT', `/api/files/${id}`, { tags: checked });
  }
  closeModal('tagAssignModal');
  loadFiles();
  toast('标签已更新', 'success');
}

// ─── Config / Settings ────────────────────────────────────────────────────────
async function loadConfig() {
  const data = await api('GET', '/api/config');
  state.config = data;
}

async function showSettingsModal() {
  await loadConfig();
  document.getElementById('settingsStoragePath').value = state.config.storage_path || '';
  document.getElementById('settingsCopyToStorage').checked = state.config.import_copy_to_storage !== false;
  document.getElementById('settingsAutoClassify').checked = state.config.auto_classify !== false;
  document.getElementById('settingsAutoOrganize').checked = state.config.auto_organize_folders !== false;
  document.getElementById('settingsStorageCount').textContent = state.config.storage_file_count ?? '-';
  document.getElementById('settingsStorageSize').textContent = state.config.storage_total_size ?? '-';
  openModal('settingsModal');
}

async function pickSettingsStoragePath() {
  const data = await api('POST', '/api/pick-folder');
  if (data.path) document.getElementById('settingsStoragePath').value = data.path;
}

async function saveSettings() {
  const storagePath = document.getElementById('settingsStoragePath').value.trim();
  const copyToStorage = document.getElementById('settingsCopyToStorage').checked;
  const autoClassify = document.getElementById('settingsAutoClassify').checked;
  const autoOrganize = document.getElementById('settingsAutoOrganize').checked;

  if (!storagePath) { toast('请设置存储路径', 'warning'); return; }

  const result = await api('PUT', '/api/config', {
    storage_path: storagePath,
    import_copy_to_storage: copyToStorage,
    auto_classify: autoClassify,
    auto_organize_folders: autoOrganize,
  });

  if (result.success) {
    state.config = result.config;
    closeModal('settingsModal');
    toast('设置已保存', 'success');
  } else {
    toast(result.error || '保存失败', 'error');
  }
}

async function openStorageFolder() { await api('POST', '/api/open-folder', {}); }

async function openDataFolder() {
  await fetch('/api/open-folder', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ path: '__data_dir__' })
  });
}

async function openFileFolder() {
  hideContextMenu();
  const ids = [...state.selectedFiles];
  if (ids.length === 0) return;
  await api('POST', '/api/open-file-folder', { file_id: ids[0] });
}

async function openFileFolderById(id) {
  await api('POST', '/api/open-file-folder', { file_id: id });
}

// ─── Auto Classify ────────────────────────────────────────────────────────────
async function classifyAll() {
  const result = await api('POST', '/api/classify');
  if (result.success) {
    loadFiles();
    loadCategories();
    toast(`已自动分类 ${result.classified} 个文件`, 'success');
  }
}

// ─── Duplicate Detection ─────────────────────────────────────────────────────
async function showDuplicates() {
  openModal('duplicateModal');
  document.getElementById('deleteDupBtn').style.display = 'none';
  document.getElementById('duplicateBody').innerHTML = `
    <div class="loading-overlay"><div class="spinner"></div><p>正在检测重复文件...</p></div>`;

  const data = await api('GET', '/api/files/duplicates');
  const dups = data.duplicates || {};

  if (Object.keys(dups).length === 0) {
    document.getElementById('duplicateBody').innerHTML = `
      <div style="text-align:center;padding:32px;color:var(--text-tertiary)">
        <svg width="48" height="48" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" style="margin-bottom:12px"><path d="M22 11.08V12a10 10 0 1 1-5.93-9.14"/><polyline points="22 4 12 14.01 9 11.01"/></svg>
        <p>没有发现重复文件！</p>
      </div>`;
    return;
  }

  document.getElementById('deleteDupBtn').style.display = 'inline-flex';
  let html = `<p style="font-size:13px;color:var(--text-secondary);margin-bottom:16px">
    发现 ${data.groups} 组重复文件，共 ${data.total_duplicates} 个文件</p>`;

  let groupIdx = 0;
  for (const [hash, files] of Object.entries(dups)) {
    html += `
      <div class="dup-group">
        <div class="dup-group-header">
          <span>重复组 ${++groupIdx}</span>
          <span class="hash">${hash}</span>
          <span style="margin-left:auto">${files.length} 个文件</span>
        </div>
        <div class="dup-group-files">`;
    files.forEach((f, i) => {
      html += `
          <div class="dup-file-row">
            <input type="radio" name="dup_${hash}" value="${f.id}" class="keep-check" ${i === 0 ? 'checked' : ''}>
            <span style="flex:1;overflow:hidden;text-overflow:ellipsis;white-space:nowrap" title="${escHtml(f.path)}">${escHtml(f.name)}</span>
            <span style="color:var(--text-tertiary);font-size:12px">${f.size_str}</span>
          </div>`;
    });
    html += `</div></div>`;
  }
  document.getElementById('duplicateBody').innerHTML = html;
}

async function deleteDuplicates() {
  const keepIds = [];
  document.querySelectorAll('.keep-check:checked').forEach(el => keepIds.push(parseInt(el.value)));
  if (keepIds.length === 0) return;
  if (!confirm('确定要删除重复文件（保留选中的文件）吗？')) return;

  const result = await api('POST', '/api/files/duplicates/delete', { keep_ids: keepIds });
  if (result.success) {
    closeModal('duplicateModal');
    loadFiles();
    loadCategories();
    toast(`已删除 ${result.deleted} 个重复文件`, 'success');
  }
}

// ─── Template Import/Export ───────────────────────────────────────────────────
function showTemplateModal() {
  document.getElementById('templateJson').value = '';
  setTemplateMode('replace');
  openModal('templateModal');
}

function setTemplateMode(mode) {
  state.templateMode = mode;
  document.getElementById('tplModeReplace').style.cssText = mode === 'replace' ? 'background:var(--accent-light);color:var(--accent)' : '';
  document.getElementById('tplModeMerge').style.cssText = mode === 'merge' ? 'background:var(--accent-light);color:var(--accent)' : '';
}

async function exportTemplate() {
  const data = await api('GET', '/api/templates/export');
  const json = JSON.stringify(data, null, 2);
  document.getElementById('templateJson').value = json;
  const blob = new Blob([json], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `filesorter-template-${new Date().toISOString().slice(0, 10)}.json`;
  a.click();
  URL.revokeObjectURL(url);
  toast('模板已导出', 'success');
}

async function importTemplate() {
  const input = document.createElement('input');
  input.type = 'file';
  input.accept = '.json';
  input.onchange = async (e) => {
    const file = e.target.files[0];
    if (!file) return;
    const text = await file.text();
    document.getElementById('templateJson').value = text;
    toast('模板文件已加载，点击"导入"按钮应用', 'info');
  };
  input.click();
}

async function importTemplateFromJson() {
  const jsonStr = document.getElementById('templateJson').value.trim();
  if (!jsonStr) { toast('请先输入或导入模板 JSON', 'warning'); return; }
  try {
    const raw = JSON.parse(jsonStr);
    const template = normalizeTemplate(raw);
    const result = await api('POST', '/api/templates/import', { template, mode: state.templateMode });
    if (result.success) {
      closeModal('templateModal');
      loadCategories();
      loadTags();
      loadFiles();
      toast(`模板已导入（${template.categories.length} 个分类）`, 'success');
    }
  } catch (e) {
    toast('JSON 格式错误: ' + e.message, 'error');
  }
}

function normalizeTemplate(raw) {
  // Already FileSorter Pro format
  if (raw.categories && raw.categories.length > 0 && raw.categories[0].id) {
    return raw;
  }

  // FileVault / external format: { categories: [{ name, autoClassifyKeywords, colorHex, sortOrder }] }
  if (raw.categories && Array.isArray(raw.categories)) {
    const cats = raw.categories
      .sort((a, b) => (a.sortOrder || 0) - (b.sortOrder || 0))
      .map((c, i) => ({
        id: `cat_${i + 1}`,
        name: c.name || '未命名',
        keywords: (c.autoClassifyKeywords || c.keywords || '')
          .split(/[,，]/)
          .map(k => k.trim())
          .filter(k => k),
        color: c.colorHex || c.color || '#3B82F6',
        order: c.sortOrder !== undefined ? c.sortOrder : i
      }));

    return {
      version: '1.0',
      categories: cats,
      tags: raw.tags || []
    };
  }

  return raw;
}

// ─── File Import ──────────────────────────────────────────────────────────────
function showImportModal() { openModal('importModal'); }

async function pickFiles() {
  const data = await api('POST', '/api/pick-files');
  if (data.paths && data.paths.length > 0) await importPaths(data.paths);
}

async function pickFolder() {
  const data = await api('POST', '/api/pick-folder');
  if (data.path) await importPaths([data.path]);
}

async function pickFolderUnit() {
  const data = await api('POST', '/api/pick-folder');
  if (data.path) {
    document.getElementById('importProgress').style.display = 'block';
    document.getElementById('importProgressText').textContent = '导入文件夹中...';
    document.getElementById('importProgressBar').style.width = '30%';
    const result = await api('POST', '/api/files/import-folder-unit', { path: data.path });
    document.getElementById('importProgressBar').style.width = '100%';
    document.getElementById('importProgressText').textContent = `成功导入文件夹`;
    setTimeout(() => {
      document.getElementById('importProgress').style.display = 'none';
      document.getElementById('importProgressBar').style.width = '0%';
      closeModal('importModal');
      loadFiles();
      loadCategories();
      toast(`已导入文件夹「${result.folder?.name || ''}」`, 'success');
    }, 1000);
  }
}

async function importPaths(paths) {
  document.getElementById('importProgress').style.display = 'block';
  document.getElementById('importProgressText').textContent = '导入中...';
  document.getElementById('importProgressBar').style.width = '30%';
  const result = await api('POST', '/api/files/import-path', { paths });
  document.getElementById('importProgressBar').style.width = '100%';
  document.getElementById('importProgressText').textContent = `成功导入 ${result.imported} 个文件`;
  setTimeout(() => {
    document.getElementById('importProgress').style.display = 'none';
    document.getElementById('importProgressBar').style.width = '0%';
    closeModal('importModal');
    loadFiles();
    loadCategories();
    toast(`已导入 ${result.imported} 个文件`, 'success');
  }, 1000);
}

function handleFileInput(input) {
  if (input.files.length > 0) uploadFiles(input.files);
  input.value = '';
}

async function uploadFiles(fileList) {
  const formData = new FormData();
  for (const f of fileList) formData.append('files', f);

  document.getElementById('importProgress').style.display = 'block';
  document.getElementById('importProgressText').textContent = '上传中...';
  document.getElementById('importProgressBar').style.width = '30%';

  try {
    const res = await fetch('/api/files/import', { method: 'POST', body: formData });
    const result = await res.json();
    document.getElementById('importProgressBar').style.width = '100%';
    document.getElementById('importProgressText').textContent = `成功导入 ${result.imported} 个文件`;
    setTimeout(() => {
      document.getElementById('importProgress').style.display = 'none';
      document.getElementById('importProgressBar').style.width = '0%';
      closeModal('importModal');
      loadFiles();
      loadCategories();
      toast(`已导入 ${result.imported} 个文件`, 'success');
    }, 1000);
  } catch (e) {
    toast('文件导入失败', 'error');
    document.getElementById('importProgress').style.display = 'none';
  }
}

// ─── Drag & Drop ─────────────────────────────────────────────────────────────
function initDragDrop() {
  const overlay = document.getElementById('dropZoneOverlay');
  let dragCounter = 0;

  document.addEventListener('dragenter', (e) => { e.preventDefault(); dragCounter++; overlay.classList.add('active'); });
  document.addEventListener('dragleave', (e) => { e.preventDefault(); dragCounter--; if (dragCounter <= 0) { dragCounter = 0; overlay.classList.remove('active'); } });
  document.addEventListener('dragover', (e) => { e.preventDefault(); });
  document.addEventListener('drop', (e) => {
    e.preventDefault(); dragCounter = 0; overlay.classList.remove('active');
    if (e.dataTransfer.files.length > 0) uploadFiles(e.dataTransfer.files);
  });
}

function handleSidebarDrop(e) { e.preventDefault(); e.stopPropagation(); e.currentTarget.classList.remove('drag-over'); if (e.dataTransfer.files.length > 0) uploadFiles(e.dataTransfer.files); }
function handleModalDrop(e) { e.preventDefault(); e.stopPropagation(); e.currentTarget.classList.remove('drag-over'); if (e.dataTransfer.files.length > 0) uploadFiles(e.dataTransfer.files); }

// ─── Search ───────────────────────────────────────────────────────────────────
function initSearch() {
  let timeout;
  document.getElementById('searchInput').addEventListener('input', () => {
    clearTimeout(timeout);
    timeout = setTimeout(() => loadFiles(), 300);
  });
}

// ─── Context Menu Init ────────────────────────────────────────────────────────
function initContextMenu() {
  document.addEventListener('click', (e) => {
    if (!e.target.closest('.context-menu')) hideContextMenu();
  });
}

// ─── Keyboard Shortcuts ──────────────────────────────────────────────────────
function initKeyboard() {
  document.addEventListener('keydown', (e) => {
    if ((e.ctrlKey || e.metaKey) && e.key === 'a') { e.preventDefault(); selectAllFiles(); }
    if (e.key === 'Delete' && state.selectedFiles.size > 0) deleteSelectedFiles();
    if (e.key === 'Escape') {
      hideContextMenu();
      // Don't close modals on Escape — user must explicitly click Save or Cancel
      if (state.selectedFiles.size > 0) {
        state.selectedFiles.clear();
        state.lastSelectedId = null;
        renderFiles();
        updateToolbarInfo();
      }
    }
  });
}

// ─── Modal Helpers ────────────────────────────────────────────────────────────
function openModal(id) { document.getElementById(id).classList.add('active'); }
function closeModal(id) { document.getElementById(id).classList.remove('active'); }

// ─── Toolbar Info ─────────────────────────────────────────────────────────────
function updateToolbarInfo() {
  const total = state.files.length;
  const selected = state.selectedFiles.size;
  let info = `${total} 个文件`;
  if (selected > 0) info += ` · 已选 ${selected} 个`;
  document.getElementById('toolbarInfo').textContent = info;

  // Multi-select action bar
  const bar = document.getElementById('multiSelectBar');
  const countEl = document.getElementById('selectCount');
  if (selected > 0) {
    bar.classList.add('active');
    countEl.textContent = `已选 ${selected} 个文件`;
  } else {
    bar.classList.remove('active');
  }
}

// ─── Toast ────────────────────────────────────────────────────────────────────
function toast(message, type = 'info') {
  const container = document.getElementById('toastContainer');
  const el = document.createElement('div');
  el.className = `toast ${type}`;
  const icons = {
    success: '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M22 11.08V12a10 10 0 1 1-5.93-9.14"/><polyline points="22 4 12 14.01 9 11.01"/></svg>',
    error: '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="12" cy="12" r="10"/><line x1="15" y1="9" x2="9" y2="15"/><line x1="9" y1="9" x2="15" y2="15"/></svg>',
    warning: '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M10.29 3.86L1.82 18a2 2 0 0 0 1.71 3h16.94a2 2 0 0 0 1.71-3L13.71 3.86a2 2 0 0 0-3.42 0z"/><line x1="12" y1="9" x2="12" y2="13"/><line x1="12" y1="17" x2="12.01" y2="17"/></svg>',
    info: '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="12" cy="12" r="10"/><line x1="12" y1="16" x2="12" y2="12"/><line x1="12" y1="8" x2="12.01" y2="8"/></svg>',
  };
  el.innerHTML = `${icons[type] || icons.info}<span>${escHtml(message)}</span>`;
  container.appendChild(el);
  setTimeout(() => {
    el.style.opacity = '0';
    el.style.transform = 'translateX(100%)';
    el.style.transition = 'all 0.3s ease';
    setTimeout(() => el.remove(), 300);
  }, 3000);
}

// ─── Organize / Archive ──────────────────────────────────────────────────────
state.organizeMode = 'copy';
state.organizeScope = 'all';

function showOrganizeModal() {
  state.organizeMode = 'copy';
  state.organizeScope = 'all';
  document.getElementById('organizeTargetDir').value = '';
  document.getElementById('organizePreview').style.display = 'none';
  setOrganizeMode('copy');
  setOrganizeScope('all');
  updateOrganizePreview();
  openModal('organizeModal');
}

async function pickOrganizeDir() {
  const data = await api('POST', '/api/pick-folder');
  if (data.path) { document.getElementById('organizeTargetDir').value = data.path; updateOrganizePreview(); }
}

function setOrganizeMode(mode) {
  state.organizeMode = mode;
  document.getElementById('organizeModeCopy').style.cssText = mode === 'copy' ? 'background:var(--accent-light);color:var(--accent)' : '';
  document.getElementById('organizeModeMove').style.cssText = mode === 'move' ? 'background:var(--accent-light);color:var(--accent)' : '';
}

function setOrganizeScope(scope) {
  state.organizeScope = scope;
  document.getElementById('organizeScopeAll').style.cssText = scope === 'all' ? 'background:var(--accent-light);color:var(--accent)' : '';
  document.getElementById('organizeScopeSelected').style.cssText = scope === 'selected' ? 'background:var(--accent-light);color:var(--accent)' : '';
  updateOrganizePreview();
}

function updateOrganizePreview() {
  const preview = document.getElementById('organizePreview');
  const content = document.getElementById('organizePreviewContent');
  const files = state.organizeScope === 'selected'
    ? state.files.filter(f => state.selectedFiles.has(f.id))
    : state.files;

  if (files.length === 0) { preview.style.display = 'none'; return; }
  preview.style.display = 'block';

  const catCounts = {};
  files.forEach(f => {
    const cats = getFileCategories(f);
    if (cats.length === 0) {
      catCounts['未分类'] = (catCounts['未分类'] || 0) + 1;
    } else {
      cats.forEach(cat => { catCounts[cat.name] = (catCounts[cat.name] || 0) + 1; });
    }
  });

  let html = '';
  for (const [catName, count] of Object.entries(catCounts)) {
    html += `📁 ${escHtml(catName)}/ <span style="color:var(--accent)">${count} 个文件</span>\n`;
  }
  content.innerHTML = html.replace(/\n/g, '<br>');
}

async function executeOrganize() {
  const targetDir = document.getElementById('organizeTargetDir').value.trim();
  if (!targetDir) { toast('请选择目标文件夹', 'warning'); return; }
  const ids = state.organizeScope === 'selected' ? [...state.selectedFiles] : [];
  const result = await api('POST', '/api/files/organize', { target_dir: targetDir, mode: state.organizeMode, ids });
  if (result.success) {
    closeModal('organizeModal');
    loadFiles();
    loadCategories();
    const modeText = state.organizeMode === 'move' ? '移动' : '复制';
    let msg = `已${modeText} ${result.organized} 个文件到:\n${result.target_dir}`;
    if (result.errors && result.errors.length > 0) { msg += `\n${result.errors.length} 个文件处理失败`; toast(msg, 'warning'); }
    else toast(msg, 'success');
  } else { toast(result.error || '整理失败', 'error'); }
}

// ─── Utility ──────────────────────────────────────────────────────────────────
function escHtml(str) {
  if (!str) return '';
  const div = document.createElement('div');
  div.textContent = str;
  return div.innerHTML;
}
