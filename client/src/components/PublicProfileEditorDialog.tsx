import { useEffect, useState } from 'react';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import {
  Loader2,
  Upload,
  X,
  Globe,
  MapPin,
  Instagram,
  Youtube,
  Link as LinkIcon,
  Smartphone,
  Sparkles,
  ImagePlus,
  Camera,
  Layers,
  Search,
} from 'lucide-react';
import { useQueryClient } from '@tanstack/react-query';
import { useToast } from '@/hooks/use-toast';

interface PublicProfileEditorDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onSaved?: (newSlug: string) => void;
}

function formatSlugInput(val: string) {
  return val
    .toLowerCase()
    .replace(/[^a-z0-9-\s]+/g, '')
    .replace(/\s+/g, '-')
    .replace(/-+/g, '-');
}

export function PublicProfileEditorDialog({
  open,
  onOpenChange,
  onSaved,
}: PublicProfileEditorDialogProps) {
  const { toast } = useToast();
  const queryClient = useQueryClient();

  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [uploadingAvatar, setUploadingAvatar] = useState(false);
  const [uploadingCover, setUploadingCover] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');

  const [form, setForm] = useState({
    businessName: '',
    businessLogo: '',
    studioCoverUrl: '',
    studioSlug: '',
    creatorType: 'studio' as 'studio' | 'lab',
    isDirectoryListed: false,
    studioTagline: '',
    studioBio: '',
    studioLocation: '',
    contactWhatsApp: '',
    studioInstagram: '',
    studioYoutube: '',
    studioWebsite: '',
  });

  useEffect(() => {
    if (!open) return;
    setErrorMsg('');
    setLoading(true);
    fetch('/api/settings')
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (!data) return;
        const ct: 'studio' | 'lab' = data.creatorType === 'lab' ? 'lab' : 'studio';
        setForm({
          businessName: data.businessName || '',
          businessLogo: data.businessLogo || '',
          studioCoverUrl: data.studioCoverUrl || '',
          studioSlug: data.studioSlug || data.publicProfileSlug || '',
          creatorType: ct,
          isDirectoryListed: data.isDirectoryListed === 1,
          studioTagline: data.studioTagline || '',
          studioBio: data.studioBio || '',
          studioLocation: data.studioLocation || '',
          contactWhatsApp: data.contactWhatsApp || '',
          studioInstagram: data.studioInstagram || '',
          studioYoutube: data.studioYoutube || '',
          studioWebsite: data.studioWebsite || '',
        });
      })
      .finally(() => setLoading(false));
  }, [open]);

  const handleAvatarUpload = async (file: File) => {
    const fd = new FormData();
    fd.append('logo', file);
    setUploadingAvatar(true);
    try {
      const res = await fetch('/api/settings/logo', { method: 'POST', body: fd });
      if (!res.ok) throw new Error('Upload failed');
      const data = await res.json();
      setForm((p) => ({ ...p, businessLogo: data.logoUrl }));
    } catch {
      toast({ title: 'Could not upload profile photo', variant: 'destructive' });
    } finally {
      setUploadingAvatar(false);
    }
  };

  const handleCoverUpload = async (file: File) => {
    setUploadingCover(true);
    try {
      const presignRes = await fetch('/api/s3-presigned-url', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          folder: 'eventfold_brand',
          contentType: file.type || 'image/jpeg',
        }),
      });
      if (!presignRes.ok) throw new Error('Failed to get upload URL');
      const { uploadUrl, finalUrl } = await presignRes.json();

      const putRes = await fetch(uploadUrl, {
        method: 'PUT',
        body: file,
        headers: { 'Content-Type': file.type || 'image/jpeg' },
      });
      if (!putRes.ok) throw new Error('Cover upload failed');
      setForm((p) => ({ ...p, studioCoverUrl: finalUrl }));
    } catch {
      toast({ title: 'Could not upload cover image', variant: 'destructive' });
    } finally {
      setUploadingCover(false);
    }
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg('');
    setSaving(true);
    try {
      const cleanSlug = formatSlugInput(form.studioSlug).replace(/^-+|-+$/g, '');
      const res = await fetch('/api/settings', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          ...form,
          studioSlug: cleanSlug,
          isDirectoryListed: form.isDirectoryListed ? 1 : 0,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setErrorMsg(data.error || 'Could not update profile');
        return;
      }

      await queryClient.invalidateQueries({ queryKey: ['/api/settings'] });
      await queryClient.invalidateQueries({ queryKey: ['/api/directory'] });
      toast({
        title: 'Public Profile Updated',
        description: 'Your customized studio page is now live.',
      });
      onOpenChange(false);
      if (onSaved && data.publicProfileSlug) {
        onSaved(data.publicProfileSlug);
      }
    } catch {
      setErrorMsg('Network error. Please try again.');
    } finally {
      setSaving(false);
    }
  };

  const previewSlug = formatSlugInput(form.studioSlug).replace(/^-+|-+$/g, '') || 'your-studio';

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-2xl bg-[#0a0a0d] border-white/10 text-white rounded-3xl p-6 max-h-[90vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle className="text-xl font-bold flex items-center gap-2">
            <Sparkles className="w-5 h-5 text-primary" /> Customize Public Profile
          </DialogTitle>
          <DialogDescription className="text-white/40 text-xs">
            Personalize your public studio profile, URL handle, cover, bio, and social links.
          </DialogDescription>
        </DialogHeader>

        {loading ? (
          <div className="py-16 flex justify-center">
            <Loader2 className="w-7 h-7 animate-spin text-primary" />
          </div>
        ) : (
          <form onSubmit={handleSave} className="space-y-6 pt-2">
            {/* Cover Banner + Avatar */}
            <div className="space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <Label className="text-[11px] font-bold uppercase tracking-widest text-white/40">
                  Cover Banner &amp; Profile Photo
                </Label>
                <span className="text-[11px] text-white/45">
                  Banner: <strong className="text-white/75">1500 &times; 400 px</strong> (wide) &middot; DP: <strong className="text-white/75">500 &times; 500 px</strong>
                </span>
              </div>
              <div className="relative rounded-2xl border border-white/10 overflow-hidden bg-gradient-to-r from-primary/20 via-[#121218] to-[#FF9933]/15 h-32 flex items-center justify-center">
                {form.studioCoverUrl && (
                  <img
                    src={form.studioCoverUrl}
                    alt="Studio Cover"
                    className="w-full h-full object-cover"
                  />
                )}
                <div className="absolute inset-0 bg-black/40 flex items-center justify-center gap-2">
                  <label className="cursor-pointer inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-black/70 hover:bg-black/90 border border-white/15 text-xs font-bold text-white transition-colors">
                    {uploadingCover ? (
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    ) : (
                      <ImagePlus className="w-3.5 h-3.5 text-primary" />
                    )}
                    {form.studioCoverUrl ? 'Change Cover' : 'Upload Cover Banner'}
                    <input
                      type="file"
                      accept="image/*"
                      className="hidden"
                      onChange={(e) => {
                        const f = e.target.files?.[0];
                        if (f) handleCoverUpload(f);
                      }}
                    />
                  </label>
                  {form.studioCoverUrl && (
                    <Button
                      type="button"
                      size="sm"
                      variant="ghost"
                      onClick={() => setForm((p) => ({ ...p, studioCoverUrl: '' }))}
                      className="h-8 px-2.5 rounded-xl bg-black/70 hover:bg-red-500/80 text-white/80 text-xs"
                    >
                      <X className="w-3.5 h-3.5" />
                    </Button>
                  )}
                </div>
              </div>

              <div className="flex items-center gap-4 pt-1">
                <div className="relative w-16 h-16 rounded-full border-2 border-primary/50 bg-white/5 overflow-hidden flex items-center justify-center shrink-0">
                  {form.businessLogo ? (
                    <img src={form.businessLogo} alt="Avatar" className="w-full h-full object-cover" />
                  ) : (
                    <span className="text-xl font-bold text-white/40">
                      {(form.businessName || 'E').charAt(0).toUpperCase()}
                    </span>
                  )}
                  {uploadingAvatar && (
                    <div className="absolute inset-0 bg-black/70 flex items-center justify-center">
                      <Loader2 className="w-4 h-4 animate-spin text-primary" />
                    </div>
                  )}
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <label className="cursor-pointer inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-white/10 hover:bg-white/15 border border-white/10 text-xs font-bold">
                    <Upload className="w-3.5 h-3.5" /> Change Profile Photo
                    <input
                      type="file"
                      accept="image/*"
                      className="hidden"
                      onChange={(e) => {
                        const f = e.target.files?.[0];
                        if (f) handleAvatarUpload(f);
                      }}
                    />
                  </label>
                  {form.businessLogo && (
                    <Button
                      type="button"
                      variant="ghost"
                      size="sm"
                      onClick={() => setForm((p) => ({ ...p, businessLogo: '' }))}
                      className="text-xs text-red-400 hover:bg-red-500/10 rounded-xl"
                    >
                      Remove
                    </Button>
                  )}
                </div>
              </div>
            </div>

            {/* Category Selector for Directory Search */}
            <div className="space-y-2.5">
              <Label className="text-[11px] font-bold uppercase tracking-widest text-white/40">
                Profile Category (For Public Search)
              </Label>
              <div className="grid grid-cols-2 gap-2.5">
                {[
                  { key: 'studio' as const, label: 'Photographer / Studio', icon: Camera },
                  { key: 'lab' as const, label: 'Photo Lab', icon: Layers },
                ].map((opt) => {
                  const Icon = opt.icon;
                  const active = form.creatorType === opt.key;
                  return (
                    <button
                      key={opt.key}
                      type="button"
                      onClick={() => setForm((p) => ({ ...p, creatorType: opt.key }))}
                      className={`h-11 rounded-xl border text-xs font-bold flex items-center justify-center gap-2 transition-all ${
                        active
                          ? 'bg-primary text-white border-primary shadow-lg shadow-primary/20'
                          : 'bg-white/5 text-white/60 hover:text-white border-white/10 hover:bg-white/10'
                      }`}
                    >
                      <Icon className="w-3.5 h-3.5" />
                      {opt.label}
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Studio Name & Custom Handle */}
            <div className="grid sm:grid-cols-2 gap-4">
              <div className="space-y-2">
                <Label className="text-[11px] font-bold uppercase tracking-widest text-white/40">
                  Studio Name
                </Label>
                <Input
                  value={form.businessName}
                  onChange={(e) => setForm((p) => ({ ...p, businessName: e.target.value }))}
                  placeholder="e.g. Royale Wedding Studio"
                  className="bg-white/5 border-white/10 rounded-xl h-11"
                  required
                />
              </div>

              <div className="space-y-2">
                <Label className="text-[11px] font-bold uppercase tracking-widest text-white/40">
                  Public Profile Link Name
                </Label>
                <div className="relative">
                  <Globe className="w-4 h-4 text-white/30 absolute left-3.5 top-1/2 -translate-y-1/2" />
                  <Input
                    value={form.studioSlug}
                    onChange={(e) =>
                      setForm((p) => ({ ...p, studioSlug: formatSlugInput(e.target.value) }))
                    }
                    placeholder="royale-wedding-studio"
                    className="bg-white/5 border-white/10 rounded-xl h-11 pl-10 font-mono text-sm"
                  />
                </div>
                <p className="text-[10px] text-emerald-400/80 font-mono truncate">
                  /studio/{previewSlug}
                </p>
              </div>
            </div>

            {/* Tagline & Location */}
            <div className="grid sm:grid-cols-2 gap-4">
              <div className="space-y-2">
                <Label className="text-[11px] font-bold uppercase tracking-widest text-white/40">
                  Specialty / Tagline
                </Label>
                <Input
                  value={form.studioTagline}
                  onChange={(e) => setForm((p) => ({ ...p, studioTagline: e.target.value }))}
                  placeholder="e.g. Luxury Wedding & Pre-Wedding Studio"
                  className="bg-white/5 border-white/10 rounded-xl h-11"
                />
              </div>

              <div className="space-y-2">
                <Label className="text-[11px] font-bold uppercase tracking-widest text-white/40">
                  City / Location
                </Label>
                <div className="relative">
                  <MapPin className="w-4 h-4 text-white/30 absolute left-3.5 top-1/2 -translate-y-1/2" />
                  <Input
                    value={form.studioLocation}
                    onChange={(e) => setForm((p) => ({ ...p, studioLocation: e.target.value }))}
                    placeholder="e.g. Chandigarh, India"
                    className="bg-white/5 border-white/10 rounded-xl h-11 pl-10"
                  />
                </div>
              </div>
            </div>

            {/* Bio */}
            <div className="space-y-2">
              <Label className="text-[11px] font-bold uppercase tracking-widest text-white/40">
                Profile Bio
              </Label>
              <Textarea
                value={form.studioBio}
                onChange={(e) => setForm((p) => ({ ...p, studioBio: e.target.value }))}
                placeholder="Tell couples about your studio, photography style, and experience..."
                rows={3}
                maxLength={280}
                className="bg-white/5 border-white/10 rounded-xl resize-none"
              />
            </div>

            {/* Contact & Socials */}
            <div className="grid sm:grid-cols-2 gap-4">
              <div className="space-y-2">
                <Label className="text-[11px] font-bold uppercase tracking-widest text-white/40">
                  WhatsApp Number
                </Label>
                <div className="relative">
                  <Smartphone className="w-4 h-4 text-white/30 absolute left-3.5 top-1/2 -translate-y-1/2" />
                  <Input
                    value={form.contactWhatsApp}
                    onChange={(e) => setForm((p) => ({ ...p, contactWhatsApp: e.target.value }))}
                    placeholder="+91 98765 43210"
                    className="bg-white/5 border-white/10 rounded-xl h-11 pl-10"
                  />
                </div>
              </div>

              <div className="space-y-2">
                <Label className="text-[11px] font-bold uppercase tracking-widest text-white/40">
                  Instagram Handle / URL
                </Label>
                <div className="relative">
                  <Instagram className="w-4 h-4 text-white/30 absolute left-3.5 top-1/2 -translate-y-1/2" />
                  <Input
                    value={form.studioInstagram}
                    onChange={(e) => setForm((p) => ({ ...p, studioInstagram: e.target.value }))}
                    placeholder="@yourstudio or https://instagram.com/..."
                    className="bg-white/5 border-white/10 rounded-xl h-11 pl-10"
                  />
                </div>
              </div>

              <div className="space-y-2">
                <Label className="text-[11px] font-bold uppercase tracking-widest text-white/40">
                  YouTube Channel
                </Label>
                <div className="relative">
                  <Youtube className="w-4 h-4 text-white/30 absolute left-3.5 top-1/2 -translate-y-1/2" />
                  <Input
                    value={form.studioYoutube}
                    onChange={(e) => setForm((p) => ({ ...p, studioYoutube: e.target.value }))}
                    placeholder="https://youtube.com/@yourstudio"
                    className="bg-white/5 border-white/10 rounded-xl h-11 pl-10"
                  />
                </div>
              </div>

              <div className="space-y-2">
                <Label className="text-[11px] font-bold uppercase tracking-widest text-white/40">
                  Website
                </Label>
                <div className="relative">
                  <LinkIcon className="w-4 h-4 text-white/30 absolute left-3.5 top-1/2 -translate-y-1/2" />
                  <Input
                    value={form.studioWebsite}
                    onChange={(e) => setForm((p) => ({ ...p, studioWebsite: e.target.value }))}
                    placeholder="https://yourstudio.com"
                    className="bg-white/5 border-white/10 rounded-xl h-11 pl-10"
                  />
                </div>
              </div>
            </div>

            {/* Public Profile Visibility Toggle */}
            <label className="flex items-start gap-3 p-4 rounded-2xl bg-white/[0.03] border border-white/10 cursor-pointer hover:border-emerald-500/30 transition-colors">
              <input
                type="checkbox"
                checked={form.isDirectoryListed}
                onChange={(e) => setForm((p) => ({ ...p, isDirectoryListed: e.target.checked }))}
                className="mt-1 h-4 w-4 accent-emerald-500 rounded cursor-pointer"
              />
              <div className="space-y-0.5">
                <span className="text-xs font-bold text-white flex items-center gap-1.5">
                  <Search className="w-3.5 h-3.5 text-emerald-400" />
                  Make my Public Profile Live (/studio/{previewSlug} &amp; /explore)
                </span>
                <p className="text-[11px] text-white/45 leading-relaxed">
                  Turn ON to make your public profile link active and allow couples, photographers, and partner studios to discover you in search.
                </p>
              </div>
            </label>

            {errorMsg && (
              <p className="text-xs text-red-400 bg-red-500/10 border border-red-500/20 rounded-xl px-4 py-2.5">
                {errorMsg}
              </p>
            )}

            <div className="flex justify-end gap-3 pt-2">
              <Button
                type="button"
                variant="ghost"
                onClick={() => onOpenChange(false)}
                className="rounded-xl text-white/50 hover:text-white"
              >
                Cancel
              </Button>
              <Button
                type="submit"
                disabled={saving}
                className="rounded-xl px-8 bg-primary hover:bg-primary/90 font-bold"
              >
                {saving ? <Loader2 className="w-4 h-4 animate-spin mr-2" /> : null}
                Save Profile
              </Button>
            </div>
          </form>
        )}
      </DialogContent>
    </Dialog>
  );
}
