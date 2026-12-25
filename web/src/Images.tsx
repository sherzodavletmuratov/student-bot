import { useCallback, useEffect, useRef, useState } from "react";
import { supabase } from "./supabase.ts";

const BUCKET = "task-images";
const MAX_SIDE = 1600;

/** Shrinks a photo to at most 1600 px and re-encodes it as JPEG so the free 1 GB lasts. */
async function shrink(file: File): Promise<Blob> {
  const bmp = await createImageBitmap(file, { imageOrientation: "from-image" });
  const k = Math.min(1, MAX_SIDE / Math.max(bmp.width, bmp.height));
  const c = document.createElement("canvas");
  c.width = Math.max(1, Math.round(bmp.width * k)); c.height = Math.max(1, Math.round(bmp.height * k));
  const g = c.getContext("2d")!;
  g.fillStyle = "#fff"; g.fillRect(0, 0, c.width, c.height);
  g.drawImage(bmp, 0, 0, c.width, c.height);
  bmp.close();
  return await new Promise<Blob>((ok, no) => c.toBlob((b) => (b ? ok(b) : no(new Error("toBlob"))), "image/jpeg", 0.82));
}

export function useTaskImages(userId: number | null, taskId: string, paths: string[], onChange: (p: string[]) => void) {
  const [urls, setUrls] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const cur = useRef(paths);
  cur.current = paths;

  useEffect(() => {
    const missing = paths.filter((p) => !urls[p]);
    if (missing.length === 0) return;
    let live = true;
    supabase.storage.from(BUCKET).createSignedUrls(missing, 3600).then(({ data, error }) => {
      if (!live) return;
      if (error) { setErr(error.message); return; }
      setUrls((u) => { const n = { ...u }; data?.forEach((d) => { if (d.path && d.signedUrl) n[d.path] = d.signedUrl; }); return n; });
    });
    return () => { live = false; };
  }, [paths]); // eslint-disable-line react-hooks/exhaustive-deps

  const upload = useCallback(async (files: File[]) => {
    const imgs = files.filter((f) => f.type.startsWith("image/"));
    if (imgs.length === 0 || userId === null) return;
    setBusy(true); setErr("");
    const added: string[] = [];
    for (const f of imgs) {
      try {
        const blob = await shrink(f);
        const path = `${userId}/${taskId}/${crypto.randomUUID()}.jpg`;
        const { error } = await supabase.storage.from(BUCKET).upload(path, blob, { contentType: "image/jpeg" });
        if (error) throw new Error(error.message);
        added.push(path);
      } catch (e) {
        setErr(`Rasm yuklanmadi: ${(e as Error).message}`);
      }
    }
    if (added.length) onChange([...cur.current, ...added]);
    setBusy(false);
  }, [userId, taskId, onChange]);

  const remove = useCallback(async (path: string) => {
    onChange(cur.current.filter((p) => p !== path));
    const { error } = await supabase.storage.from(BUCKET).remove([path]);
    if (error) setErr(error.message);
  }, [onChange]);

  return { urls, busy, err, upload, remove };
}

export function ImageStrip({ paths, imgs }: { paths: string[]; imgs: ReturnType<typeof useTaskImages> }) {
  const [open, setOpen] = useState<string | null>(null);
  useEffect(() => {
    if (!open) return;
    const esc = (e: KeyboardEvent) => e.key === "Escape" && setOpen(null);
    window.addEventListener("keydown", esc);
    return () => window.removeEventListener("keydown", esc);
  }, [open]);
  return (
    <div className="imgs">
      <div className="imgs-row">
        {paths.map((p) => (
          <button key={p} className="timg" aria-label="Rasmni ochish" onClick={() => setOpen(p)}>
            {imgs.urls[p] ? <img src={imgs.urls[p]} alt="" loading="lazy" /> : <span className="timg-ph" />}
          </button>
        ))}
        <label className={"imgadd" + (imgs.busy ? " busy" : "")} title="Rasm qo'shish (yoki Cmd+V bilan qo'ying)">
          <input type="file" accept="image/*" multiple hidden onChange={(e) => { imgs.upload([...(e.target.files ?? [])]); e.target.value = ""; }} />
          {imgs.busy ? "…" : "🖼 Rasm"}
        </label>
      </div>
      {imgs.err && <div className="err bar">{imgs.err}</div>}
      {open && (
        <div className="lightbox" onClick={() => setOpen(null)}>
          {imgs.urls[open] && <img src={imgs.urls[open]} alt="" onClick={(e) => e.stopPropagation()} />}
          <div className="lb-act" onClick={(e) => e.stopPropagation()}>
            <button onClick={() => { if (confirm("Rasm o'chirilsinmi?")) { imgs.remove(open); setOpen(null); } }}>O'chirish</button>
            <button onClick={() => setOpen(null)}>Yopish</button>
          </div>
        </div>
      )}
    </div>
  );
}
