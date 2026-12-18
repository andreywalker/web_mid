import { Component, computed, inject, input } from '@angular/core';
import { toObservable, toSignal } from '@angular/core/rxjs-interop';
import { catchError, of, switchMap } from 'rxjs';
import { PhotosService } from '../core/api/photos.service';

/** Round photo, or the person's initials when there is no photo. */
@Component({
  selector: 'app-avatar',
  template: `
    @if (src(); as url) {
      <img [src]="url" alt="" />
    } @else {
      <span>{{ initials() }}</span>
    }
  `,
  host: { class: 'avatar', '[style.width.px]': 'size()', '[style.height.px]': 'size()',
          '[style.font-size.px]': 'size() * 0.38' },
})
export class Avatar {
  photo = input<string | null>(null); // photo id (sha256), loaded with the token
  url = input<string | null>(null); // or a ready URL (public shared page)
  name = input('');
  size = input(48);

  private photos = inject(PhotosService);
  private loaded = toSignal(
    toObservable(this.photo).pipe(
      switchMap((hash) => (hash ? this.photos.url(hash).pipe(catchError(() => of(null))) : of(null))),
    ),
    { initialValue: null },
  );

  src = computed(() => this.url() ?? this.loaded());
  initials = computed(() =>
    this.name()
      .split(/\s+/)
      .filter(Boolean)
      .slice(0, 2)
      .map((w) => w[0].toUpperCase())
      .join(''),
  );
}
