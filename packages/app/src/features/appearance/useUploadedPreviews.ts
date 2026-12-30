import { useEffect, useRef, useState } from 'react';
/** Preview only decoded raster formats. SVG previews use the server-sanitized saved asset. */
export function useUploadedPreviews() {
  const urls = useRef<string[]>([]);
  const [uploaded, setUploaded] = useState<Record<string, string>>({});
  useEffect(
    () => () => {
      for (const url of urls.current) URL.revokeObjectURL(url);
    },
    [],
  );
  return {
    uploaded,
    remember: (id: string, file: File) => {
      if (!['image/png', 'image/jpeg', 'image/webp'].includes(file.type))
        return;
      const url = URL.createObjectURL(file);
      urls.current.push(url);
      setUploaded((current) => ({ ...current, [id]: url }));
    },
  };
}
