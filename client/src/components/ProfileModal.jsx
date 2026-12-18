import React, { useState, useEffect } from 'react';
import { X, Camera, User, Phone, Building2, Mail, Save, Trash2, AlertCircle, CheckCircle2, ShieldCheck } from 'lucide-react';
import { updateUserProfile, isPortalAdmin } from '../services/api';

function compressAvatarToDataUrl(file) {
  return new Promise((resolve, reject) => {
    if (!file) return reject(new Error('No image selected.'));
    const allowed = ['image/png', 'image/jpeg', 'image/jpg', 'image/webp'];
    if (!allowed.includes(String(file.type || '').toLowerCase())) {
      return reject(new Error('Please upload a PNG, JPEG, or WebP photo.'));
    }
    if (file.size > 8 * 1024 * 1024) {
      return reject(new Error('Image must be under 8 MB before resizing.'));
    }
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('Could not read image file.'));
    reader.onload = () => {
      const img = new Image();
      img.onerror = () => reject(new Error('Unsupported or corrupted image file.'));
      img.onload = () => {
        const size = 160;
        const canvas = document.createElement('canvas');
        canvas.width = size;
        canvas.height = size;
        const ctx = canvas.getContext('2d');
        const minSide = Math.min(img.width, img.height);
        const sx = (img.width - minSide) / 2;
        const sy = (img.height - minSide) / 2;
        ctx.drawImage(img, sx, sy, minSide, minSide, 0, 0, size, size);
        const dataUrl = canvas.toDataURL('image/jpeg', 0.84);
        resolve(dataUrl);
      };
      img.src = reader.result;
    };
    reader.readAsDataURL(file);
  });
}

export default function ProfileModal({ isOpen, onClose, currentUser, onProfileUpdated }) {
  const [name, setName] = useState(currentUser?.name || '');
  const [phone, setPhone] = useState(currentUser?.phone || '');
  const [department, setDepartment] = useState(currentUser?.department || 'Analytics');
  const [avatar, setAvatar] = useState(currentUser?.avatar || '');
  const [saving, setSaving] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  const [successMsg, setSuccessMsg] = useState('');

  useEffect(() => {
    if (isOpen && currentUser) {
      setName(currentUser.name || '');
      setPhone(currentUser.phone || '');
      setDepartment(currentUser.department || 'Analytics');
      setAvatar(currentUser.avatar || '');
      setErrorMsg('');
      setSuccessMsg('');
    }
  }, [isOpen, currentUser]);

  if (!isOpen) return null;

  const handlePhotoChange = async (e) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setErrorMsg('');
    try {
      const compressed = await compressAvatarToDataUrl(file);
      setAvatar(compressed);
    } catch (err) {
      setErrorMsg(err.message || 'Could not process selected photo.');
    }
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    setErrorMsg('');
    setSuccessMsg('');
    setSaving(true);
    try {
      const res = await updateUserProfile({
        name: name.trim(),
        phone: phone.trim(),
        department: department.trim(),
        avatar: avatar || null
      });
      if (res?.success && res.user) {
        try {
          localStorage.removeItem('campus_token');
          localStorage.setItem('campus_user', JSON.stringify(res.user));
        } catch {
          // ignore
        }
        onProfileUpdated(res.user, res.token || null);
        setSuccessMsg('Profile saved!');
        setTimeout(() => onClose(), 550);
      }
    } catch (err) {
      setErrorMsg(err.response?.data?.error || err.message || 'Could not save profile.');
    } finally {
      setSaving(false);
    }
  };

  const isAdmin = isPortalAdmin(currentUser);

  return (
    <div
      className="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-sm flex items-center justify-center p-3 sm:p-4"
      onClick={onClose}
    >
      <div
        className="w-full max-w-md bg-white rounded-2xl border border-[#EAEFF6] shadow-2xl overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        <div
          className="px-5 py-4 text-white flex items-center justify-between"
          style={{ background: 'linear-gradient(120deg, #5267F2 0%, #7C5CF6 100%)' }}
        >
          <div>
            <h3 className="text-base font-extrabold">Your Portal Profile</h3>
            <p className="text-[11px] text-blue-100">Update your display name, contact number &amp; photo</p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg bg-white/15 hover:bg-white/25 text-white transition-colors"
            aria-label="Close profile dialog"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-5 space-y-4">
          {errorMsg && (
            <div className="px-3 py-2 rounded-xl bg-[#FCEFEB] border border-[#F8D4CD] text-[#C84333] text-xs flex items-center gap-2">
              <AlertCircle className="w-4 h-4 flex-shrink-0" />
              <span>{errorMsg}</span>
            </div>
          )}
          {successMsg && (
            <div className="px-3 py-2 rounded-xl bg-[#EAF8F1] border border-[#B6E8CF] text-[#1E7C50] text-xs flex items-center gap-2">
              <CheckCircle2 className="w-4 h-4 flex-shrink-0" />
              <span>{successMsg}</span>
            </div>
          )}

          {/* Avatar Upload & Live Preview */}
          <div className="flex items-center gap-4 p-3 rounded-2xl bg-[#F7F9FC] border border-[#E5EAF3]">
            <div className="w-16 h-16 rounded-full bg-[#5267F2] text-white font-extrabold text-xl flex items-center justify-center overflow-hidden border-2 border-white shadow-md flex-shrink-0">
              {avatar ? (
                <img src={avatar} alt={name || 'Profile'} className="w-full h-full object-cover" />
              ) : (
                String(name || currentUser?.email || 'U')[0].toUpperCase()
              )}
            </div>
            <div className="flex-1 min-w-0 space-y-1.5">
              <div className="flex flex-wrap items-center gap-2">
                <label className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#5267F2] hover:bg-[#4356E0] text-white text-xs font-bold cursor-pointer transition-colors">
                  <Camera className="w-3.5 h-3.5" />
                  Upload Photo
                  <input
                    type="file"
                    accept="image/png,image/jpeg,image/webp"
                    onChange={handlePhotoChange}
                    className="hidden"
                  />
                </label>
                {avatar && (
                  <button
                    type="button"
                    onClick={() => setAvatar('')}
                    className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-[#FCEFEB] hover:bg-[#F9DFD8] text-[#D95344] text-xs font-bold transition-colors"
                  >
                    <Trash2 className="w-3 h-3" />
                    Remove
                  </button>
                )}
              </div>
              <p className="text-[10px] text-[#8A94A6]">
                PNG, JPEG or WebP — auto-resized cleanly to square thumbnail.
              </p>
            </div>
          </div>

          <div className="space-y-3 text-xs">
            <div>
              <label className="block text-[11px] font-bold text-[#525E75] mb-1">Full Name</label>
              <div className="flex items-center gap-2 px-3 py-2 rounded-xl bg-[#F7F9FC] border border-[#E5EAF3] focus-within:border-[#5267F2]">
                <User className="w-4 h-4 text-[#8A94A6]" />
                <input
                  type="text"
                  required
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="Enter your full name"
                  className="w-full bg-transparent text-sm font-medium text-[#1D2433] focus:outline-none"
                />
              </div>
            </div>

            <div>
              <label className="block text-[11px] font-bold text-[#525E75] mb-1">Contact Number</label>
              <div className="flex items-center gap-2 px-3 py-2 rounded-xl bg-[#F7F9FC] border border-[#E5EAF3] focus-within:border-[#5267F2]">
                <Phone className="w-4 h-4 text-[#8A94A6]" />
                <input
                  type="tel"
                  value={phone}
                  onChange={(e) => setPhone(e.target.value)}
                  placeholder="+91 9876543210"
                  className="w-full bg-transparent text-sm font-medium text-[#1D2433] focus:outline-none"
                />
              </div>
            </div>

            <div>
              <label className="block text-[11px] font-bold text-[#525E75] mb-1">Department / Role Label</label>
              <div className="flex items-center gap-2 px-3 py-2 rounded-xl bg-[#F7F9FC] border border-[#E5EAF3] focus-within:border-[#5267F2]">
                <Building2 className="w-4 h-4 text-[#8A94A6]" />
                <input
                  type="text"
                  value={department}
                  onChange={(e) => setDepartment(e.target.value)}
                  placeholder="e.g. Faculty, Student, Data Science"
                  className="w-full bg-transparent text-sm font-medium text-[#1D2433] focus:outline-none"
                />
              </div>
            </div>

            <div className="flex items-center justify-between px-3 py-2 rounded-xl bg-[#F4F6FA] text-[11px] text-[#64748B]">
              <span className="inline-flex items-center gap-1.5 truncate">
                <Mail className="w-3.5 h-3.5 text-[#5267F2]" />
                <strong className="truncate">{currentUser?.email}</strong>
              </span>
              {isAdmin && (
                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-[#EEF0FE] text-[#5267F2] font-bold text-[10px]">
                  <ShieldCheck className="w-3 h-3" />
                  Admin
                </span>
              )}
            </div>
          </div>

          <div className="flex items-center justify-end gap-2 pt-2 border-t border-[#EDF1F7]">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 rounded-xl bg-[#F4F6FA] hover:bg-[#E8ECF5] text-xs font-bold text-[#525E75]"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={saving}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#5267F2] hover:bg-[#4356E0] text-white text-xs font-bold shadow-sm disabled:opacity-60"
            >
              <Save className="w-3.5 h-3.5" />
              {saving ? 'Saving...' : 'Save Profile'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
