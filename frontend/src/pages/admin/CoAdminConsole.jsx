import React, { lazy, Suspense, useCallback, useEffect, useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import {
  Store,
  ShoppingBag,
  Package,
  Image as ImageIcon,
  BarChart3,
  ShieldAlert,
  ShieldCheck,
  Edit3,
  RefreshCw,
  Search,
  Sliders,
  Plus,
  X,
  Check,
  Upload,
  LogOut,
  Lock
} from 'lucide-react';
import { apiRequest, formatLkr } from '../../utils/api.js';
import { imageUrl, isSafeImageUrl } from '../../utils/images.js';
import { ADMIN_PERMISSIONS, hasAdminPermission } from '../../../../shared/adminAccess.js';
import { adminOrderPath } from '../../../../shared/adminOrderPath.js';
import ProductImageGalleryEditor from '../../components/ProductImageGalleryEditor.jsx';
import AdminAccountTab from './AdminAccountTab.jsx';
import OperationRequests from './OperationRequests.jsx';

const BannerManagementTab = lazy(() => import('./BannerManagementTab.jsx'));
const modules = ['orders', 'products', 'sellers', 'merchandising', 'reports', 'audit'];
const ALLOWED_IMAGE_MIME = /^image\/(jpeg|jpg|png|webp|gif|avif)$/i;
const MAX_IMAGE_BYTES = 4 * 1024 * 1024;

const MODULE_ICONS = {
  orders: Package,
  products: ShoppingBag,
  sellers: Store,
  merchandising: ImageIcon,
  reports: BarChart3,
  audit: ShieldAlert,
  account: ShieldCheck
};

function StatusBadge({ status }) {
  const tone =
    status === 'approved'
      ? 'bg-emerald-100 text-emerald-800'
      : status === 'pending'
      ? 'bg-amber-100 text-amber-900'
      : 'bg-red-100 text-red-700';
  return (
    <span className={`px-2 py-0.5 rounded text-[10px] font-bold uppercase ${tone}`}>
      {status}
    </span>
  );
}

function ProductEditorModal({ product, user, onSave, onCancel }) {
  const canEditPrice = hasAdminPermission(user, 'productPricing');
  const canEditStock = hasAdminPermission(user, 'productStock');
  const [form, setForm] = useState({
    title: product.title || '',
    description: product.description || '',
    images: product.images || [],
    priceLkr: product.priceLkr ?? '',
    stock: product.stock ?? ''
  });
  const [busy, setBusy] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [error, setError] = useState('');

  async function save(event) {
    event.preventDefault();
    if (busy || uploading) return;
    setBusy(true);
    setError('');
    const body = {
      title: form.title,
      description: form.description,
      images: form.images,
      revision: product.revision
    };
    if (canEditPrice) body.priceLkr = Number(form.priceLkr);
    if (canEditStock) body.stock = Number(form.stock);
    try {
      await apiRequest('/admin/products/' + encodeURIComponent(product._id), {
        method: 'PUT',
        body: JSON.stringify(body)
      });
      onSave();
    } catch (e) {
      setError(e.message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="fixed inset-0 bg-slate-950/70 backdrop-blur-xs z-50 flex items-center justify-center p-3 sm:p-4 overflow-y-auto">
      <div className="bg-white rounded-2xl max-w-2xl w-full max-h-[92vh] flex flex-col shadow-2xl border border-slate-200 overflow-hidden my-auto">
        <div className="px-5 py-4 bg-slate-900 text-white flex items-center justify-between gap-3">
          <div className="min-w-0">
            <div className="flex items-center gap-2 flex-wrap">
              <h3 className="font-extrabold text-sm sm:text-base flex items-center gap-2">
                <Edit3 className="w-4 h-4 text-amber-400 shrink-0" />
                Edit Product Listing
              </h3>
              <span className="px-2 py-0.5 rounded text-[10px] font-bold bg-sky-500/20 text-sky-200 border border-sky-400/30 uppercase">
                Co-Admin
              </span>
            </div>
            <p className="text-[11px] text-slate-300 mt-0.5 truncate">
              Seller: <strong>{product.sellerName || 'Marketplace Seller'}</strong>
              {product.sku ? <> • SKU: <code className="text-slate-200 font-mono">{product.sku}</code></> : null}
            </p>
          </div>
          <button
            type="button"
            onClick={onCancel}
            disabled={busy || uploading}
            aria-label="Close product editor"
            className="w-8 h-8 rounded-full bg-slate-800 hover:bg-slate-700 text-slate-300 hover:text-white flex items-center justify-center shrink-0 transition"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <form
          onSubmit={save}
          aria-label="Edit product content"
          className="p-5 space-y-4 overflow-y-auto text-xs"
        >
          <div>
            <label className="block font-bold text-slate-700 mb-1">
              Product title
              <input
                required
                maxLength={200}
                value={form.title}
                onChange={(e) => setForm({ ...form, title: e.target.value })}
                className="mt-1 block w-full px-3 py-2 rounded-lg border border-slate-300 font-semibold text-slate-900"
              />
            </label>
          </div>

          <div>
            <label className="block font-bold text-slate-700 mb-1">
              Description
              <textarea
                rows={4}
                maxLength={10000}
                value={form.description}
                onChange={(e) => setForm({ ...form, description: e.target.value })}
                className="mt-1 block w-full px-3 py-2 rounded-lg border border-slate-300 text-slate-800"
              />
            </label>
          </div>

          <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200">
            <ProductImageGalleryEditor
              images={form.images}
              onChange={(images) => setForm((old) => ({ ...old, images }))}
              endpoint="/admin/product-image"
              disabled={busy}
              onBusyChange={setUploading}
            />
          </div>

          {(canEditPrice || canEditStock) && (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 p-3.5 rounded-xl bg-amber-50/70 border border-amber-200">
              {canEditPrice && (
                <label className="block font-bold text-slate-800">
                  Price (LKR)
                  <input
                    type="number"
                    min="0"
                    step="0.01"
                    required
                    value={form.priceLkr}
                    onChange={(e) => setForm({ ...form, priceLkr: e.target.value })}
                    className="mt-1 block w-full px-3 py-2 rounded-lg border border-slate-300 bg-white font-semibold"
                  />
                </label>
              )}
              {canEditStock && (
                <label className="block font-bold text-slate-800">
                  Stock
                  <input
                    type="number"
                    min="0"
                    step="1"
                    required
                    value={form.stock}
                    onChange={(e) => setForm({ ...form, stock: e.target.value })}
                    className="mt-1 block w-full px-3 py-2 rounded-lg border border-slate-300 bg-white font-semibold"
                  />
                </label>
              )}
            </div>
          )}

          {(!canEditPrice || !canEditStock) && (
            <p className="text-[11px] text-slate-500 flex items-center gap-1.5 bg-slate-50 border border-slate-200 rounded-lg px-3 py-2">
              <Lock className="w-3.5 h-3.5 text-slate-400 shrink-0" />
              <span>
                {!canEditPrice && !canEditStock
                  ? 'Pricing, inventory stock, variants, and deletion remain owner-controlled.'
                  : !canEditPrice
                  ? 'Pricing, variants, and deletion remain owner-controlled.'
                  : 'Inventory stock, variants, and deletion remain owner-controlled.'}
              </span>
            </p>
          )}

          {error && (
            <p role="alert" className="text-red-700 bg-red-50 border border-red-200 rounded-lg px-3 py-2 font-semibold">
              {error}
            </p>
          )}

          <div className="pt-3 border-t border-slate-200 flex items-center justify-end gap-2">
            <button
              type="button"
              disabled={busy || uploading}
              onClick={onCancel}
              className="px-4 py-2 rounded-lg border border-slate-300 hover:bg-slate-100 font-semibold text-slate-700 transition disabled:opacity-50"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={busy || uploading}
              className="px-5 py-2 rounded-lg bg-slate-900 hover:bg-slate-800 text-white font-bold inline-flex items-center gap-1.5 shadow-sm transition disabled:opacity-50"
            >
              <Check className="w-3.5 h-3.5" />
              {busy ? 'Saving…' : 'Save product'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

function SellerReviewModal({ seller, initialStatus, busy, onSave, onCancel }) {
  const [status, setStatus] = useState(initialStatus || seller.status || 'approved');
  const [reason, setReason] = useState('');

  async function handleSubmit(e) {
    e.preventDefault();
    if (!reason.trim()) return;
    await onSave(seller._id, { status, rejectionReason: reason.trim() });
  }

  return (
    <div className="fixed inset-0 bg-slate-950/70 backdrop-blur-xs z-50 flex items-center justify-center p-3 sm:p-4 overflow-y-auto">
      <div className="bg-white rounded-2xl max-w-lg w-full shadow-2xl border border-slate-200 overflow-hidden my-auto">
        <div className="px-5 py-4 bg-slate-900 text-white flex items-center justify-between gap-3">
          <div className="min-w-0">
            <h3 className="font-extrabold text-sm sm:text-base flex items-center gap-2">
              <Store className="w-4 h-4 text-amber-400 shrink-0" />
              Review Seller Application
            </h3>
            <p className="text-[11px] text-slate-300 mt-0.5 truncate">
              {seller.storeName} • {seller.city}, {seller.district}
            </p>
          </div>
          <button
            type="button"
            onClick={onCancel}
            disabled={busy}
            aria-label="Close seller review"
            className="w-8 h-8 rounded-full bg-slate-800 hover:bg-slate-700 text-slate-300 hover:text-white flex items-center justify-center shrink-0 transition"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-5 space-y-4 text-xs">
          {seller.description && (
            <div className="p-3 rounded-xl bg-slate-50 border border-slate-200 text-slate-700">
              <div className="text-[10px] font-bold uppercase text-slate-400 mb-1">Storefront Description</div>
              <p className="leading-relaxed">{seller.description}</p>
            </div>
          )}

          <div>
            <label className="block font-bold text-slate-700 mb-1">
              Review status
              <select
                value={status}
                onChange={(e) => setStatus(e.target.value)}
                className="mt-1 block w-full px-3 py-2 rounded-lg border border-slate-300 bg-white font-semibold"
              >
                {['approved', 'pending', 'rejected', 'suspended'].map((s) => (
                  <option key={s} value={s}>
                    {s.charAt(0).toUpperCase() + s.slice(1)}
                  </option>
                ))}
              </select>
            </label>
          </div>

          <div>
            <label className="block font-bold text-slate-700 mb-1">
              Review reason *
              <textarea
                required
                rows={3}
                maxLength={500}
                value={reason}
                onChange={(e) => setReason(e.target.value)}
                placeholder="Summarize storefront verification findings (required for audit log, up to 500 characters)..."
                className="mt-1 block w-full px-3 py-2 rounded-lg border border-slate-300"
              />
            </label>
          </div>

          <div className="pt-3 border-t border-slate-200 flex items-center justify-end gap-2">
            <button
              type="button"
              disabled={busy}
              onClick={onCancel}
              className="px-4 py-2 rounded-lg border border-slate-300 hover:bg-slate-100 font-semibold text-slate-700 transition"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={busy || !reason.trim()}
              className="px-5 py-2 rounded-lg bg-slate-900 hover:bg-slate-800 text-white font-bold inline-flex items-center gap-1.5 shadow-sm transition disabled:opacity-50"
            >
              <Check className="w-3.5 h-3.5" />
              {busy ? 'Saving…' : 'Save seller review'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

function CategoryEditModal({ category, showToast, onSaved, onCancel }) {
  const [saving, setSaving] = useState(false);
  const [uploadingCover, setUploadingCover] = useState(false);
  const [uploadingSubIdx, setUploadingSubIdx] = useState(null);
  const [formError, setFormError] = useState('');
  const editorVersion = useRef(0);
  const pendingUploads = useRef(new Map());
  const [form, setForm] = useState({
    name: category.name || '',
    quadHeadline: category.quadHeadline || '',
    description: category.description || '',
    imageUrl: category.imageUrl || '',
    subCategories: (category.subCategories || []).map((s, idx) => ({
      name: s.name || `Sub-category ${idx + 1}`,
      slug: s.slug || `sub-${idx + 1}`,
      imageUrl: s.imageUrl || '',
      bgTint: s.bgTint || '#F3F4F6'
    }))
  });

  useEffect(() => () => {
    editorVersion.current++;
    pendingUploads.current.forEach((controller) => controller.abort());
    pendingUploads.current.clear();
  }, []);

  function abortUploads() {
    editorVersion.current++;
    pendingUploads.current.forEach((controller) => controller.abort());
    pendingUploads.current.clear();
  }

  function handleClose() {
    if (saving) return;
    abortUploads();
    onCancel();
  }

  function handleSubChange(index, field, value) {
    setForm((prev) => {
      const next = [...prev.subCategories];
      next[index] = { ...next[index], [field]: value };
      return { ...prev, subCategories: next };
    });
  }

  function validateUploadFile(file) {
    if (!ALLOWED_IMAGE_MIME.test(file.type) || file.size > MAX_IMAGE_BYTES) {
      const message = 'Choose a JPG, PNG, WebP, GIF or AVIF image up to 4 MB.';
      setFormError(message);
      showToast(message, 'error');
      return false;
    }
    return true;
  }

  async function handleCoverUpload(e) {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file || pendingUploads.current.has('cover') || !validateUploadFile(file)) return;
    const version = editorVersion.current;
    const controller = new AbortController();
    pendingUploads.current.set('cover', controller);
    setFormError('');
    const formData = new FormData();
    formData.append('image', file);
    try {
      setUploadingCover(true);
      const res = await apiRequest('/admin/upload-image', {
        method: 'POST',
        body: formData,
        signal: controller.signal
      });
      if (editorVersion.current !== version || controller.signal.aborted) return;
      if (!res?.url || !isSafeImageUrl(res.url)) throw new Error('Image upload returned an invalid URL.');
      setForm((prev) => ({ ...prev, imageUrl: res.url }));
      showToast('Department cover image uploaded!');
    } catch (err) {
      if (editorVersion.current !== version || controller.signal.aborted) return;
      setFormError(err.message || 'Cover image upload failed.');
      showToast(err.message || 'Cover image upload failed.', 'error');
    } finally {
      if (pendingUploads.current.get('cover') === controller) {
        pendingUploads.current.delete('cover');
      }
      if (editorVersion.current === version) setUploadingCover(false);
    }
  }

  async function handleSubUpload(index, file) {
    const key = `sub-${index}`;
    if (!file || pendingUploads.current.has(key) || !validateUploadFile(file)) return;
    const version = editorVersion.current;
    const controller = new AbortController();
    pendingUploads.current.set(key, controller);
    setFormError('');
    const formData = new FormData();
    formData.append('image', file);
    try {
      setUploadingSubIdx(index);
      const res = await apiRequest('/admin/upload-image', {
        method: 'POST',
        body: formData,
        signal: controller.signal
      });
      if (editorVersion.current !== version || controller.signal.aborted) return;
      if (!res?.url || !isSafeImageUrl(res.url)) throw new Error('Tile image upload returned an invalid URL.');
      handleSubChange(index, 'imageUrl', res.url);
      showToast(`Tile #${index + 1} image uploaded!`);
    } catch (err) {
      if (editorVersion.current !== version || controller.signal.aborted) return;
      setFormError(err.message || 'Tile image upload failed.');
      showToast(err.message || 'Tile image upload failed.', 'error');
    } finally {
      if (pendingUploads.current.get(key) === controller) {
        pendingUploads.current.delete(key);
      }
      if (editorVersion.current === version) setUploadingSubIdx(null);
    }
  }

  async function handleSubmit(e) {
    e.preventDefault();
    if (saving || uploadingCover || uploadingSubIdx !== null) return;
    setFormError('');
    if (form.imageUrl && !isSafeImageUrl(form.imageUrl)) {
      setFormError('Department cover image must be a valid HTTPS or internal image URL.');
      return;
    }
    if (form.subCategories.some((sub) => sub.imageUrl && !isSafeImageUrl(sub.imageUrl))) {
      setFormError('All sub-category tile images must be valid HTTPS or internal image URLs.');
      return;
    }
    try {
      setSaving(true);
      await apiRequest('/admin/categories/' + encodeURIComponent(category._id), {
        method: 'PUT',
        body: JSON.stringify(form)
      });
      showToast(`Department "${form.name}" updated!`);
      onSaved();
    } catch (err) {
      setFormError(err.message);
      showToast(err.message, 'error');
    } finally {
      setSaving(false);
    }
  }

  const anyUploadActive = uploadingCover || uploadingSubIdx !== null;

  return (
    <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-xs flex items-center justify-center p-4 overflow-y-auto">
      <div className="bg-white rounded-2xl shadow-2xl max-w-2xl w-full max-h-[90vh] overflow-y-auto border border-slate-200">
        <div className="sticky top-0 bg-white z-10 px-6 py-4 border-b border-slate-200 flex items-center justify-between">
          <div>
            <div className="flex items-center gap-2">
              <span className="px-2 py-0.5 rounded text-[11px] font-bold bg-amber-100 text-amber-900 uppercase">
                Merchandising
              </span>
              <span className="text-xs text-slate-500 font-mono">slug: {category.slug}</span>
            </div>
            <h3 className="text-lg font-black text-slate-900 mt-1">
              Edit Department &amp; Homepage 2x2 Card
            </h3>
          </div>
          <button
            type="button"
            onClick={handleClose}
            aria-label="Close department editor"
            className="w-8 h-8 rounded-full bg-slate-100 hover:bg-slate-200 flex items-center justify-center text-slate-600 transition"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-6 space-y-5 text-xs">
          {formError && (
            <p role="alert" className="text-red-700 bg-red-50 border border-red-200 rounded-lg px-3 py-2 font-semibold">
              {formError}
            </p>
          )}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block font-bold text-slate-700 mb-1">Department Name *</label>
              <input
                type="text"
                required
                maxLength={160}
                value={form.name}
                onChange={(e) => setForm({ ...form, name: e.target.value })}
                className="w-full px-3 py-2 rounded-lg border border-slate-300 font-semibold"
              />
            </div>
            <div>
              <label className="block font-bold text-slate-700 mb-1">
                Homepage 2x2 Quad Card Headline *
              </label>
              <input
                type="text"
                required
                maxLength={160}
                value={form.quadHeadline}
                onChange={(e) => setForm({ ...form, quadHeadline: e.target.value })}
                className="w-full px-3 py-2 rounded-lg border border-slate-300"
              />
            </div>
          </div>

          <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200 space-y-2">
            <div className="flex items-center justify-between">
              <label className="font-bold text-slate-800 flex items-center gap-1.5">
                <ImageIcon className="w-4 h-4 text-amber-600" />
                Department Banner / Cover Image
              </label>
              {uploadingCover && (
                <span className="text-amber-700 font-bold animate-pulse flex items-center gap-1">
                  <Upload className="w-3.5 h-3.5 animate-spin" /> Uploading...
                </span>
              )}
            </div>
            <div className="flex items-center gap-3">
              {isSafeImageUrl(form.imageUrl) ? (
                <img
                  src={imageUrl(form.imageUrl, 240)}
                  alt="Department Cover Preview"
                  loading="lazy"
                  decoding="async"
                  className="w-24 h-16 object-cover rounded-lg border border-slate-200 bg-white shadow-xs shrink-0"
                />
              ) : (
                <div className="w-24 h-16 rounded-lg border border-slate-200 bg-white flex items-center justify-center text-slate-400 shrink-0">
                  <ImageIcon className="w-5 h-5" />
                </div>
              )}
              <div className="flex-1 space-y-1.5 min-w-0">
                <input
                  type="file"
                  accept="image/jpeg,image/png,image/webp,image/gif,image/avif"
                  onChange={handleCoverUpload}
                  disabled={uploadingCover}
                  className="w-full text-xs file:mr-2 file:py-1 file:px-2.5 file:rounded file:border-0 file:text-xs file:font-bold file:bg-amber-500 file:text-slate-900 hover:file:bg-amber-600 file:cursor-pointer disabled:opacity-50"
                />
                <input
                  type="url"
                  maxLength={2048}
                  value={form.imageUrl}
                  onChange={(e) => setForm({ ...form, imageUrl: e.target.value })}
                  placeholder="https://res.cloudinary.com/..."
                  className="w-full px-2.5 py-1.5 rounded border border-slate-300 bg-white font-mono text-[11px]"
                />
              </div>
            </div>
          </div>

          <div>
            <label className="block font-bold text-slate-700 mb-1">Department Description</label>
            <textarea
              rows={2}
              maxLength={3000}
              value={form.description}
              onChange={(e) => setForm({ ...form, description: e.target.value })}
              placeholder="Short description for SEO and category headers..."
              className="w-full px-3 py-2 rounded-lg border border-slate-300"
            />
          </div>

          {form.subCategories.length > 0 && (
            <div className="p-4 bg-slate-50 border border-slate-200 rounded-xl space-y-3">
              <div>
                <h4 className="font-black text-slate-900 text-sm">
                  Homepage 2x2 Quad Card Tiles ({form.subCategories.length} Sub-Categories)
                </h4>
                <p className="text-[11px] text-slate-500">
                  These tiles are rendered inside the homepage department card for quick customer navigation.
                </p>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
                {form.subCategories.map((sub, idx) => (
                  <div key={idx} className="p-3 bg-white rounded-lg border border-slate-200 shadow-xs space-y-2">
                    <div className="flex items-center justify-between">
                      <span className="font-bold text-slate-700 text-[11px]">Tile #{idx + 1}</span>
                      {isSafeImageUrl(sub.imageUrl) && (
                        <img
                          src={imageUrl(sub.imageUrl, 96)}
                          alt=""
                          loading="lazy"
                          decoding="async"
                          className="w-6 h-6 object-cover rounded border border-slate-200"
                        />
                      )}
                    </div>
                    <div>
                      <label className="block text-[10px] font-bold text-slate-500 mb-0.5">Title</label>
                      <input
                        type="text"
                        maxLength={160}
                        value={sub.name}
                        onChange={(e) => handleSubChange(idx, 'name', e.target.value)}
                        className="w-full px-2 py-1.5 rounded border border-slate-300 text-xs font-semibold"
                      />
                    </div>
                    <div>
                      <div className="flex items-center justify-between mb-0.5">
                        <label className="block text-[10px] font-bold text-slate-500">Image</label>
                        <label className="cursor-pointer text-[10px] font-bold text-amber-700 hover:text-amber-800 flex items-center gap-1">
                          <Upload className="w-2.5 h-2.5" />
                          {uploadingSubIdx === idx ? 'Uploading...' : 'Upload'}
                          <input
                            type="file"
                            accept="image/jpeg,image/png,image/webp,image/gif,image/avif"
                            disabled={uploadingSubIdx === idx}
                            className="hidden"
                            onChange={(e) => {
                              const file = e.target.files?.[0];
                              e.target.value = '';
                              handleSubUpload(idx, file);
                            }}
                          />
                        </label>
                      </div>
                      <input
                        type="url"
                        maxLength={2048}
                        value={sub.imageUrl}
                        onChange={(e) => handleSubChange(idx, 'imageUrl', e.target.value)}
                        className="w-full px-2 py-1.5 rounded border border-slate-300 text-[11px] font-mono"
                      />
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

          <div className="pt-3 border-t border-slate-200 flex items-center justify-end gap-2">
            <button
              type="button"
              onClick={handleClose}
              disabled={saving}
              className="px-4 py-2 rounded-lg border border-slate-300 hover:bg-slate-100 font-semibold text-slate-700 transition disabled:opacity-50"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={saving || anyUploadActive}
              className="px-5 py-2 rounded-lg bg-amber-500 hover:bg-amber-600 text-slate-900 font-bold inline-flex items-center gap-1.5 shadow-sm transition disabled:opacity-50"
            >
              <Check className="w-4 h-4 text-slate-900" />
              {saving ? 'Saving Department...' : 'Save Department Changes'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

export default function CoAdminConsole({ user, refreshUser, showToast, logout }) {
  const allowed = modules.filter((key) => hasAdminPermission(user, key));
  const [active, setActive] = useState(allowed[0] || 'account');
  const [data, setData] = useState(null);
  const [busy, setBusy] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [search, setSearch] = useState('');
  const [query, setQuery] = useState('');
  const [editingProduct, setEditingProduct] = useState(null);
  const [reviewingSeller, setReviewingSeller] = useState(null);
  const [editingCategory, setEditingCategory] = useState(null);
  const [catName, setCatName] = useState('');
  const [catHeadline, setCatHeadline] = useState('');
  const requestVersion = useRef(0);
  const navigate = useNavigate();

  const load = useCallback(
    async (after = '') => {
      if (active === 'account' || !hasAdminPermission(user, active)) return;
      const version = ++requestVersion.current;
      setLoading(true);
      setError('');
      try {
        const result = await apiRequest(
          '/admin/operations?' +
            new URLSearchParams({
              module: active,
              ...(query ? { q: query } : {}),
              ...(after ? { after } : {})
            })
        );
        if (version === requestVersion.current) {
          setData((old) =>
            after ? { ...result, rows: [...(old?.rows || []), ...result.rows] } : result
          );
        }
      } catch (e) {
        if (version === requestVersion.current) setError(e.message);
      } finally {
        if (version === requestVersion.current) setLoading(false);
      }
    },
    [active, query, user]
  );

  useEffect(() => {
    setData(null);
    setEditingProduct(null);
    setReviewingSeller(null);
    setEditingCategory(null);
    load();
    return () => {
      requestVersion.current++;
    };
  }, [load]);

  async function mutate(path, body, method = 'PUT') {
    if (busy) return;
    setBusy(true);
    setError('');
    try {
      const result = await apiRequest(path, { method, body: JSON.stringify(body) });
      showToast(result.message || 'Updated successfully.');
      await load();
      return true;
    } catch (e) {
      setError(e.message);
      showToast(e.message, 'error');
      return false;
    } finally {
      setBusy(false);
    }
  }

  async function handleCreateCategory(e) {
    e.preventDefault();
    if (!catName.trim() || !catHeadline.trim()) return;
    const ok = await mutate(
      '/admin/categories',
      { name: catName.trim(), quadHeadline: catHeadline.trim() },
      'POST'
    );
    if (ok) {
      setCatName('');
      setCatHeadline('');
    }
  }

  function changeTab(key) {
    setSearch('');
    setQuery('');
    setActive(key);
  }

  const rows = data?.rows || [];

  return (
    <main className="max-w-7xl mx-auto px-3 sm:px-6 py-5 space-y-6">
      {/* Top Header matching Owner Admin Console */}
      <header className="bg-slate-900 text-white rounded-xl p-5 shadow-sm flex flex-wrap items-center justify-between gap-4">
        <div>
          <span className="px-2 py-0.5 rounded bg-sky-500/20 text-sky-300 border border-sky-400/30 text-[11px] font-bold uppercase">
            Co-Admin Operations Console
          </span>
          <h1 className="text-lg sm:text-2xl font-extrabold mt-1">Marketplace Operations</h1>
          <p className="text-xs text-slate-300">
            {user.name} · Co-admin · Assigned operations only
          </p>
        </div>

        <div className="flex items-center gap-2.5 text-xs">
          {active !== 'account' && (
            <button
              type="button"
              onClick={() => load()}
              disabled={loading}
              className="bg-slate-800 hover:bg-slate-700 px-3 py-2 rounded-lg border border-slate-700 text-slate-200 hover:text-white transition flex items-center gap-1.5 font-bold disabled:opacity-50"
            >
              <RefreshCw
                className={`w-3.5 h-3.5 ${loading ? 'animate-spin text-amber-400' : 'text-slate-400'}`}
              />
              <span>Refresh module</span>
            </button>
          )}
          <button
            type="button"
            onClick={async () => {
              if (await logout()) navigate('/admin/login');
            }}
            className="bg-slate-800 hover:bg-red-900/60 px-3 py-2 rounded-lg border border-slate-700 text-slate-200 hover:text-white transition flex items-center gap-1.5 font-bold"
          >
            <LogOut className="w-3.5 h-3.5 text-slate-400" />
            <span>Sign out</span>
          </button>
        </div>
      </header>

      {/* Navigation Tabs matching AdminDashboardPage */}
      <nav aria-label="Operations modules" className="flex flex-wrap items-center gap-2 border-b border-slate-200">
        {[...allowed, 'account'].map((key) => {
          const Icon = MODULE_ICONS[key] || ShieldCheck;
          const isCurrent = active === key;
          return (
            <button
              key={key}
              type="button"
              aria-pressed={isCurrent}
              onClick={() => changeTab(key)}
              className={`px-4 py-2.5 text-xs font-bold border-b-2 flex items-center gap-2 whitespace-nowrap transition ${
                isCurrent
                  ? 'border-slate-900 text-slate-900 bg-white rounded-t-lg'
                  : 'border-transparent text-slate-500 hover:text-slate-800'
              }`}
            >
              <Icon className="w-4 h-4 shrink-0" />
              {key === 'account' ? 'My account & security' : ADMIN_PERMISSIONS[key]}
            </button>
          );
        })}
      </nav>

      {error && (
        <p role="alert" className="text-xs font-semibold text-red-700 bg-red-50 border border-red-200 rounded-xl px-4 py-3">
          {error}
        </p>
      )}

      {active === 'account' ? (
        <AdminAccountTab user={user} refreshUser={refreshUser} showToast={showToast} />
      ) : (
        <div className="space-y-5">
          {/* PRODUCT CONTENT & MODERATION (Admin Table Style) */}
          {active === 'products' && (
            <div className="bg-white rounded-xl border border-slate-200 p-5 shadow-sm space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <h2 className="text-sm font-extrabold text-slate-900">
                    Product Listing Moderation ({rows.length})
                  </h2>
                  <p className="text-xs text-slate-500">
                    Review listings, update product content and images, toggle badges, and approve or reject submissions.
                  </p>
                </div>

                <form
                  className="flex flex-wrap items-center gap-2 text-xs"
                  onSubmit={(e) => {
                    e.preventDefault();
                    setQuery(search.trim());
                  }}
                >
                  <label className="sr-only" htmlFor="coadmin-sku-search">
                    Find by SKU
                  </label>
                  <div className="relative">
                    <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                    <input
                      id="coadmin-sku-search"
                      aria-label="Find by SKU"
                      placeholder="Find by exact SKU..."
                      maxLength={120}
                      value={search}
                      onChange={(e) => setSearch(e.target.value)}
                      className="pl-8 pr-3 py-1.5 rounded-lg border border-slate-300 text-xs w-48 sm:w-56"
                    />
                  </div>
                  <button
                    type="submit"
                    className="px-3 py-1.5 rounded-lg bg-slate-900 hover:bg-slate-800 text-white font-bold transition"
                  >
                    Search
                  </button>
                  {query && (
                    <button
                      type="button"
                      onClick={() => {
                        setSearch('');
                        setQuery('');
                      }}
                      className="px-2.5 py-1.5 rounded-lg border border-slate-300 text-slate-600 hover:bg-slate-50 font-semibold"
                    >
                      Clear
                    </button>
                  )}
                </form>
              </div>

              {loading && !rows.length ? (
                <p role="status" className="py-8 text-center text-xs text-slate-500">
                  Loading operations…
                </p>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-left text-xs">
                    <thead>
                      <tr className="border-b border-slate-200 text-slate-500">
                        <th className="py-2 pr-3">Product</th>
                        <th className="py-2 pr-3">Seller</th>
                        <th className="py-2 pr-3">Price (LKR)</th>
                        <th className="py-2 pr-3">Badges</th>
                        <th className="py-2 pr-3">Status</th>
                        <th className="py-2 text-right">Actions</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {rows.length === 0 ? (
                        <tr>
                          <td colSpan="6" className="py-12 text-center">
                            <div className="w-12 h-12 rounded-full bg-slate-100 flex items-center justify-center mx-auto mb-2 text-slate-400">
                              <Package className="w-6 h-6" />
                            </div>
                            <p className="text-sm font-bold text-slate-800">No records in this module.</p>
                            <p className="text-xs text-slate-500 max-w-sm mx-auto mt-1">
                              Product listings submitted by sellers will appear here for catalog moderation.
                            </p>
                          </td>
                        </tr>
                      ) : (
                        rows.map((p) => (
                          <tr key={p._id}>
                            <td className="py-2.5 pr-3">
                              <div className="flex items-center gap-2.5 min-w-[200px]">
                                {isSafeImageUrl(p.images?.[0]) ? (
                                  <img
                                    src={imageUrl(p.images[0], 96)}
                                    alt={p.title}
                                    loading="lazy"
                                    decoding="async"
                                    className="w-10 h-10 rounded object-cover border border-slate-200 shrink-0"
                                  />
                                ) : (
                                  <div className="w-10 h-10 rounded bg-slate-100 border border-slate-200 flex items-center justify-center text-slate-400 shrink-0">
                                    <Package className="w-4 h-4" />
                                  </div>
                                )}
                                <div className="min-w-0">
                                  <div className="font-bold text-slate-900 line-clamp-1">{p.title}</div>
                                  <div className="text-slate-500 flex items-center gap-1.5 flex-wrap">
                                    <span>SKU: {p.sku}</span>
                                    {p.stock !== undefined && <span>• Stock: {p.stock}</span>}
                                    {p.categorySlug && <span>• Cat: {p.categorySlug}</span>}
                                    {p.variants?.[0]?.values?.length > 1 && (
                                      <span className="px-1.5 py-0.5 rounded text-[10px] font-bold bg-sky-100 text-sky-800">
                                        {p.variants[0].values.length} Sets / Offers
                                      </span>
                                    )}
                                  </div>
                                </div>
                              </div>
                            </td>
                            <td className="py-2.5 pr-3">
                              <div className="font-semibold text-slate-800">{p.sellerName || '—'}</div>
                            </td>
                            <td className="py-2.5 pr-3 font-bold text-slate-900 whitespace-nowrap">
                              {p.priceLkr !== undefined ? formatLkr(p.priceLkr) : '—'}
                            </td>
                            <td className="py-2.5 pr-3 space-x-1 whitespace-nowrap">
                              <button
                                type="button"
                                disabled={busy}
                                onClick={() =>
                                  mutate('/admin/products/' + encodeURIComponent(p._id) + '/moderation', {
                                    isFeatured: !p.isFeatured,
                                    revision: p.revision
                                  })
                                }
                                className={`px-2 py-0.5 rounded text-[10px] font-bold border transition disabled:opacity-50 ${
                                  p.isFeatured
                                    ? 'bg-slate-900 text-white border-slate-900'
                                    : 'bg-white text-slate-600 border-slate-300 hover:bg-slate-50'
                                }`}
                              >
                                Featured
                              </button>
                              <button
                                type="button"
                                disabled={busy}
                                onClick={() =>
                                  mutate('/admin/products/' + encodeURIComponent(p._id) + '/moderation', {
                                    isDeal: !p.isDeal,
                                    revision: p.revision
                                  })
                                }
                                className={`px-2 py-0.5 rounded text-[10px] font-bold border transition disabled:opacity-50 ${
                                  p.isDeal
                                    ? 'bg-amber-400 text-slate-950 border-amber-500'
                                    : 'bg-white text-slate-600 border-slate-300 hover:bg-slate-50'
                                }`}
                              >
                                Deal
                              </button>
                            </td>
                            <td className="py-2.5 pr-3 whitespace-nowrap">
                              <StatusBadge status={p.approvalStatus || 'pending'} />
                            </td>
                            <td className="py-2.5 text-right space-x-1.5 whitespace-nowrap">
                              <button
                                type="button"
                                onClick={() => setEditingProduct(p)}
                                className="px-2.5 py-1 rounded bg-slate-900 hover:bg-slate-800 text-white font-bold inline-flex items-center gap-1 shadow-xs transition"
                              >
                                <Edit3 className="w-3 h-3" />
                                Edit product content
                              </button>
                              {p.approvalStatus !== 'approved' && (
                                <button
                                  type="button"
                                  disabled={busy}
                                  onClick={() =>
                                    mutate('/admin/products/' + encodeURIComponent(p._id) + '/moderation', {
                                      approvalStatus: 'approved',
                                      revision: p.revision
                                    })
                                  }
                                  className="px-2.5 py-1 rounded bg-emerald-600 hover:bg-emerald-700 text-white font-bold transition disabled:opacity-50"
                                >
                                  Approve
                                </button>
                              )}
                              {p.approvalStatus !== 'rejected' && (
                                <button
                                  type="button"
                                  disabled={busy}
                                  onClick={() =>
                                    mutate('/admin/products/' + encodeURIComponent(p._id) + '/moderation', {
                                      approvalStatus: 'rejected',
                                      revision: p.revision
                                    })
                                  }
                                  className="px-2.5 py-1 rounded border border-red-300 text-red-700 hover:bg-red-50 font-semibold transition disabled:opacity-50"
                                >
                                  Reject
                                </button>
                              )}
                            </td>
                          </tr>
                        ))
                      )}
                    </tbody>
                  </table>
                </div>
              )}

              {data?.nextCursor && (
                <div className="pt-2 flex justify-center">
                  <button
                    type="button"
                    disabled={loading}
                    onClick={() => load(data.nextCursor)}
                    className="px-4 py-2 rounded-lg border border-slate-300 bg-white hover:bg-slate-50 text-xs font-bold text-slate-800 disabled:opacity-50"
                  >
                    {loading ? 'Loading…' : 'Load more'}
                  </button>
                </div>
              )}
            </div>
          )}

          {/* SELLER APPLICATION REVIEW (Admin Table Style, Redacted Financial/Identity Fields) */}
          {active === 'sellers' && (
            <div className="bg-white rounded-xl border border-slate-200 p-5 shadow-sm space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <h2 className="text-sm font-extrabold text-slate-900">
                    Seller Applications &amp; Verification ({rows.length})
                  </h2>
                  <p className="text-xs text-slate-500">
                    Review storefront details and record moderation decisions. NIC/BR, bank accounts, and commission rates are owner-controlled.
                  </p>
                </div>
              </div>

              {loading && !rows.length ? (
                <p role="status" className="py-8 text-center text-xs text-slate-500">
                  Loading operations…
                </p>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-left text-xs">
                    <thead>
                      <tr className="border-b border-slate-200 text-slate-500">
                        <th className="py-2.5 pr-3">Storefront &amp; Type</th>
                        <th className="py-2.5 pr-3">District &amp; City</th>
                        <th className="py-2.5 pr-3">Description</th>
                        <th className="py-2.5 pr-3">Status</th>
                        <th className="py-2.5 text-right">Moderation Actions</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {rows.length === 0 ? (
                        <tr>
                          <td colSpan="5" className="py-12 text-center">
                            <div className="w-12 h-12 rounded-full bg-slate-100 flex items-center justify-center mx-auto mb-2 text-slate-400">
                              <Store className="w-6 h-6" />
                            </div>
                            <p className="text-sm font-bold text-slate-800">No records in this module.</p>
                            <p className="text-xs text-slate-500 max-w-sm mx-auto mt-1">
                              Seller registrations will appear here for storefront verification and status review.
                            </p>
                          </td>
                        </tr>
                      ) : (
                        rows.map((s) => (
                          <tr key={s._id}>
                            <td className="py-3 pr-3">
                              <div className="font-bold text-slate-900">{s.storeName}</div>
                              <div className="text-slate-500">
                                {[s.sellerType, s.contactEmail, s.contactPhone].filter(Boolean).join(' • ')}
                              </div>
                            </td>
                            <td className="py-3 pr-3 whitespace-nowrap">
                              <div className="font-semibold text-slate-800">
                                {[s.city, s.district].filter(Boolean).join(', ') || '—'}
                              </div>
                            </td>
                            <td className="py-3 pr-3 max-w-xs">
                              <p className="text-slate-600 line-clamp-2">{s.description || '—'}</p>
                            </td>
                            <td className="py-3 pr-3 whitespace-nowrap">
                              <StatusBadge status={s.status || 'pending'} />
                            </td>
                            <td className="py-3 text-right space-x-1.5 whitespace-nowrap">
                              {s.status !== 'approved' && (
                                <button
                                  type="button"
                                  disabled={busy}
                                  onClick={() => setReviewingSeller({ seller: s, initialStatus: 'approved' })}
                                  className="px-2.5 py-1.5 rounded bg-emerald-600 hover:bg-emerald-700 text-white font-bold transition disabled:opacity-50"
                                >
                                  Approve Seller
                                </button>
                              )}
                              {s.status !== 'rejected' && (
                                <button
                                  type="button"
                                  disabled={busy}
                                  onClick={() => setReviewingSeller({ seller: s, initialStatus: 'rejected' })}
                                  className="px-2.5 py-1.5 rounded border border-red-300 text-red-700 hover:bg-red-50 font-semibold transition disabled:opacity-50"
                                >
                                  Reject
                                </button>
                              )}
                              <button
                                type="button"
                                disabled={busy}
                                onClick={() => setReviewingSeller({ seller: s, initialStatus: s.status || 'approved' })}
                                className="px-2.5 py-1.5 rounded border border-slate-300 text-slate-700 hover:bg-slate-50 font-semibold transition disabled:opacity-50"
                              >
                                Review
                              </button>
                            </td>
                          </tr>
                        ))
                      )}
                    </tbody>
                  </table>
                </div>
              )}

              {data?.nextCursor && (
                <div className="pt-2 flex justify-center">
                  <button
                    type="button"
                    disabled={loading}
                    onClick={() => load(data.nextCursor)}
                    className="px-4 py-2 rounded-lg border border-slate-300 bg-white hover:bg-slate-50 text-xs font-bold text-slate-800 disabled:opacity-50"
                  >
                    {loading ? 'Loading…' : 'Load more'}
                  </button>
                </div>
              )}
            </div>
          )}

          {/* CATEGORIES & BANNERS (Admin Departments Table + Banner Manager) */}
          {active === 'merchandising' && (
            <>
              {loading && !data ? (
                <p role="status" className="py-8 text-center text-xs text-slate-500">
                  Loading operations…
                </p>
              ) : (
                data && (
                  <div className="space-y-5">
                    <Suspense
                      fallback={
                        <div className="h-40 bg-white rounded-xl border border-slate-200 animate-pulse" />
                      }
                    >
                      <BannerManagementTab
                        bannersState={data.banners || []}
                        categories={data.categories || []}
                        showToast={showToast}
                        fetchOverview={() => load()}
                      />
                    </Suspense>

                    <div className="bg-white rounded-xl border border-slate-200 p-5 shadow-sm space-y-4">
                      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 pb-3">
                        <div>
                          <h2 className="text-sm font-extrabold text-slate-900 flex items-center gap-2">
                            <Sliders className="w-4 h-4 text-amber-600" />
                            Departments &amp; Homepage 2x2 Quad Cards ({data.categories?.length || 0})
                          </h2>
                          <p className="text-xs text-slate-500">
                            Manage marketplace departments, customize homepage 2x2 quad headlines, and update sub-category tiles. Department deletion remains owner-controlled.
                          </p>
                        </div>
                      </div>

                      <div className="overflow-x-auto">
                        <table className="w-full text-left text-xs">
                          <thead>
                            <tr className="border-b border-slate-200 text-slate-500">
                              <th className="py-2.5 pr-3">Department</th>
                              <th className="py-2.5 pr-3">Homepage 2x2 Quad Headline</th>
                              <th className="py-2.5 pr-3">Sub-Categories (4 Tiles)</th>
                              <th className="py-2.5 text-right">Actions</th>
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-slate-100">
                            {(data.categories || []).map((cat) => (
                              <tr key={cat._id || cat.slug}>
                                <td className="py-2.5 pr-3">
                                  <div className="flex items-center gap-2.5">
                                    {isSafeImageUrl(cat.imageUrl) ? (
                                      <img
                                        src={imageUrl(cat.imageUrl, 96)}
                                        alt={cat.name}
                                        loading="lazy"
                                        decoding="async"
                                        className="w-10 h-10 rounded-lg object-cover border border-slate-200 shrink-0"
                                      />
                                    ) : (
                                      <div className="w-10 h-10 rounded-lg bg-slate-100 border border-slate-200 flex items-center justify-center text-slate-400 shrink-0">
                                        <ImageIcon className="w-4 h-4" />
                                      </div>
                                    )}
                                    <div>
                                      <div className="font-bold text-slate-900">{cat.name}</div>
                                      <div className="text-[11px] font-mono text-slate-500">
                                        slug: {cat.slug}
                                      </div>
                                    </div>
                                  </div>
                                </td>
                                <td className="py-2.5 pr-3 font-semibold text-slate-800">
                                  {cat.quadHeadline || cat.name}
                                </td>
                                <td className="py-2.5 pr-3">
                                  <div className="flex flex-wrap gap-1">
                                    {(cat.subCategories || []).map((sub) => (
                                      <span
                                        key={sub.slug || sub.name}
                                        className="px-1.5 py-0.5 rounded text-[10px] bg-slate-100 text-slate-700 font-medium"
                                      >
                                        {sub.name}
                                      </span>
                                    ))}
                                  </div>
                                </td>
                                <td className="py-2.5 text-right whitespace-nowrap">
                                  <button
                                    type="button"
                                    onClick={() => setEditingCategory(cat)}
                                    className="px-2.5 py-1 rounded bg-slate-900 hover:bg-slate-800 text-white font-bold inline-flex items-center gap-1 shadow-xs transition"
                                  >
                                    <Edit3 className="w-3 h-3" /> Edit
                                  </button>
                                </td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>

                      <form
                        onSubmit={handleCreateCategory}
                        className="mt-4 pt-4 border-t border-slate-200 flex flex-wrap items-end gap-3 text-xs bg-slate-50 p-3.5 rounded-xl border"
                      >
                        <div>
                          <label className="block font-bold text-slate-700 mb-1">
                            New Department Name *
                          </label>
                          <input
                            type="text"
                            required
                            maxLength={160}
                            value={catName}
                            onChange={(e) => setCatName(e.target.value)}
                            placeholder="e.g., Ceylon Tea & Coffee"
                            className="px-3 py-2 rounded-lg border border-slate-300 bg-white"
                          />
                        </div>
                        <div className="flex-1 min-w-[200px]">
                          <label className="block font-bold text-slate-700 mb-1">
                            Homepage 2x2 Quad Card Headline *
                          </label>
                          <input
                            type="text"
                            required
                            maxLength={160}
                            value={catHeadline}
                            onChange={(e) => setCatHeadline(e.target.value)}
                            placeholder="e.g., Freshly Brewed Ceylon Tea & Estate Coffee"
                            className="w-full px-3 py-2 rounded-lg border border-slate-300 bg-white"
                          />
                        </div>
                        <button
                          type="submit"
                          disabled={busy}
                          className="px-4 py-2 rounded-lg bg-slate-900 hover:bg-slate-800 text-white font-bold inline-flex items-center gap-1.5 transition disabled:opacity-50"
                        >
                          <Plus className="w-3.5 h-3.5" />
                          Add Department
                        </button>
                      </form>
                    </div>
                  </div>
                )
              )}
            </>
          )}

          {/* ORDERS & SUPPORT REQUESTS */}
          {active === 'orders' && (
            <div className="space-y-5">
              <div className="bg-white rounded-xl border border-slate-200 p-5 shadow-sm space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <h2 className="text-sm font-extrabold text-slate-900">
                      Orders Lookup ({rows.length})
                    </h2>
                    <p className="text-xs text-slate-500">
                      Inspect order status and customer delivery details, or submit refund/return/cancellation requests for owner review.
                    </p>
                  </div>
                  <form
                    className="flex flex-wrap items-center gap-2 text-xs"
                    onSubmit={(e) => {
                      e.preventDefault();
                      setQuery(search.trim());
                    }}
                  >
                    <input
                      aria-label="Find by order number"
                      placeholder="Find by order number..."
                      maxLength={120}
                      value={search}
                      onChange={(e) => setSearch(e.target.value)}
                      className="px-3 py-1.5 rounded-lg border border-slate-300 text-xs w-48 sm:w-56"
                    />
                    <button
                      type="submit"
                      className="px-3 py-1.5 rounded-lg bg-slate-900 hover:bg-slate-800 text-white font-bold transition"
                    >
                      Search
                    </button>
                  </form>
                </div>

                {loading && !rows.length ? (
                  <p role="status" className="py-6 text-center text-xs text-slate-500">
                    Loading operations…
                  </p>
                ) : rows.length === 0 ? (
                  <p className="py-8 text-center text-xs text-slate-500">No records in this module.</p>
                ) : (
                  <div className="grid md:grid-cols-2 gap-3 text-xs">
                    {rows.map((row) => (
                      <article key={row._id} className="border border-slate-200 rounded-xl bg-slate-50/50 p-4 space-y-1.5 min-w-0 break-words">
                        <div className="flex items-center justify-between gap-2">
                          <h3 className="font-bold text-slate-900">{row.orderNumber}</h3>
                          <StatusBadge status={row.overallStatus || 'pending'} />
                        </div>
                        <p className="text-slate-600">{row.customerEmail} {row.customerPhone}</p>
                        <p className="text-slate-500">
                          {[
                            row.shippingAddress?.recipientName,
                            row.shippingAddress?.addressLine1,
                            row.shippingAddress?.addressLine2,
                            row.shippingAddress?.city,
                            row.shippingAddress?.district
                          ]
                            .filter(Boolean)
                            .join(', ')}
                        </p>
                        {adminOrderPath(row._id) && (
                          <Link
                            to={adminOrderPath(row._id)}
                            className="inline-block pt-1 font-bold text-sky-700 hover:text-sky-900 underline"
                          >
                            View order details
                          </Link>
                        )}
                      </article>
                    ))}
                  </div>
                )}

                {data?.nextCursor && (
                  <div className="pt-2 flex justify-center">
                    <button
                      type="button"
                      disabled={loading}
                      onClick={() => load(data.nextCursor)}
                      className="px-4 py-2 rounded-lg border border-slate-300 bg-white hover:bg-slate-50 text-xs font-bold text-slate-800 disabled:opacity-50"
                    >
                      Load more
                    </button>
                  </div>
                )}
              </div>
              <OperationRequests />
            </div>
          )}

          {/* OPERATIONAL REPORTS */}
          {active === 'reports' && (
            <div className="bg-white rounded-xl border border-slate-200 p-5 shadow-sm space-y-4">
              <h2 className="text-sm font-extrabold text-slate-900">Fulfillment Counts</h2>
              {loading && !data ? (
                <p role="status" className="py-6 text-xs text-slate-500">Loading operations…</p>
              ) : (
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                  {(data?.counts || []).map((row) => (
                    <div key={row._id || 'unknown'} className="rounded-xl border border-slate-200 bg-slate-50 p-4">
                      <div className="text-[11px] font-bold uppercase text-slate-500">
                        {row._id || 'Unspecified'}
                      </div>
                      <div className="text-xl font-extrabold text-slate-900 mt-1">{row.count}</div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          {/* OWN OPERATIONAL AUDIT HISTORY */}
          {active === 'audit' && (
            <div className="bg-white rounded-xl border border-slate-200 p-5 shadow-sm space-y-4">
              <h2 className="text-sm font-extrabold text-slate-900">
                Own Operational Audit History ({rows.length})
              </h2>
              {loading && !rows.length ? (
                <p role="status" className="py-6 text-xs text-slate-500">Loading operations…</p>
              ) : rows.length === 0 ? (
                <p className="py-8 text-center text-xs text-slate-500">No records in this module.</p>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-left text-xs">
                    <thead>
                      <tr className="border-b border-slate-200 text-slate-500">
                        <th className="py-2 pr-3">Event</th>
                        <th className="py-2 pr-3">Outcome</th>
                        <th className="py-2 pr-3">Request</th>
                        <th className="py-2 text-right">Timestamp</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {rows.map((row) => (
                        <tr key={row._id}>
                          <td className="py-2.5 pr-3 font-semibold text-slate-900">{row.event}</td>
                          <td className="py-2.5 pr-3">
                            <StatusBadge status={row.outcome === 'denied' ? 'rejected' : 'approved'} />
                          </td>
                          <td className="py-2.5 pr-3 font-mono text-slate-600">
                            {row.method} {row.path}
                          </td>
                          <td className="py-2.5 text-right text-slate-500 whitespace-nowrap">
                            {new Date(row.createdAt).toLocaleString()}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}

              {data?.nextCursor && (
                <div className="pt-2 flex justify-center">
                  <button
                    type="button"
                    disabled={loading}
                    onClick={() => load(data.nextCursor)}
                    className="px-4 py-2 rounded-lg border border-slate-300 bg-white hover:bg-slate-50 text-xs font-bold text-slate-800 disabled:opacity-50"
                  >
                    Load more
                  </button>
                </div>
              )}
            </div>
          )}
        </div>
      )}

      {/* Modals */}
      {editingProduct && (
        <ProductEditorModal
          key={editingProduct._id}
          product={editingProduct}
          user={user}
          onCancel={() => setEditingProduct(null)}
          onSave={() => {
            setEditingProduct(null);
            load();
          }}
        />
      )}

      {reviewingSeller && (
        <SellerReviewModal
          key={reviewingSeller.seller._id}
          seller={reviewingSeller.seller}
          initialStatus={reviewingSeller.initialStatus}
          busy={busy}
          onCancel={() => setReviewingSeller(null)}
          onSave={async (id, body) => {
            const ok = await mutate('/admin/sellers/' + encodeURIComponent(id) + '/status', body);
            if (ok) setReviewingSeller(null);
          }}
        />
      )}

      {editingCategory && (
        <CategoryEditModal
          key={editingCategory._id}
          category={editingCategory}
          showToast={showToast}
          onCancel={() => setEditingCategory(null)}
          onSaved={() => {
            setEditingCategory(null);
            load();
          }}
        />
      )}
    </main>
  );
}
