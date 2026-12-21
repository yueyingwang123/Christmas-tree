import { useRef } from 'react';
import { ImagePlus, Trash2, X } from 'lucide-react';
import type { UploadedPhoto } from '../types/lumina';

interface PhotoGalleryPanelProps {
  photos: UploadedPhoto[];
  treeOrnamentCount: number;
  uploadError: string | null;
  onUploadFiles: (files: FileList) => void;
  onRemovePhoto: (id: string) => void;
  onClearOrnaments: () => void;
  onInspectPhoto: (photoId: string) => void;
}

export function PhotoGalleryPanel({
  photos,
  treeOrnamentCount,
  uploadError,
  onUploadFiles,
  onRemovePhoto,
  onClearOrnaments,
  onInspectPhoto,
}: PhotoGalleryPanelProps) {
  const inputRef = useRef<HTMLInputElement | null>(null);

  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2 text-xs text-[#C6C0B4]">
          <span className="font-medium text-[#F4EFE6]">Personal Polaroid Ornaments</span>
          <span aria-hidden="true" className="text-white/30">·</span>
          <span className="tabular-nums">{photos.length} uploaded</span>
          <span aria-hidden="true" className="text-white/30">·</span>
          <span className="tabular-nums text-[#E6CE9A]">
            {treeOrnamentCount} on tree
          </span>
        </div>

        <div className="flex items-center gap-2">
          {treeOrnamentCount > 0 && (
            <button
              type="button"
              onClick={onClearOrnaments}
              className="inline-flex min-h-[36px] items-center gap-1.5 border border-white/15 bg-white/5 px-3 py-1.5 text-xs font-medium text-[#D8D3C8] transition-colors hover:border-[#D4AF37]/50 hover:text-[#FAF6EE] whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Trash2 className="h-3.5 w-3.5" />
              Clear Tree Photos
            </button>
          )}
          <button
            type="button"
            onClick={() => inputRef.current?.click()}
            className="inline-flex min-h-[36px] items-center gap-1.5 border border-[#D4AF37]/60 bg-[#D4AF37]/15 px-3.5 py-1.5 text-xs font-semibold text-[#F6E2A6] transition-colors hover:bg-[#D4AF37]/25 whitespace-nowrap shrink-0 cursor-pointer"
          >
            <ImagePlus className="h-3.5 w-3.5" />
            Upload Photos
          </button>
          <input
            ref={inputRef}
            type="file"
            multiple
            accept=".jpg,.jpeg,.png,.webp,image/jpeg,image/png,image/webp"
            className="hidden"
            onChange={(e) => {
              if (e.target.files && e.target.files.length > 0) {
                onUploadFiles(e.target.files);
                e.target.value = '';
              }
            }}
          />
        </div>
      </div>

      {uploadError && (
        <p className="border border-[#8C1626] bg-[#6B0F1A]/35 px-3 py-2 text-xs text-[#F7D7DC]">
          {uploadError}
        </p>
      )}

      {photos.length === 0 ? (
        <div className="border border-dashed border-[#D4AF37]/30 bg-[#0A120E] px-4 py-3 text-xs leading-relaxed text-[#B8B2A6]">
          Upload your photos (JPG, PNG, or WebP) to hang crisp Polaroids on the Christmas tree.
          Use the <span className="font-medium text-[#E6CE9A]">Thumb-Index Pinch</span> gesture to
          pull a photo forward and enlarge it in front of you.
        </div>
      ) : (
        <div className="custom-scrollbar flex gap-2.5 overflow-x-auto pb-1">
          {photos.map((photo, idx) => (
            <div
              key={photo.id}
              onClick={() => onInspectPhoto(photo.id)}
              title="Click or pinch in camera to enlarge"
              className="group relative h-20 w-20 shrink-0 overflow-hidden border border-[#D4AF37]/35 bg-[#0A120E] cursor-pointer"
            >
              <img
                src={photo.url}
                alt={photo.name}
                referrerPolicy="no-referrer"
                className="h-full w-full object-cover"
              />
              <div className="pointer-events-none absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/85 via-black/40 to-transparent px-1.5 py-1 text-[10px] text-[#FAF6EE] tabular-nums">
                #{idx + 1}
              </div>
              <button
                type="button"
                aria-label={`Remove ${photo.name}`}
                onClick={(e) => {
                  e.stopPropagation();
                  onRemovePhoto(photo.id);
                }}
                className="absolute right-1 top-1 flex h-5 w-5 items-center justify-center bg-black/75 text-[#FAF6EE] opacity-0 transition-opacity hover:bg-[#8C1626] group-hover:opacity-100 focus-visible:opacity-100 cursor-pointer"
              >
                <X className="h-3 w-3" />
              </button>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
