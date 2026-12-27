import { HttpClient } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { Observable, from, map, shareReplay, switchMap } from 'rxjs';

/**
 * Photos work like in the phone app: compressed to 512 px JPEG (75%) and named by the
 * sha256 of their bytes, so the same photo is stored once and phones can download it.
 */
@Injectable({ providedIn: 'root' })
export class PhotosService {
  private http = inject(HttpClient);
  private cache = new Map<string, Observable<string>>();

  /** A local URL for <img src>. Photos need the token, so they are fetched with HttpClient. */
  url(hash: string): Observable<string> {
    let url$ = this.cache.get(hash);
    if (!url$) {
      url$ = this.http.get(`/api/photos/${hash}`, { responseType: 'blob' }).pipe(
        map((blob) => URL.createObjectURL(blob)),
        shareReplay(1),
      );
      this.cache.set(hash, url$);
    }
    return url$;
  }

  /** Compresses, uploads and returns the photo id (sha256). */
  upload(file: File): Observable<string> {
    return from(this.compress(file)).pipe(
      switchMap((blob) =>
        from(sha256(blob)).pipe(
          switchMap((hash) =>
            this.http
              .put(`/api/photos/${hash}`, blob, { headers: { 'Content-Type': 'image/jpeg' } })
              .pipe(map(() => hash)),
          ),
        ),
      ),
    );
  }

  private async compress(file: File, maxSide = 512, quality = 0.75): Promise<Blob> {
    const image = await createImageBitmap(file);
    const scale = Math.min(1, maxSide / Math.max(image.width, image.height));
    const canvas = document.createElement('canvas');
    canvas.width = Math.round(image.width * scale);
    canvas.height = Math.round(image.height * scale);
    canvas.getContext('2d')!.drawImage(image, 0, 0, canvas.width, canvas.height);
    return new Promise((resolve, reject) =>
      canvas.toBlob((b) => (b ? resolve(b) : reject(new Error('Could not read the image'))), 'image/jpeg', quality),
    );
  }
}

async function sha256(blob: Blob): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-256', await blob.arrayBuffer());
  return Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, '0')).join('');
}
