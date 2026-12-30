// js/modules/landlord-contract.js
// Hợp đồng thuê nhà với chủ nhà: thêm/sắp xếp/xóa hình trong form Tòa nhà và màn hình xem trong app.
//
// Bản ghi tòa nhà CHỈ lưu đường dẫn file (path), không lưu link tải: link tải của Firebase ai cầm
// cũng mở được, mà app khách hàng có đọc bản ghi tòa nhà. Link chỉ được xin lúc xem, theo quyền đăng nhập.

import { storage, ref, uploadBytes, getDownloadURL, deleteObject } from '../firebase.js';
import { showToast } from '../utils.js';

const STORAGE_FOLDER = 'landlord-contracts';
const MAX_SIDE = 2200; // đủ nét để đọc chữ nhỏ trên trang A4
const JPEG_QUALITY = 0.85;
const MIN_ZOOM = 0.1;
const MAX_ZOOM = 5;
const ZOOM_STEP = 0.25; // mỗi lần bấm nút + hoặc −

// Mỗi trang: { path } nếu đã lưu, { blob, previewUrl } nếu mới chọn
let pages = [];
let originalPaths = [];
let session = 0; // tăng mỗi lần mở form, để bỏ qua hình xử lý xong trễ của lần mở trước
let processing = 0;

const listEl = document.getElementById('landlord-contract-list');
const inputEl = document.getElementById('landlord-contract-input');
const addBtn = document.getElementById('landlord-contract-add-btn');

const viewerEl = document.getElementById('landlord-contract-modal');
const viewerTitleEl = document.getElementById('landlord-contract-title');
const viewerScrollEl = document.getElementById('landlord-contract-scroll');
const viewerPagesEl = document.getElementById('landlord-contract-pages');
const zoomInputEl = document.getElementById('landlord-contract-zoom-input');
let viewerToken = 0;
let zoom = 1;

export function initLandlordContract() {
    addBtn.addEventListener('click', () => inputEl.click());
    inputEl.addEventListener('change', handleFilesSelected);
    listEl.addEventListener('click', handleListClick);

    document.getElementById('close-landlord-contract').addEventListener('click', closeViewer);
    document.getElementById('landlord-contract-zoom-in').addEventListener('click', () => setZoom(zoom + ZOOM_STEP));
    document.getElementById('landlord-contract-zoom-out').addEventListener('click', () => setZoom(zoom - ZOOM_STEP));
    zoomInputEl.addEventListener('focus', () => zoomInputEl.select());
    zoomInputEl.addEventListener('keydown', (e) => {
        if (e.key === 'Enter') zoomInputEl.blur();
    });
    zoomInputEl.addEventListener('blur', () => {
        const percent = parseInt(zoomInputEl.value, 10);
        setZoom(percent > 0 ? percent / 100 : zoom); // nhập sai thì giữ mức cũ
    });
}

// --- FORM TÒA NHÀ ---

export function loadContractPages(building) {
    session++;
    processing = 0;
    pages.forEach(releasePreview);
    pages = (building?.landlordContractPages || []).map(p => ({ path: p.path }));
    originalPaths = pages.map(p => p.path);
    renderList();
}

export function isProcessingContractPages() {
    return processing > 0;
}

/**
 * Tải các hình mới lên kho. Trả về danh sách trang để ghi vào tòa nhà và các file cũ
 * cần dọn (chỉ dọn sau khi đã ghi tòa nhà thành công).
 */
export async function uploadContractPages(onProgress) {
    const current = [...pages];
    const removed = originalPaths.filter(path => !current.some(p => p.path === path));
    const pending = current.filter(p => !p.path);

    for (let i = 0; i < pending.length; i++) {
        onProgress?.(i + 1, pending.length);
        const page = pending[i];
        const random = Math.random().toString(36).slice(2, 10);
        const path = `${STORAGE_FOLDER}/${Date.now()}_${random}.jpg`;
        await uploadBytes(ref(storage, path), page.blob, { contentType: 'image/jpeg' });
        page.path = path; // lưu lỗi rồi bấm Lưu lại thì không tải lại hình đã lên
    }

    return { saved: current.map(p => ({ path: p.path })), removed };
}

export async function deleteContractFiles(paths) {
    const results = await Promise.allSettled(paths.map(path => deleteObject(ref(storage, path))));
    results.forEach(r => {
        if (r.status === 'rejected') console.warn('Không xóa được hình hợp đồng:', r.reason);
    });
}

async function handleFilesSelected() {
    const files = [...inputEl.files];
    inputEl.value = '';
    if (files.length === 0) return;

    const mySession = session;
    let failed = 0;
    processing++;
    addBtn.disabled = true;
    addBtn.textContent = 'Đang xử lý hình...';

    // Lần lượt từng hình: giữ đúng thứ tự trang và không tràn bộ nhớ điện thoại
    for (const file of files) {
        try {
            const blob = await compressImage(file);
            if (mySession !== session) return;
            pages.push({ blob, previewUrl: URL.createObjectURL(blob) });
        } catch (error) {
            if (mySession !== session) return;
            console.warn('Không đọc được hình:', file.name, error);
            failed++;
        }
    }

    processing--;
    renderList();
    if (failed > 0) showToast(`Có ${failed} hình không đọc được, hãy chọn hình JPG hoặc PNG`, 'error');
}

async function compressImage(file) {
    const url = URL.createObjectURL(file);
    try {
        const img = new Image();
        await new Promise((resolve, reject) => {
            img.onload = resolve;
            img.onerror = () => reject(new Error('Không đọc được hình'));
            img.src = url;
        });
        const scale = Math.min(1, MAX_SIDE / Math.max(img.naturalWidth, img.naturalHeight));
        const canvas = document.createElement('canvas');
        canvas.width = Math.round(img.naturalWidth * scale);
        canvas.height = Math.round(img.naturalHeight * scale);
        const ctx = canvas.getContext('2d');
        ctx.fillStyle = '#ffffff';
        ctx.fillRect(0, 0, canvas.width, canvas.height);
        ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
        const blob = await new Promise(resolve => canvas.toBlob(resolve, 'image/jpeg', JPEG_QUALITY));
        if (!blob) throw new Error('Không nén được hình');
        return blob;
    } finally {
        URL.revokeObjectURL(url);
    }
}

function handleListClick(e) {
    const btn = e.target.closest('button[data-action]');
    if (!btn) return;
    const index = Number(btn.dataset.index);

    if (btn.dataset.action === 'remove') {
        releasePreview(pages[index]);
        pages.splice(index, 1);
    } else {
        const other = btn.dataset.action === 'prev' ? index - 1 : index + 1;
        if (other < 0 || other >= pages.length) return;
        [pages[index], pages[other]] = [pages[other], pages[index]];
    }
    renderList();
}

function releasePreview(page) {
    if (page?.blob && page.previewUrl) URL.revokeObjectURL(page.previewUrl);
}

function renderList() {
    addBtn.disabled = processing > 0;
    addBtn.textContent = processing > 0 ? 'Đang xử lý hình...' : '+ Thêm hình';

    if (pages.length === 0) {
        listEl.innerHTML = '<div class="col-span-full text-center text-gray-500 text-sm py-4">Chưa có hình hợp đồng</div>';
        return;
    }

    const btnClass = 'flex-1 py-2 text-sm hover:bg-gray-100 disabled:opacity-30';
    listEl.innerHTML = pages.map((_, i) => `
        <div class="border rounded-lg overflow-hidden bg-gray-50">
            <img alt="Trang ${i + 1}" class="w-full h-32 object-cover bg-gray-100">
            <div class="text-center text-xs font-medium py-1">Trang ${i + 1}</div>
            <div class="flex border-t">
                <button type="button" data-action="prev" data-index="${i}" class="${btnClass}" title="Chuyển lên trước" ${i === 0 ? 'disabled' : ''}>◀</button>
                <button type="button" data-action="remove" data-index="${i}" class="${btnClass} text-red-600 border-x">Xóa</button>
                <button type="button" data-action="next" data-index="${i}" class="${btnClass}" title="Chuyển ra sau" ${i === pages.length - 1 ? 'disabled' : ''}>▶</button>
            </div>
        </div>`).join('');

    listEl.querySelectorAll('img').forEach((img, i) => showPreview(img, pages[i]));
}

async function showPreview(img, page) {
    try {
        if (!page.previewUrl) page.previewUrl = await getDownloadURL(ref(storage, page.path));
        img.src = page.previewUrl;
    } catch (error) {
        console.warn('Không tải được hình hợp đồng:', error);
        img.alt = 'Không tải được hình';
    }
}

// --- MÀN HÌNH XEM ---

export function openContractViewer(building) {
    const list = building?.landlordContractPages || [];
    if (list.length === 0) {
        showToast('Tòa nhà này chưa có hình hợp đồng. Bấm Sửa tòa nhà để thêm.', 'error');
        return;
    }

    const token = ++viewerToken;
    viewerTitleEl.textContent = `Hợp đồng ${building.code || ''} (${list.length} trang)`;
    viewerPagesEl.innerHTML = '';
    setZoom(1);
    viewerEl.classList.remove('hidden');
    viewerScrollEl.scrollTo(0, 0);
    document.body.style.overflow = 'hidden';

    list.forEach(({ path }, i) => {
        const pageEl = document.createElement('div');
        pageEl.className = 'bg-white mb-3 flex items-center justify-center text-gray-500 text-sm';
        pageEl.style.minHeight = '50vh';
        pageEl.textContent = `Đang tải trang ${i + 1}...`;
        viewerPagesEl.appendChild(pageEl);
        loadViewerPage(pageEl, path, i, token);
    });
}

async function loadViewerPage(pageEl, path, index, token) {
    const fail = (error) => {
        if (token !== viewerToken) return;
        console.error('Lỗi tải hình hợp đồng:', error);
        pageEl.textContent = error?.code === 'storage/unauthorized'
            ? `Tài khoản này không có quyền xem trang ${index + 1}`
            : `Không tải được trang ${index + 1}, kiểm tra mạng rồi mở lại`;
    };
    try {
        const url = await getDownloadURL(ref(storage, path));
        if (token !== viewerToken) return;
        const img = new Image();
        img.alt = `Trang ${index + 1}`;
        img.className = 'block w-full h-auto';
        img.onload = () => {
            if (token !== viewerToken) return;
            pageEl.style.minHeight = '';
            pageEl.replaceChildren(img);
        };
        img.onerror = fail;
        img.src = url;
    } catch (error) {
        fail(error);
    }
}

function closeViewer() {
    viewerToken++;
    viewerEl.classList.add('hidden');
    viewerPagesEl.innerHTML = '';
    document.body.style.overflow = '';
}

function setZoom(value) {
    const next = Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, value));
    const ratio = next / zoom;
    // Giữ nguyên chỗ đang đọc ở giữa màn hình khi phóng to/thu nhỏ
    const centerX = viewerScrollEl.scrollLeft + viewerScrollEl.clientWidth / 2;
    const centerY = viewerScrollEl.scrollTop + viewerScrollEl.clientHeight / 2;
    zoom = next;
    viewerPagesEl.style.width = `${zoom * 100}%`;
    viewerPagesEl.style.maxWidth = `${zoom * 900}px`;
    zoomInputEl.value = Math.round(zoom * 100);
    viewerScrollEl.scrollLeft = centerX * ratio - viewerScrollEl.clientWidth / 2;
    viewerScrollEl.scrollTop = centerY * ratio - viewerScrollEl.clientHeight / 2;
}
