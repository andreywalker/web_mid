import { Clipboard } from '@angular/cdk/clipboard';
import { DatePipe } from '@angular/common';
import { Component, computed, inject, input, signal } from '@angular/core';
import { takeUntilDestroyed, toObservable } from '@angular/core/rxjs-interop';
import { Router, RouterLink } from '@angular/router';
import { MatButtonModule } from '@angular/material/button';
import { MatCardModule } from '@angular/material/card';
import { MatChipsModule } from '@angular/material/chips';
import { MatDialog } from '@angular/material/dialog';
import { MatIconModule } from '@angular/material/icon';
import { MatProgressBarModule } from '@angular/material/progress-bar';
import { MatTooltipModule } from '@angular/material/tooltip';
import { catchError, filter, of, switchMap, tap } from 'rxjs';
import { PersonsService } from '../core/api/persons.service';
import { daysLabel } from '../core/dates';
import { Person } from '../core/models';
import { NotifyService } from '../core/notify.service';
import { Avatar } from '../shared/avatar';
import { confirmAction } from '../shared/confirm-dialog';
import { CustomValuePipe } from '../shared/custom-value.pipe';

interface Contact {
  icon: string;
  label: string;
  value: string;
  href: string;
}

/** One person: main info, how you met, contacts with quick actions, custom fields, sharing. */
@Component({
  selector: 'app-person-view-page',
  imports: [DatePipe, RouterLink, MatButtonModule, MatCardModule, MatChipsModule, MatIconModule, MatProgressBarModule,
            MatTooltipModule, Avatar, CustomValuePipe],
  template: `
    @if (loading()) { <mat-progress-bar mode="indeterminate" class="top-progress" /> }
    <section class="page narrow">
      <div class="toolbar-row">
        <a mat-icon-button routerLink="/people" matTooltip="Back"><mat-icon>arrow_back</mat-icon></a>
        <span class="grow"></span>
        @if (person(); as p) {
          <a mat-stroked-button [routerLink]="['/people', p.id, 'edit']"><mat-icon>edit</mat-icon>Edit</a>
          <button mat-stroked-button class="danger-text" (click)="remove(p)"><mat-icon>delete</mat-icon>Delete</button>
        }
      </div>

      @if (error()) {
        <div class="empty"><p class="error">{{ error() }}</p><a mat-flat-button routerLink="/people">All people</a></div>
      }

      @if (person(); as p) {
        <mat-card appearance="outlined">
          <mat-card-content class="profile-head">
            <app-avatar [photo]="p.photo" [name]="p.first_name + ' ' + p.surname" [size]="96" />
            <div>
              <h1>{{ p.first_name }} {{ p.surname }}</h1>
              @if (p.name) { <p class="muted">Goes by {{ p.name }}</p> }
              @if (p.subtitle) { <p>{{ p.subtitle }}</p> }
              <mat-chip-set>
                <mat-chip>{{ p.group?.name }}</mat-chip>
                <mat-chip highlighted>{{ days(p.days_until_birthday) }} · turns {{ p.turns }}</mat-chip>
              </mat-chip-set>
            </div>
          </mat-card-content>
        </mat-card>

        <mat-card appearance="outlined">
          <mat-card-header><mat-card-title>Main info</mat-card-title></mat-card-header>
          <mat-card-content>
            <dl class="info">
              <dt>Birthday</dt><dd>{{ p.birth_date | date: 'longDate' }}</dd>
              <dt>Age</dt><dd>{{ p.age }}</dd>
              <dt>Next birthday</dt><dd>{{ p.next_birthday | date: 'longDate' }}</dd>
              @if (p.met) { <dt>How we met</dt><dd class="pre">{{ p.met }}</dd> }
            </dl>
          </mat-card-content>
        </mat-card>

        @if (contacts().length) {
          <mat-card appearance="outlined">
            <mat-card-header><mat-card-title>Contacts</mat-card-title></mat-card-header>
            <mat-card-content>
              @for (c of contacts(); track c.label) {
                <div class="contact-row">
                  <mat-icon>{{ c.icon }}</mat-icon>
                  <div class="grow"><div class="muted small">{{ c.label }}</div>{{ c.value }}</div>
                  <a mat-icon-button [href]="c.href" target="_blank" rel="noopener" [matTooltip]="'Open ' + c.label">
                    <mat-icon>open_in_new</mat-icon>
                  </a>
                </div>
              }
            </mat-card-content>
          </mat-card>
        }

        @if (p.custom_fields.length) {
          <mat-card appearance="outlined">
            <mat-card-header><mat-card-title>Custom fields</mat-card-title></mat-card-header>
            <mat-card-content>
              <dl class="info">
                @for (v of p.custom_fields; track v.field_id) {
                  <dt>{{ v.name }}</dt><dd class="pre">{{ v | customValue }}</dd>
                }
              </dl>
            </mat-card-content>
          </mat-card>
        }

        <mat-card appearance="outlined">
          <mat-card-header><mat-card-title>Share</mat-card-title></mat-card-header>
          <mat-card-content>
            @if (p.share_token) {
              <p class="muted">Anyone with the link sees the name, birthday and custom fields. Contacts stay private.</p>
              <div class="share-row">
                <code class="grow">{{ shareUrl(p.share_token) }}</code>
                <button mat-icon-button (click)="copy(p.share_token)" matTooltip="Copy"><mat-icon>content_copy</mat-icon></button>
              </div>
              <button mat-button (click)="unshare(p)" [disabled]="busy()">Stop sharing</button>
            } @else {
              <p class="muted">Create a public link to this card, for example to share a wishlist.</p>
              <button mat-stroked-button (click)="share(p)" [disabled]="busy()"><mat-icon>share</mat-icon>Create link</button>
            }
          </mat-card-content>
        </mat-card>
      }
    </section>
  `,
})
export class PersonViewPage {
  id = input.required<string>(); // from the URL

  private persons = inject(PersonsService);
  private router = inject(Router);
  private dialog = inject(MatDialog);
  private notify = inject(NotifyService);
  private clipboard = inject(Clipboard);

  person = signal<Person | null>(null);
  loading = signal(true);
  busy = signal(false);
  error = signal('');
  days = daysLabel;

  contacts = computed<Contact[]>(() => {
    const p = this.person();
    if (!p) return [];
    const handle = (v: string) => v.replace(/^@/, '');
    const list: (Contact | null)[] = [
      p.phone ? { icon: 'call', label: 'Phone', value: p.phone, href: `tel:${p.phone.replace(/\s/g, '')}` } : null,
      p.telegram ? { icon: 'send', label: 'Telegram', value: p.telegram, href: `https://t.me/${handle(p.telegram)}` } : null,
      p.instagram ? { icon: 'photo_camera', label: 'Instagram', value: p.instagram,
                      href: `https://instagram.com/${handle(p.instagram)}` } : null,
      p.other_media ? { icon: 'link', label: 'Link', value: p.other_media,
                        href: /^https?:\/\//.test(p.other_media) ? p.other_media : `https://${p.other_media}` } : null,
    ];
    return list.filter((c): c is Contact => c !== null);
  });

  constructor() {
    toObservable(this.id)
      .pipe(
        tap(() => this.loading.set(true)),
        switchMap((id) =>
          this.persons.get(id).pipe(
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

  shareUrl(token: string): string {
    return `${location.origin}/shared/${token}`;
  }

  copy(token: string): void {
    this.clipboard.copy(this.shareUrl(token));
    this.notify.ok('Link copied');
  }

  share(p: Person): void {
    this.busy.set(true);
    this.persons.share(p.id).subscribe({
      next: ({ token }) => {
        this.person.set({ ...p, share_token: token });
        this.copy(token);
        this.busy.set(false);
      },
      error: (e: Error) => {
        this.notify.error(e.message);
        this.busy.set(false);
      },
    });
  }

  unshare(p: Person): void {
    this.busy.set(true);
    this.persons.unshare(p.id).subscribe({
      next: () => {
        this.person.set({ ...p, share_token: null });
        this.notify.ok('Link removed');
        this.busy.set(false);
      },
      error: (e: Error) => {
        this.notify.error(e.message);
        this.busy.set(false);
      },
    });
  }

  remove(p: Person): void {
    confirmAction(this.dialog, { title: 'Delete profile?', message: `${p.first_name} ${p.surname} will be deleted on all devices.` })
      .pipe(filter(Boolean), switchMap(() => this.persons.delete(p.id)))
      .subscribe({
        next: () => {
          this.notify.ok('Profile deleted');
          this.router.navigateByUrl('/people');
        },
        error: (e: Error) => this.notify.error(e.message),
      });
  }
}
