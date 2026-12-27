"use client";

import { useEffect, useRef, useState } from "react";
import { Camera, ImagePlus, X } from "lucide-react";
import { ALLOWED_MIME, MAX_PHOTOS, photoError } from "@/lib/photo";
import type { PhotoDTO } from "@/types/visit";
import styles from "./Visit.module.css";

type UploadedPhoto = Pick<PhotoDTO, "filename" | "size" | "mimeType"> & { url: string };
export type DraftPhoto = UploadedPhoto | { url: string; file: File };

interface PhotoUploaderProps {
  value: DraftPhoto[];
  onChange: (photos: DraftPhoto[]) => void;
}

export default function PhotoUploader({ value, onChange }: PhotoUploaderProps) {
  const library = useRef<HTMLInputElement>(null);
  const camera = useRef<HTMLInputElement>(null);
  const urls = useRef(new Set<string>());
  const [error, setError] = useState("");
  const full = value.length >= MAX_PHOTOS;

  useEffect(() => {
    const current = urls.current;
    return () => { for (const url of current) URL.revokeObjectURL(url); };
  }, []);

  function select(event: React.ChangeEvent<HTMLInputElement>) {
    const files = Array.from(event.currentTarget.files ?? []);
    event.currentTarget.value = "";
    if (!files.length) return;
    const message = photoError(files, value.length);
    setError(message || "");
    if (message) return;

    const additions = files.map((file) => {
      const url = URL.createObjectURL(file);
      urls.current.add(url);
      return { url, file };
    });
    onChange([...value, ...additions]);
  }

  function remove(photo: DraftPhoto) {
    if (urls.current.delete(photo.url)) URL.revokeObjectURL(photo.url);
    setError("");
    onChange(value.filter((p) => p !== photo));
  }

  return (
    <div className={styles.uploader}>
      <input ref={library} hidden type="file" accept={[...ALLOWED_MIME.keys()].join(",")} multiple onChange={select} />
      <input ref={camera} hidden type="file" accept="image/*" capture="environment" onChange={select} />
      <div className={styles.uploadActions}>
        <button type="button" className="btn" disabled={full} onClick={() => camera.current?.click()}>
          <Camera size={17} />拍照
        </button>
        <button type="button" className="btn" disabled={full} onClick={() => library.current?.click()}>
          <ImagePlus size={17} />选择照片
        </button>
      </div>
      <p className="meta">{value.length} / {MAX_PHOTOS} 张 · 每张不超过 8 MB，保存时上传</p>
      {error && <p className="notice error" role="alert">{error}</p>}
      {!!value.length && (
        <ul className={styles.photos}>
          {value.map((photo, index) => (
            <li key={photo.url}>
              <img src={photo.url} alt={"门头照片 " + (index + 1)} />
              <button type="button" className={styles.remove} aria-label={"移除照片 " + (index + 1)}
                onClick={() => remove(photo)}><X size={16} /></button>
              {index === 0 ? <span className={styles.primaryTag}>主图</span> : (
                <button type="button" className={styles.makePrimary}
                  aria-label={"将照片 " + (index + 1) + " 设为主图"}
                  onClick={() => onChange([photo, ...value.filter((p) => p !== photo)])}>
                  设为主图
                </button>
              )}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
