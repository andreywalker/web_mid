import { Component, inject, input, signal } from '@angular/core';
import { toObservable, takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { RouterLink } from '@angular/router';
import { MatButtonModule } from '@angular/material/button';
import { MatCardModule } from '@angular/material/card';
import { MatChipsModule } from '@angular/material/chips';
import { MatProgressBarModule } from '@angular/material/progress-bar';
import { catchError, of, switchMap, tap } from 'rxjs';
import { AuthService } from '../core/api/auth.service';
import { PublicService } from '../core/api/public.service';
import { daysLabel, fromIsoDate } from '../core/dates';
import { SharedPerson } from '../core/models';
import { Avatar } from '../shared/avatar';
import { CustomValuePipe } from '../shared/custom-value.pipe';

/** Public, read-only card from a share link. Works for guests. */
@Component({
  selector: 'app-shared-person-page',
  imports: [RouterLink, MatCardModule, MatButtonModule, MatChipsModule, MatProgressBarModule, Avatar, CustomValuePipe],
  template: `
    @if (loading()) { <mat-progress-bar mode="indeterminate" /> }
    <section class="page narrow">
      @if (error()) {
        <div class="empty"><h2>{{ error() }}</h2><a mat-flat-button routerLink="/">Home</a></div>
      }
      @if (person(); as p) {
        <mat-card appearance="outlined">
          <mat-card-content class="profile-head">
            <app-avatar [url]="p.has_photo ? publicApi.photoUrl(token()) : null"
                        [name]="p.first_name + ' ' + p.surname" [size]="96" />
            <div>
              <h1>{{ p.first_name }} {{ p.surname }}</h1>
              @if (p.subtitle) { <p class="muted">{{ p.subtitle }}</p> }
              <mat-chip-set>
                <mat-chip>{{ birthday(p) }}</mat-chip>
                <mat-chip highlighted>{{ days(p.days_until_birthday) }} · turns {{ p.turns }}</mat-chip>
              </mat-chip-set>
            </div>
          </mat-card-content>
        </mat-card>

        @if (p.custom_fields.length) {
          <mat-card appearance="outlined">
            <mat-card-header><mat-card-title>About</mat-card-title></mat-card-header>
            <mat-card-content>
              <dl class="info">
                @for (v of p.custom_fields; track v.field_id) {
                  <dt>{{ v.name }}</dt><dd class="pre">{{ v | customValue }}</dd>
                }
              </dl>
            </mat-card-content>
          </mat-card>
        }
        <p class="muted center">Shared by {{ p.owner }} from Profiles.</p>
        @if (!auth.isLoggedIn()) {
          <p class="center"><a mat-stroked-button routerLink="/register">Keep your own profiles</a></p>
        }
      }
    </section>
  `,
})
export class SharedPersonPage {
  token = input.required<string>(); // from the URL
  publicApi = inject(PublicService);
  auth = inject(AuthService);
  person = signal<SharedPerson | null>(null);
  loading = signal(true);
  error = signal('');
  days = daysLabel;

  constructor() {
    toObservable(this.token)
      .pipe(
        tap(() => this.loading.set(true)),
        switchMap((t) =>
          this.publicApi.shared(t).pipe(
            catchError((e: Error) => {
              this.error.set(e.message);
              return of(null);
            }),
          ),
        ),
        takeUntilDestroyed(),
      )
      .subscribe((p) => {
        this.person.set(p);
        this.loading.set(false);
      });
  }

  birthday(p: SharedPerson): string {
    const date = fromIsoDate(`2000-${p.birthday}`);
    return date.toLocaleDateString(undefined, { day: 'numeric', month: 'long' });
  }
}
